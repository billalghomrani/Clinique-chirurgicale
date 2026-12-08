package com.clinique.pharmacie.config;

import java.time.Clock;
import java.time.ZoneId;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Horloge de l'application : « aujourd'hui » est toujours calculé à l'heure d'Alger. */
@Configuration(proxyBeanMethods = false)
public class ClockConfig {

    public static final ZoneId ZONE = ZoneId.of("Africa/Algiers");

    @Bean
    Clock clock() {
        return Clock.system(ZONE);
    }
}
