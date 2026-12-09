package com.clinique.pharmacie;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.LocalDate;

import com.clinique.pharmacie.support.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

@IntegrationTest
class SocleIntegrationTest {

    @Autowired JdbcClient jdbc;
    @Autowired MockMvc mvc;
    @Autowired Clock clock;

    @Test
    void migrationsCreeEmplacementCentralUnique() {
        assertThat(jdbc.sql("select count(*) from emplacement where type='CENTRAL'").query(Long.class).single())
                .isEqualTo(1L);
    }

    @Test
    void horlogeDeTestFixe() {
        assertThat(LocalDate.now(clock)).isEqualTo(LocalDate.of(2026, 12, 8));
    }

    @Test
    void routeSpaRenvoieIndex() throws Exception {
        mvc.perform(get("/produits/12")).andExpect(status().isOk()).andExpect(forwardedUrl("/index.html"));
    }

    @Test
    void apiInconnueRenvoie404() throws Exception {
        mvc.perform(get("/api/inexistant").with(user("u").roles("PHARMACIEN"))).andExpect(status().isNotFound());
    }
}
