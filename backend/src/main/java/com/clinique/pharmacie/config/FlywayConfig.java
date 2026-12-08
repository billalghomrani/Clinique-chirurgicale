package com.clinique.pharmacie.config;

import org.springframework.boot.flyway.autoconfigure.FlywayConfigurationCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ResourceLoader;

/**
 * Flyway charge les scripts de migration via Spring plutôt que via son propre scanner :
 * le scanner de Flyway ne trouve aucune migration quand le chemin du projet contient
 * un espace (ex. « Clinique chirurgicale »), Spring si.
 */
@Configuration(proxyBeanMethods = false)
class FlywayConfig {

    @Bean
    FlywayConfigurationCustomizer migrationsChargeesParSpring(ResourceLoader resourceLoader) {
        return configuration -> configuration.resourceProvider(new SpringFlywayResourceProvider(
                resourceLoader.getClassLoader(), configuration.getLocations(), configuration.getEncoding()));
    }
}
