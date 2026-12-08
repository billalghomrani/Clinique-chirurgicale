package com.clinique.pharmacie.support;

import com.clinique.pharmacie.PharmacieApplication;
import org.springframework.boot.SpringApplication;

/**
 * Lance l'application en développement sans installer PostgreSQL :
 * {@code ./mvnw spring-boot:test-run} (connexion admin / admin).
 */
public class TestPharmacieApplication {

    public static void main(String[] args) {
        SpringApplication.from(PharmacieApplication::main)
                .with(DevDatabaseConfig.class)
                .withAdditionalProfiles("dev")
                .run(args);
    }
}
