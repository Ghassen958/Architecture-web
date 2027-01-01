"""Eureka registration through its REST API, plus the health/info/metrics endpoints."""
import json
import logging
import os
import socket
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import grpc


class Registration:
    """POST to register, PUT as heartbeat, DELETE when stopping."""

    def __init__(self, name, grpc_port, http_port, is_healthy):
        self.url = os.getenv("EUREKA_URL")
        self.renewal = int(os.getenv("EUREKA_HEARTBEAT_SECONDS", "30"))
        self.lease = int(os.getenv("EUREKA_LEASE_SECONDS", "90"))
        self.name = name
        self.grpc_port = grpc_port
        self.http_port = http_port
        self.is_healthy = is_healthy
        self.ip = socket.gethostbyname(socket.gethostname())
        self.instance_id = "%s:%s:%s" % (self.ip, name, http_port)
        self.status = None
        self.stopping = threading.Event()
        self.thread = threading.Thread(target=self._run, daemon=True)

    def start(self):
        if self.url:
            self.thread.start()
        else:
            logging.info("EUREKA_URL is not set: running without Eureka")

    def stop(self):
        if not self.url:
            return
        self.stopping.set()
        # A heartbeat in progress could register the instance again after the DELETE
        self.thread.join(timeout=4)
        try:
            self._call("DELETE", "/" + self.instance_id)
            logging.info("Eureka: %s deregistered", self.instance_id)
        except OSError as e:
            logging.warning("Eureka: deregistration failed: %s", e)

    def _run(self):
        while not self.stopping.is_set():
            delay = self.renewal
            try:
                self._beat()
            except OSError as e:
                logging.warning("Eureka: %s", e)
                self.status = None
                delay = 5
            self.stopping.wait(delay)

    def _beat(self):
        status = "UP" if self.is_healthy() else "DOWN"
        if status == self.status:
            try:
                self._call("PUT", "/" + self.instance_id)
                return
            except urllib.error.HTTPError as e:
                # 404: Eureka restarted or evicted this instance, so register again
                if e.code != 404:
                    raise
        self._call("POST", "", {"instance": self._instance(status)})
        self.status = status
        logging.info("Eureka: %s registered as %s", self.instance_id, status)

    def _call(self, method, path, body=None):
        request = urllib.request.Request(
            self.url.rstrip("/") + "/apps/" + self.name.upper() + path, method=method,
            data=json.dumps(body).encode() if body else None,
            headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=3):
            pass

    def _instance(self, status):
        base = "http://%s:%s" % (self.ip, self.http_port)
        return {
            "instanceId": self.instance_id,
            "app": self.name.upper(),
            "vipAddress": self.name,
            "hostName": self.ip,
            "ipAddr": self.ip,
            "status": status,
            "port": {"$": self.http_port, "@enabled": "true"},
            "homePageUrl": base + "/info",
            "statusPageUrl": base + "/info",
            "healthCheckUrl": base + "/health",
            "metadata": {"gRPC_port": str(self.grpc_port), "language": "Python"},
            "leaseInfo": {"renewalIntervalInSecs": self.renewal, "durationInSecs": self.lease},
            "dataCenterInfo": {
                "@class": "com.netflix.appinfo.InstanceInfo$DefaultDataCenterInfo", "name": "MyOwn"},
        }


class Metrics(grpc.ServerInterceptor):
    """Counts and logs each gRPC call with the correlation ID set by the gateway."""

    def __init__(self):
        self.started = time.time()
        self.lock = threading.Lock()
        self.requests = {}

    def intercept_service(self, continuation, details):
        handler = continuation(details)
        if handler is None or handler.unary_unary is None:
            return handler
        method = details.method.rsplit("/", 1)[-1]
        correlation_id = dict(details.invocation_metadata or ()).get("x-correlation-id", "-")

        def observed(request, context):
            start, failed = time.time(), True
            try:
                response = handler.unary_unary(request, context)
                failed = False
                return response
            finally:
                ms = (time.time() - start) * 1000
                self._record(method, ms, failed)
                logging.info("%s %s %.0fms correlationId=%s",
                             method, "ERROR" if failed else "OK", ms, correlation_id)

        return grpc.unary_unary_rpc_method_handler(
            observed, request_deserializer=handler.request_deserializer,
            response_serializer=handler.response_serializer)

    def _record(self, method, ms, failed):
        with self.lock:
            stats = self.requests.setdefault(method, {"count": 0, "errors": 0, "totalMs": 0})
            stats["count"] += 1
            stats["errors"] += int(failed)
            stats["totalMs"] = round(stats["totalMs"] + ms, 1)

    def snapshot(self):
        with self.lock:
            requests = {method: dict(stats) for method, stats in self.requests.items()}
        return {"uptimeSeconds": round(time.time() - self.started), "requests": requests}


def serve_management(port, registration, metrics):
    """Same role as Spring Boot Actuator: /health, /info and /metrics over HTTP."""

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            status = 200
            if self.path == "/health":
                state = "UP" if registration.is_healthy() else "DOWN"
                status = 200 if state == "UP" else 503
                body = {"status": state, "components": {"db": {"status": state}}}
            elif self.path == "/info":
                body = {"app": {"name": registration.name, "language": "Python"},
                        "instance": registration.instance_id}
            elif self.path == "/metrics":
                body = metrics.snapshot()
            else:
                status, body = 404, {"message": "Not found"}
            payload = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
