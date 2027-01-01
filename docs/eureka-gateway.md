# Service discovery and API gateway

```
Browser -> frontend (nginx :4200) -> gateway (Spring Cloud Gateway :8085)
                                        |  lb://api-proxy
                                        v
                              api-proxy (Go, HTTP -> gRPC)
                                        v
                                 api-service (Go)
                                /       |        \
                   user-service   project-service   task-service
                     (Node.js)       (Python)          (Ruby)
                                          ^---- task-service also calls user and project

Every process registers with eureka-server (:8761) and finds the others there.
```

`docker compose up --build` starts everything. Only the frontend, the gateway, the Eureka
dashboard and the databases publish a port. Allow about 30 seconds after startup: until every service has
registered, the gateway answers 503, and repeated attempts open its circuit breaker for 10 more seconds. The Compose service `api-gateway` is the original
Go proxy; Eureka knows it as `api-proxy`.

| Address | Content |
| --- | --- |
| http://localhost:4200 | Application |
| http://localhost:8085 | Gateway |
| http://localhost:8085/swagger-ui.html | API documentation of the application and the gateway |
| http://localhost:8761 | Eureka dashboard |

In Swagger UI, click **Authorize** and enter the token returned by login. For the application API,
write `Bearer ` before it.

## Chapter 4: discovery

Eureka has a REST API, so a service does not have to be written in Java. Each language has one
small client file: `projectService/eureka.py`, `userService/eureka.js`, `taskService/eureka.rb`
and `apiService/eureka/`.

| Step | Call |
| --- | --- |
| Registration at startup | `POST /eureka/apps/{NAME}` |
| Heartbeat | `PUT /eureka/apps/{NAME}/{instanceId}` (404 means "register again") |
| Discovery | `GET /eureka/apps/{NAME}` |
| Clean stop | `DELETE /eureka/apps/{NAME}/{instanceId}` |

- **Eviction.** Compose uses a 10 s heartbeat and a 30 s lease instead of Eureka's 30 s and 90 s,
  to make it quick to observe. A crashed instance took 53 s to disappear, not 30: Eureka is known to
  wait for up to twice the lease. Self-preservation is off, because it would hide eviction here.
- **Two ports.** Eureka stores one port per instance. It is the HTTP one (health, info, metrics);
  the gRPC port is in the metadata, under `gRPC_port`.
- **Client-side discovery.** Go (`apiService/eureka/resolver.go`) and Ruby (`DiscoveredStub`) ask
  Eureka for the instances and choose one themselves.
- **Server-side discovery.** The browser only knows the gateway, which does the lookup.
- **Eureka outage.** Clients keep using the instances they know. After a restart, Eureka answers
  403 for 15 s, until the services have registered again.
- **Actuator.** The two Spring Boot applications use it. The other services imitate it with
  `/health`, `/info` and `/metrics`, reachable at `/services/{name}/health` and so on. A service that
  loses its database reports `DOWN` to Eureka and receives no more calls.

## Chapter 5: gateway

| Topic | Where |
| --- | --- |
| Static routes (Java, `RouteLocator`) | `StaticRoutesConfig.java`, profile `static` |
| Dynamic routes (`lb://`) | `application-dynamic.yml`, default profile |
| Load balancing | Round Robin by default; Random for `project-service` only (`LoadBalancingConfig.java`) |
| JWT check, CORS | `SecurityConfig.java` |
| Identity headers (`X-User-Id`) | `IdentityHeadersFilter.java`; the services do not read them yet |
| Rate limiting (Redis) | `application-dynamic.yml`; stricter for login and registration |
| Circuit breaker, retries, timeouts | `application-dynamic.yml`, `application.yml`, `FallbackController.java` |
| Aggregation | `GET /v1/dashboard/{projectId}`, `DashboardController.java` |
| Correlation ID and access log | `CorrelationIdFilter.java`; logged by every service |
| Actuator | `/actuator/gateway/routes`, `/actuator/circuitbreakers`, `/actuator/metrics` (token needed) |
| Tests | `GatewayApplicationTests.java` (run by the image build), `gateway.postman_collection.json` |

`@EnableEurekaClient`, shown in the course, no longer exists in current Spring Cloud versions;
`@EnableDiscoveryClient` replaces it.

The user, project and task services speak gRPC, which the gateway cannot produce from the
application's JSON. Their routes therefore go through `api-proxy`, and Go does the final load
balancing (Round Robin). The gateway reaches each service directly only for `/services/**`.

Not included: distributed tracing with Zipkin (the correlation ID covers the logs only) and a
Backend For Frontend (there is only one type of client).

## Things to try

Start two instances of two services:

```
docker compose up -d --scale user=2 --scale project=2
```

Repeat each call and compare the `instance` returned. `user-service` alternates strictly (Round
Robin); `project-service` follows no pattern (Random).

```
curl http://localhost:8085/services/user-service/info
curl http://localhost:8085/services/project-service/info
```

Crash an instance, then watch the dashboard until it is evicted. With `docker compose stop` instead,
it disappears immediately.

```
docker kill microservice-demo-project-2
```

Show the route and instance chosen for each request (set these variables in `.env` or the shell):

```
GATEWAY_LOG_LEVEL=DEBUG
```

Use the static routes, without Eureka on the gateway:

```
GATEWAY_PROFILE=static
```

Set `TOKEN_SECRET` (32 characters minimum) to replace the development secret.
