package com.clinique.pharmacie.utilisateur;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

@IntegrationTest
class UtilisateurIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired JdbcClient jdbc;

    private static final String NOUVEAU = """
            {"username":"amina.k","nomComplet":"Amina K.","role":"PREPARATEUR","motDePasse":"secret123"}""";

    @Test
    void adminCreeUtilisateur() throws Exception {
        mvc.perform(post("/api/utilisateurs").with(users.admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(NOUVEAU))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.username").value("amina.k"))
                .andExpect(jsonPath("$.role").value("PREPARATEUR"))
                .andExpect(jsonPath("$.actif").value(true));
        String hash = jdbc.sql("select password_hash from app_user where username = 'amina.k'").query(String.class).single();
        assertThat(hash).startsWith("{bcrypt}");
    }

    @Test
    void nomUtilisateurEnDouble() throws Exception {
        mvc.perform(post("/api/utilisateurs").with(users.admin()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(NOUVEAU)).andExpect(status().isCreated());
        mvc.perform(post("/api/utilisateurs").with(users.admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(NOUVEAU))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("NOM_UTILISATEUR_EXISTE"));
    }

    @Test
    void nomUtilisateurInvalide() throws Exception {
        mvc.perform(post("/api/utilisateurs").with(users.admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"Ab C","nomComplet":"X","role":"PREPARATEUR","motDePasse":"secret123"}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION"))
                .andExpect(jsonPath("$.champs.username").exists());
    }

    @Test
    void nonAdminRefuse() throws Exception {
        mvc.perform(post("/api/utilisateurs").with(users.preparateur()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(NOUVEAU))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCES_REFUSE"));
    }

    @Test
    void adminNePeutPasSeDesactiverNiSeRetrograder() throws Exception {
        long id = users.details("admin", Role.ADMIN).id();
        mvc.perform(put("/api/utilisateurs/" + id).with(users.admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nomComplet\":\"Administrateur\",\"role\":\"ADMIN\",\"actif\":false}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("AUTO_MODIFICATION_INTERDITE"));
        mvc.perform(put("/api/utilisateurs/" + id).with(users.admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nomComplet\":\"Administrateur\",\"role\":\"PHARMACIEN\",\"actif\":true}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("AUTO_MODIFICATION_INTERDITE"));
    }
}
