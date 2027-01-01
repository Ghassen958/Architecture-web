package com.example.gateway;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.route.RouteLocator;
import org.springframework.cloud.gateway.route.builder.RouteLocatorBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

/** Static routing: if the target's address changes, the gateway no longer finds it. */
@Configuration
@Profile("static")
public class StaticRoutesConfig {

    @Bean
    RouteLocator staticRoutes(RouteLocatorBuilder builder, @Value("${gateway.api-proxy-url}") String apiProxy) {
        return builder.routes()
                .route("users", r -> r.path("/v1/user/**").uri(apiProxy))
                .route("tasks", r -> r.path("/v1/task/**", "/v1/project/*/task/**").uri(apiProxy))
                .route("projects", r -> r.path("/v1/project/**").uri(apiProxy))
                .route("application-docs", r -> r.path("/docs/application")
                        .filters(f -> f.setPath("/swagger.json")).uri(apiProxy))
                .build();
    }
}
