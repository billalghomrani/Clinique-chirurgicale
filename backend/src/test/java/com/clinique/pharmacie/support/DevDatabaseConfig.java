package com.clinique.pharmacie.support;

import java.io.IOException;
import java.nio.file.Path;
import javax.sql.DataSource;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;

/**
 * Base de développement : PostgreSQL embarqué dont les données sont conservées
 * dans backend/.data/pg (port 54329, ou celui de -Ddev.pg.port pour lancer une seconde copie à côté).
 * Utilisé par {@link TestPharmacieApplication}.
 */
@TestConfiguration(proxyBeanMethods = false)
public class DevDatabaseConfig {

    @Bean(destroyMethod = "close")
    EmbeddedPostgres embeddedPostgres() throws IOException {
        return EmbeddedPostgres.builder()
                .setDataDirectory(Path.of(".data/pg"))
                .setCleanDataDirectory(false)
                .setPort(Integer.getInteger("dev.pg.port", 54329))
                .start();
    }

    @Bean
    DataSource dataSource(EmbeddedPostgres pg) {
        return pg.getPostgresDatabase();
    }
}
