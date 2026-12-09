package com.clinique.pharmacie.utilisateur;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.support.Fixtures;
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
    @Autowired Fixtures f;
    @Autowired jakarta.persistence.EntityManager em;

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

    private static String compteSatellite(String role, Long emplacementId) {
        return "{\"username\":\"bloc1\",\"nomComplet\":\"Bloc 1\",\"role\":\"" + role
                + "\",\"motDePasse\":\"bloc1-2026\",\"emplacementId\":" + emplacementId + "}";
    }

    private org.springframework.test.web.servlet.ResultActions creer(String json) throws Exception {
        return mvc.perform(post("/api/utilisateurs").with(users.admin()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void creerCompteSatellite() throws Exception {
        long sat = f.satellite("Chirurgie", "Bloc 1");
        creer(compteSatellite("SATELLITE", sat))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.role").value("SATELLITE"))
                .andExpect(jsonPath("$.emplacementId").value(sat))
                .andExpect(jsonPath("$.emplacementNom").value("Chirurgie – Bloc 1"));
    }

    @Test
    void satelliteSansPharmacie() throws Exception {
        creer(compteSatellite("SATELLITE", null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("EMPLACEMENT_REQUIS"));
    }

    @Test
    void pharmacieCentraleRefusee() throws Exception {
        creer(compteSatellite("SATELLITE", f.central()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("EMPLACEMENT_INVALIDE"));
    }

    @Test
    void pharmacieInconnue() throws Exception {
        creer(compteSatellite("SATELLITE", 999_999L))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("EMPLACEMENT_INTROUVABLE"));
    }

    @Test
    void autreRoleSansPharmacie() throws Exception {
        long sat = f.satellite("Chirurgie", "Bloc 1");
        creer(compteSatellite("PREPARATEUR", sat))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.emplacementId").doesNotExist());
    }

    @Test
    void changerDeRoleRetireLaPharmacie() throws Exception {
        long sat = f.satellite("Chirurgie", "Bloc 1");
        creer(compteSatellite("SATELLITE", sat)).andExpect(status().isCreated());
        long id = jdbc.sql("select id from app_user where username = 'bloc1'").query(Long.class).single();
        mvc.perform(put("/api/utilisateurs/" + id).with(users.admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nomComplet\":\"Bloc 1\",\"role\":\"CONSULTATION\",\"actif\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("CONSULTATION"))
                .andExpect(jsonPath("$.emplacementId").doesNotExist());
        em.flush();
        assertThat(jdbc.sql("select count(*) from app_user where id = ? and emplacement_id is null").param(id)
                .query(Long.class).single()).isEqualTo(1L);
    }
}
