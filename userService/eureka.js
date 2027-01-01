// Eureka registration through its REST API, plus the health/info/metrics endpoints.
const http = require("http");
const os = require("os");

function localIp() {
    const addresses = [].concat(...Object.values(os.networkInterfaces()));
    const external = addresses.find(a => a.family === "IPv4" && !a.internal);
    return external ? external.address : "127.0.0.1";
}

// POST to register, PUT as heartbeat, DELETE when stopping
class Registration {
    constructor(name, grpcPort, httpPort, isHealthy) {
        this.url = process.env.EUREKA_URL;
        this.renewal = Number(process.env.EUREKA_HEARTBEAT_SECONDS || 30);
        this.lease = Number(process.env.EUREKA_LEASE_SECONDS || 90);
        this.name = name;
        this.grpcPort = grpcPort;
        this.httpPort = httpPort;
        this.isHealthy = isHealthy;
        this.ip = localIp();
        this.instanceId = `${this.ip}:${name}:${httpPort}`;
        this.status = null;
        this.stopping = false;
        this.current = Promise.resolve();
    }

    start() {
        if (this.url) {
            this.current = this.run();
        } else {
            console.log("EUREKA_URL is not set: running without Eureka");
        }
    }

    async stop() {
        if (!this.url) return;
        this.stopping = true;
        clearTimeout(this.timer);
        // A heartbeat in progress could register the instance again after the DELETE
        await this.current;
        try {
            await this.call("DELETE", "/" + this.instanceId);
            console.log(`Eureka: ${this.instanceId} deregistered`);
        } catch (e) {
            console.warn("Eureka: deregistration failed: " + e.message);
        }
    }

    async run() {
        let delay = this.renewal;
        try {
            await this.beat();
        } catch (e) {
            console.warn("Eureka: " + e.message);
            this.status = null;
            delay = 5;
        }
        if (!this.stopping) {
            this.timer = setTimeout(() => { this.current = this.run(); }, delay * 1000);
        }
    }

    async beat() {
        const status = (await this.isHealthy()) ? "UP" : "DOWN";
        if (status === this.status) {
            // 404: Eureka restarted or evicted this instance, so register again
            const code = await this.call("PUT", "/" + this.instanceId, null, [404]);
            if (code !== 404) return;
        }
        await this.call("POST", "", { instance: this.instance(status) });
        this.status = status;
        console.log(`Eureka: ${this.instanceId} registered as ${status}`);
    }

    call(method, path, body, accepted = []) {
        const url = this.url.replace(/\/$/, "") + "/apps/" + this.name.toUpperCase() + path;
        const payload = body ? JSON.stringify(body) : "";
        return new Promise((resolve, reject) => {
            const request = http.request(url, {
                method,
                timeout: 3000,
                headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) },
            }, response => {
                response.resume();
                const code = response.statusCode;
                if (code < 300 || accepted.includes(code)) resolve(code);
                else reject(new Error(`${method} ${url}: HTTP ${code}`));
            });
            request.on("timeout", () => request.destroy(new Error("timeout")));
            request.on("error", reject);
            request.end(payload);
        });
    }

    instance(status) {
        const base = `http://${this.ip}:${this.httpPort}`;
        return {
            instanceId: this.instanceId,
            app: this.name.toUpperCase(),
            vipAddress: this.name,
            hostName: this.ip,
            ipAddr: this.ip,
            status,
            port: { "$": this.httpPort, "@enabled": "true" },
            homePageUrl: base + "/info",
            statusPageUrl: base + "/info",
            healthCheckUrl: base + "/health",
            metadata: { gRPC_port: String(this.grpcPort), language: "Node.js" },
            leaseInfo: { renewalIntervalInSecs: this.renewal, durationInSecs: this.lease },
            dataCenterInfo: {
                "@class": "com.netflix.appinfo.InstanceInfo$DefaultDataCenterInfo", name: "MyOwn",
            },
        };
    }
}

// Counts and logs each gRPC call with the correlation ID set by the gateway
class Metrics {
    constructor() {
        this.requests = {};
    }

    observe(method, handler) {
        return (call, callback) => {
            const start = Date.now();
            const correlationId = call.metadata.get("x-correlation-id")[0] || "-";
            handler(call, (error, response) => {
                const ms = Date.now() - start;
                const stats = this.requests[method] || (this.requests[method] = { count: 0, errors: 0, totalMs: 0 });
                stats.count += 1;
                stats.errors += error ? 1 : 0;
                stats.totalMs += ms;
                console.log(`${method} ${error ? "ERROR" : "OK"} ${ms}ms correlationId=${correlationId}`);
                callback(error, response);
            });
        };
    }
}

// Same role as Spring Boot Actuator: /health, /info and /metrics over HTTP
function serveManagement(port, registration, metrics) {
    http.createServer(async (request, response) => {
        let code = 200;
        let body;
        if (request.url === "/health") {
            const status = (await registration.isHealthy()) ? "UP" : "DOWN";
            code = status === "UP" ? 200 : 503;
            body = { status, components: { db: { status } } };
        } else if (request.url === "/info") {
            body = { app: { name: registration.name, language: "Node.js" }, instance: registration.instanceId };
        } else if (request.url === "/metrics") {
            body = { uptimeSeconds: Math.round(process.uptime()), requests: metrics.requests };
        } else {
            code = 404;
            body = { message: "Not found" };
        }
        response.writeHead(code, { "Content-Type": "application/json" });
        response.end(JSON.stringify(body));
    }).listen(port);
}

module.exports = { Registration, Metrics, serveManagement };
