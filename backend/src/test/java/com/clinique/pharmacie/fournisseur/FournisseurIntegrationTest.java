package com.clinique.pharmacie.fournisseur;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@IntegrationTest
class FournisseurIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;

    private static final String MEDIPLUS = """
            {"nom":"MediPlus","telephone":"021 00 00 00","adresse":"Alger","registreCommerce":"16/00-123","notes":"Livre le mardi"}""";

    private ResultActions creer(RequestPostProcessor qui, String json) throws Exception {
        return mvc.perform(post("/api/fournisseurs").with(qui).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void pharmacienCreeFournisseur() throws Exception {
        creer(users.pharmacien(), MEDIPLUS)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.nom").value("MediPlus"))
                .andExpect(jsonPath("$.telephone").value("021 00 00 00"))
                .andExpect(jsonPath("$.registreCommerce").value("16/00-123"))
                .andExpect(jsonPath("$.actif").value(true));
    }

    @Test
    void rechercheParNom() throws Exception {
        creer(users.pharmacien(), MEDIPLUS).andExpect(status().isCreated());
        creer(users.pharmacien(), "{\"nom\":\"Sanofi Distribution\"}").andExpect(status().isCreated());
        mvc.perform(get("/api/fournisseurs").param("q", "med").with(users.consultation()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].nom").value("MediPlus"));
    }

    @Test
    void modifierEtDesactiver() throws Exception {
        String body = creer(users.pharmacien(), MEDIPLUS).andReturn().getResponse().getContentAsString();
        long id = ((Number) JsonPath.read(body, "$.id")).longValue();
        mvc.perform(put("/api/fournisseurs/" + id).with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nom\":\"MediPlus SARL\",\"actif\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nom").value("MediPlus SARL"))
                .andExpect(jsonPath("$.actif").value(false));
        mvc.perform(get("/api/fournisseurs").param("actif", "true").with(users.pharmacien()))
                .andExpect(jsonPath("$[?(@.id == " + id + ")]").isEmpty());
    }

    @Test
    void fournisseurEnDouble() throws Exception {
        creer(users.pharmacien(), MEDIPLUS).andExpect(status().isCreated());
        creer(users.pharmacien(), "{\"nom\":\"mediplus\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("FOURNISSEUR_EXISTE"));
    }

    @Test
    void preparateurNePeutPasCreer() throws Exception {
        creer(users.preparateur(), MEDIPLUS).andExpect(status().isForbidden());
    }
    @Test
    void delaiHabituelEnregistre() throws Exception {
        creer(users.pharmacien(), "{\"nom\":\"MediPlus\",\"delaiHabituelJours\":5}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.delaiHabituelJours").value(5));
        creer(users.pharmacien(), "{\"nom\":\"Lent\",\"delaiHabituelJours\":400}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION"));
    }

    @Test
    void detailFournisseur() throws Exception {
        String body = creer(users.pharmacien(), MEDIPLUS).andReturn().getResponse().getContentAsString();
        long id = ((Number) JsonPath.read(body, "$.id")).longValue();
        mvc.perform(get("/api/fournisseurs/" + id).with(users.consultation()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nom").value("MediPlus"));
        mvc.perform(get("/api/fournisseurs/999999").with(users.consultation()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("FOURNISSEUR_INTROUVABLE"));
    }
}
