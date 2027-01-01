package com.example.gateway;

import com.fasterxml.jackson.databind.JsonNode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Duration;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.TimeoutException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientRequestException;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import reactor.core.publisher.Mono;

/** Gateway Aggregation pattern: one client call instead of two. */
@RestController
@Tag(name = "Dashboard", description = "Aggregated responses")
@SecurityScheme(name = "jwt", type = SecuritySchemeType.HTTP, scheme = "bearer", bearerFormat = "JWT")
public class DashboardController {

    private final WebClient api;

    DashboardController(WebClient.Builder builder) {
        this.api = builder.baseUrl("http://api-proxy").build();
    }

    record Dashboard(JsonNode project, JsonNode tasks, int totalTasks, Map<String, Integer> tasksByStatus) {}

    @Operation(summary = "A project with its tasks and their count by status",
            security = @SecurityRequirement(name = "jwt"))
    @ApiResponse(responseCode = "200", description = "Project and tasks, fetched in parallel")
    @ApiResponse(responseCode = "401", description = "Missing or invalid token")
    @GetMapping("/v1/dashboard/{projectId}")
    Mono<Dashboard> dashboard(@PathVariable String projectId,
            @Parameter(hidden = true) @RequestHeader HttpHeaders headers) {
        var project = get("/v1/project/get/{id}", projectId, headers);
        var tasks = get("/v1/project/{id}/task/list", projectId, headers);
        return Mono.zip(project, tasks, (p, t) -> {
            JsonNode list = t.path("tasks");
            var byStatus = new TreeMap<String, Integer>();
            list.forEach(task -> byStatus.merge(task.path("status").asText("todo"), 1, Integer::sum));
            return new Dashboard(p, list, list.size(), byStatus);
        });
    }

    private Mono<JsonNode> get(String path, String projectId, HttpHeaders incoming) {
        return api.get().uri(path, projectId)
                .headers(h -> {
                    h.set(HttpHeaders.AUTHORIZATION, incoming.getFirst(HttpHeaders.AUTHORIZATION));
                    h.set(CorrelationIdFilter.HEADER, incoming.getFirst(CorrelationIdFilter.HEADER));
                })
                .retrieve().bodyToMono(JsonNode.class)
                .timeout(Duration.ofSeconds(4));
    }

    /** Keeps the status and message of the service that failed. */
    @ExceptionHandler
    ResponseEntity<String> upstreamError(WebClientResponseException error) {
        return ResponseEntity.status(error.getStatusCode()).contentType(MediaType.APPLICATION_JSON)
                .body(error.getResponseBodyAsString());
    }

    @ExceptionHandler({TimeoutException.class, WebClientRequestException.class})
    ResponseEntity<Map<String, Object>> unreachable(Exception error) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("code", 14, "message", "Service temporairement indisponible"));
    }
}
