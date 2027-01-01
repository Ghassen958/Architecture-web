package com.example.gateway;

import io.swagger.v3.oas.annotations.Hidden;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Answers in place of a service that is down or whose circuit is open. */
@Hidden
@RestController
public class FallbackController {

    // 503 and not 200: the frontend must not take a failed write for a success
    @RequestMapping("/fallback/{service}")
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    Map<String, Object> fallback(@PathVariable String service) {
        return Map.of(
                "code", 14,
                "message", "Service « " + service + " » temporairement indisponible",
                "degraded", true);
    }
}
