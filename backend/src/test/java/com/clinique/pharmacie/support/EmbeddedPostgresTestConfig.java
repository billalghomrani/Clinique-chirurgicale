package com.clinique.pharmacie.support;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneId;
import javax.sql.DataSource;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * Base PostgreSQL embarquée (une seule instance par JVM) et horloge fixe pour les tests.
 */
@TestConfiguration(proxyBeanMethods = false)
public class EmbeddedPostgresTestConfig {

    public static final ZoneId ZONE = ZoneId.of("Africa/Algiers");
    public static final LocalDateTime MAINTENANT = LocalDateTime.of(2026, 12, 8, 10, 0);

    private static final EmbeddedPostgres PG = demarrer();

    private static EmbeddedPostgres demarrer() {
        try {
            return EmbeddedPostgres.start();
        } catch (IOException e) {
            throw new UncheckedIOException("Impossible de démarrer PostgreSQL embarqué", e);
        }
    }

    @Bean
    DataSource dataSource() {
        return PG.getPostgresDatabase();
    }

    @Bean
    @Primary
    Clock horlogeDeTest() {
        return Clock.fixed(MAINTENANT.atZone(ZONE).toInstant(), ZONE);
    }
}
