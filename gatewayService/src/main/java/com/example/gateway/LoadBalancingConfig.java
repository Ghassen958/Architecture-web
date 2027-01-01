package com.example.gateway;

import org.springframework.cloud.client.loadbalancer.LoadBalanced;
import org.springframework.cloud.loadbalancer.annotation.LoadBalancerClient;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.reactive.function.client.WebClient;

/** Round Robin is the default everywhere; only project-service uses Random. */
@Configuration
@LoadBalancerClient(name = "project-service", configuration = RandomLoadBalancerConfig.class)
public class LoadBalancingConfig {

    @Bean
    @LoadBalanced
    WebClient.Builder loadBalancedWebClient() {
        return WebClient.builder();
    }
}
