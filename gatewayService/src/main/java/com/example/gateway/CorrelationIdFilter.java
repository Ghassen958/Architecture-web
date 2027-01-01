package com.example.gateway;

import java.net.URI;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.cloud.gateway.route.Route;
import org.springframework.cloud.gateway.support.ServerWebExchangeUtils;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;
import reactor.core.publisher.Mono;

/**
 * Gives each request an ID that every service logs, and writes one access log line.
 * Runs before security so that rejected requests are logged too.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class CorrelationIdFilter implements WebFilter {

    public static final String HEADER = "X-Correlation-Id";
    private static final Logger log = LoggerFactory.getLogger("access");
    // An ID sent by the client ends up in the logs: accept only harmless characters
    private static final Pattern SAFE = Pattern.compile("[A-Za-z0-9._-]{1,64}");

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        String received = exchange.getRequest().getHeaders().getFirst(HEADER);
        String id = received != null && SAFE.matcher(received).matches() ? received : UUID.randomUUID().toString();
        exchange.getResponse().getHeaders().set(HEADER, id);
        var traced = exchange.mutate().request(r -> r.headers(h -> h.set(HEADER, id))).build();
        long start = System.nanoTime();
        return chain.filter(traced).doFinally(signal -> {
            Route route = traced.getAttribute(ServerWebExchangeUtils.GATEWAY_ROUTE_ATTR);
            URI target = traced.getAttribute(ServerWebExchangeUtils.GATEWAY_REQUEST_URL_ATTR);
            log.info("{} {} status={} route={} instance={} {}ms correlationId={}",
                    traced.getRequest().getMethod(), traced.getRequest().getURI().getRawPath(),
                    traced.getResponse().getStatusCode(), route == null ? "-" : route.getId(),
                    target == null ? "-" : target.getAuthority(), (System.nanoTime() - start) / 1_000_000, id);
        });
    }
}
