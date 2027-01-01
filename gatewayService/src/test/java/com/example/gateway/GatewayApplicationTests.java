package com.example.gateway;

import static org.assertj.core.api.Assertions.assertThat;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.spec.SecretKeySpec;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.util.Date;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.reactive.server.WebTestClient;

/** Real gateway and real dynamic routes, in front of a stub playing the part of api-proxy. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT, properties = {
        "eureka.client.enabled=false", "spring.test.webtestclient.timeout=20s",
        "gateway.token-secret=" + GatewayApplicationTests.SECRET})
class GatewayApplicationTests {

    static final String SECRET = "test-secret-test-secret-test-secret-1234";
    static final Map<String, String> received = new ConcurrentHashMap<>();
    static HttpServer apiProxy;

    @Autowired
    WebTestClient client;

    @DynamicPropertySource
    static void stub(DynamicPropertyRegistry registry) throws Exception {
        apiProxy = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        apiProxy.createContext("/", exchange -> {
            String path = exchange.getRequestURI().getPath();
            exchange.getRequestHeaders().forEach((k, v) -> received.put(k.toLowerCase(), v.get(0)));
            String body = path.endsWith("/task/list")
                    ? "{\"tasks\":[{\"id\":\"1\",\"status\":\"done\"},{\"id\":\"2\",\"status\":\"todo\"}]}"
                    : "{\"id\":\"7\",\"name\":\"Demo\"}";
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(path.startsWith("/v1/task/") ? 503 : 200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        apiProxy.start();
        registry.add("spring.cloud.discovery.client.simple.instances.api-proxy[0].uri",
                () -> "http://127.0.0.1:" + apiProxy.getAddress().getPort());
    }

    @AfterAll
    static void stop() {
        apiProxy.stop(0);
    }

    static String token(String secret, Instant expiry) throws Exception {
        var claims = new JWTClaimsSet.Builder().claim("_id", "user-42").claim("email", "a@example.com")
                .expirationTime(Date.from(expiry)).build();
        var jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims);
        jwt.sign(new MACSigner(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256")));
        return "Bearer " + jwt.serialize();
    }

    static String validToken() throws Exception {
        return token(SECRET, Instant.now().plusSeconds(600));
    }

    @Test
    void rejectsMissingForgedAndExpiredTokens() throws Exception {
        client.get().uri("/v1/project/get/7").exchange().expectStatus().isUnauthorized()
                .expectHeader().exists("X-Correlation-Id")
                .expectBody().jsonPath("$.code").isEqualTo(16);
        for (String bad : new String[] {
                token("another-secret-another-secret-another-1", Instant.now().plusSeconds(600)),
                token(SECRET, Instant.now().minusSeconds(600))}) {
            client.get().uri("/v1/project/get/7").header("Authorization", bad)
                    .exchange().expectStatus().isUnauthorized();
        }
    }

    @Test
    void routesAndReplacesForgedIdentityHeaders() throws Exception {
        client.get().uri("/v1/project/get/7").header("Authorization", validToken())
                .header("X-User-Id", "someone-else").header("X-Correlation-Id", "abc-123")
                .exchange().expectStatus().isOk()
                .expectHeader().valueEquals("X-Correlation-Id", "abc-123")
                .expectBody().jsonPath("$.name").isEqualTo("Demo");
        assertThat(received).containsEntry("x-user-id", "user-42").containsEntry("x-correlation-id", "abc-123");
    }

    @Test
    void loginNeedsNoToken() {
        client.post().uri("/v1/user/login").exchange().expectStatus().isOk();
    }

    @Test
    void answersWithFallbackWhenServiceIsUnavailable() throws Exception {
        client.post().uri("/v1/task/create").header("Authorization", validToken())
                .exchange().expectStatus().isEqualTo(503)
                .expectBody().jsonPath("$.degraded").isEqualTo(true);
    }

    @Test
    void aggregatesProjectAndTasks() throws Exception {
        client.get().uri("/v1/dashboard/7").header("Authorization", validToken())
                .exchange().expectStatus().isOk()
                .expectBody().jsonPath("$.project.name").isEqualTo("Demo")
                .jsonPath("$.totalTasks").isEqualTo(2)
                .jsonPath("$.tasksByStatus.done").isEqualTo(1);
    }

    @Test
    void internalEndpointsNeedToken() {
        client.get().uri("/actuator/gateway/routes").exchange().expectStatus().isUnauthorized();
        client.get().uri("/actuator/health").exchange().expectStatus().isOk();
    }
}
