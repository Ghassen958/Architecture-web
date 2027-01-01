package com.example.gateway;

import org.springframework.cloud.gateway.filter.ratelimit.KeyResolver;
import org.springframework.cloud.gateway.support.ipresolver.XForwardedRemoteAddressResolver;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import reactor.core.publisher.Mono;

@Configuration
public class RateLimitConfig {

    /** One quota per logged-in user, or per IP address before login. */
    @Bean
    @Primary
    KeyResolver clientKeyResolver() {
        // The frontend's nginx appends the browser's address; read only that last entry
        var address = XForwardedRemoteAddressResolver.maxTrustedIndex(1);
        return exchange -> exchange.getPrincipal()
                .map(user -> "user:" + user.getName())
                .switchIfEmpty(Mono.fromSupplier(() ->
                        "ip:" + address.resolve(exchange).getAddress().getHostAddress()));
    }
}
