package com.clinique.pharmacie.personnel;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/** Liste du personnel (médecins, infirmiers, sages-femmes) : tenue par la centrale, lue par tous. */
@IntegrationTest
class PersonnelIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired JdbcClient jdbc;

    private long creer(String json) throws Exception {
        String r = mvc.perform(post("/api/personnel").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(r, "$.id")).longValue();
    }

    @Test
    void creerListerEtRechercher() throws Exception {
        creer("{\"nom\":\"Benali\",\"prenom\":\"Karim\",\"categorie\":\"MEDECIN\",\"numeroPraticien\":\"M-123\"}");
        creer("{\"nom\":\"Haddad\",\"prenom\":\"Samia\",\"categorie\":\"SAGE_FEMME\"}");
        creer("{\"nom\":\"Amrani\",\"categorie\":\"INFIRMIER\"}");

        mvc.perform(get("/api/personnel").with(users.consultation()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].nomComplet").value("Amrani"))
                .andExpect(jsonPath("$[1].nomComplet").value("Karim Benali"));
        mvc.perform(get("/api/personnel").param("q", "karim ben").with(users.pharmacien()))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].numeroPraticien").value("M-123"));
        mvc.perform(get("/api/personnel").param("categorie", "SAGE_FEMME").with(users.pharmacien()))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].nom").value("Haddad"));
    }

    @Test
    void lePersonnelEstLisibleParLaPharmacieSatelliteMaisPasModifiable() throws Exception {
        long sat = f.satellite("Chirurgie", "Bloc 1");
        creer("{\"nom\":\"Benali\",\"categorie\":\"MEDECIN\"}");
        mvc.perform(get("/api/personnel").with(users.satellite(sat)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
        mvc.perform(post("/api/personnel").with(users.satellite(sat)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nom\":\"X\",\"categorie\":\"MEDECIN\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/personnel").with(users.preparateur()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nom\":\"X\",\"categorie\":\"MEDECIN\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void desactiverEtFiltrerLesActifs() throws Exception {
        long id = creer("{\"nom\":\"Benali\",\"categorie\":\"MEDECIN\"}");
        creer("{\"nom\":\"Zerrouki\",\"categorie\":\"MEDECIN\"}");
        mvc.perform(put("/api/personnel/" + id).with(users.admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nom\":\"Benali\",\"categorie\":\"MEDECIN\",\"actif\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.actif").value(false));
        mvc.perform(get("/api/personnel").param("actifsSeulement", "true").with(users.pharmacien()))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].nom").value("Zerrouki"));
        assertThat(jdbc.sql("select count(*) from journal_audit where entite = 'PERSONNEL'").query(Long.class).single())
                .isEqualTo(3);
        assertThat(jdbc.sql("select details from journal_audit where action = 'MODIFICATION_PERSONNEL'")
                .query(String.class).single()).isEqualTo("Désactivé");
    }

    @Test
    void serviceInconnuEtNomObligatoire() throws Exception {
        mvc.perform(post("/api/personnel").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nom\":\"X\",\"categorie\":\"MEDECIN\",\"serviceId\":999999}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("SERVICE_INTROUVABLE"));
        mvc.perform(post("/api/personnel").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nom\":\" \",\"categorie\":\"MEDECIN\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(put("/api/personnel/999999").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nom\":\"X\",\"categorie\":\"MEDECIN\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("PERSONNEL_INTROUVABLE"));
    }
}
