package com.clinique.pharmacie.categorie;

import static org.hamcrest.Matchers.hasItems;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@IntegrationTest
class CategorieIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;

    @Test
    void categoriesInitiales() throws Exception {
        mvc.perform(get("/api/categories").with(users.preparateur()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].nom", hasItems("Médicament", "Consommable", "Soluté",
                        "Dispositif médical implantable")));
    }

    @Test
    void categorieEnDouble() throws Exception {
        mvc.perform(post("/api/categories").with(users.admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nom\":\"consommable\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CATEGORIE_EXISTE"));
    }

    @Test
    void adminCreeCategorie() throws Exception {
        mvc.perform(post("/api/categories").with(users.admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nom\":\"Antiseptique\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.nom").value("Antiseptique"))
                .andExpect(jsonPath("$.actif").value(true));
    }

    @Test
    void pharmacienNePeutPasCreerCategorie() throws Exception {
        mvc.perform(post("/api/categories").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nom\":\"Antiseptique\"}"))
                .andExpect(status().isForbidden());
    }
}
