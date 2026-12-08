package com.clinique.pharmacie.structure;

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

@IntegrationTest
class StructureIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;

    private ResultActions postJson(String url, String json) throws Exception {
        return mvc.perform(post(url).with(users.admin()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private ResultActions putJson(String url, String json) throws Exception {
        return mvc.perform(put(url).with(users.admin()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private long creerService(String nom) throws Exception {
        String body = postJson("/api/services", "{\"nom\":\"" + nom + "\"}")
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(body, "$.id")).longValue();
    }

    private String creerUnite(long serviceId, String nom) throws Exception {
        return postJson("/api/services/" + serviceId + "/unites", "{\"nom\":\"" + nom + "\"}")
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
    }

    @Test
    void creerUniteCreeEmplacementSatellite() throws Exception {
        long chirurgie = creerService("Chirurgie");
        String unite = creerUnite(chirurgie, "Bloc 1");
        long emplacementId = ((Number) JsonPath.read(unite, "$.emplacementId")).longValue();
        mvc.perform(get("/api/emplacements").with(users.preparateur()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].type").value("CENTRAL"))
                .andExpect(jsonPath("$[?(@.id == " + emplacementId + ")].nom").value("Chirurgie – Bloc 1"))
                .andExpect(jsonPath("$[?(@.id == " + emplacementId + ")].type").value("SATELLITE"));
    }

    @Test
    void renommerUniteEtServiceRenommeEmplacement() throws Exception {
        long chirurgie = creerService("Chirurgie");
        String unite = creerUnite(chirurgie, "Bloc 1");
        long uniteId = ((Number) JsonPath.read(unite, "$.id")).longValue();
        long emplacementId = ((Number) JsonPath.read(unite, "$.emplacementId")).longValue();

        putJson("/api/unites/" + uniteId, "{\"nom\":\"Bloc A\",\"actif\":true}").andExpect(status().isOk());
        mvc.perform(get("/api/emplacements").with(users.admin()))
                .andExpect(jsonPath("$[?(@.id == " + emplacementId + ")].nom").value("Chirurgie – Bloc A"));

        putJson("/api/services/" + chirurgie, "{\"nom\":\"Chirurgie générale\",\"actif\":true}").andExpect(status().isOk());
        mvc.perform(get("/api/emplacements").with(users.admin()))
                .andExpect(jsonPath("$[?(@.id == " + emplacementId + ")].nom").value("Chirurgie générale – Bloc A"));
    }

    @Test
    void desactiverUniteDesactiveEmplacement() throws Exception {
        long chirurgie = creerService("Chirurgie");
        String unite = creerUnite(chirurgie, "Bloc 1");
        long uniteId = ((Number) JsonPath.read(unite, "$.id")).longValue();
        long emplacementId = ((Number) JsonPath.read(unite, "$.emplacementId")).longValue();

        putJson("/api/unites/" + uniteId, "{\"nom\":\"Bloc 1\",\"actif\":false}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.actif").value(false));
        mvc.perform(get("/api/emplacements").with(users.admin()))
                .andExpect(jsonPath("$[?(@.id == " + emplacementId + ")].actif").value(false));
    }

    @Test
    void serviceEtUniteEnDouble() throws Exception {
        long chirurgie = creerService("Chirurgie");
        postJson("/api/services", "{\"nom\":\"chirurgie\"}")
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("SERVICE_EXISTE"));
        creerUnite(chirurgie, "Bloc 1");
        postJson("/api/services/" + chirurgie + "/unites", "{\"nom\":\"BLOC 1\"}")
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("UNITE_EXISTE"));
        long maternite = creerService("Maternité");
        creerUnite(maternite, "Bloc 1");
    }

    @Test
    void listeDesServicesAvecUnites() throws Exception {
        long maternite = creerService("Maternité");
        creerUnite(maternite, "Salle d'accouchement");
        creerUnite(maternite, "Bloc 0");
        mvc.perform(get("/api/services").with(users.consultation()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + maternite + ")].unites[0].nom").value("Bloc 0"))
                .andExpect(jsonPath("$[?(@.id == " + maternite + ")].unites[1].nom").value("Salle d'accouchement"));
    }

    @Test
    void nomVide() throws Exception {
        postJson("/api/services", "{\"nom\":\"  \"}")
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION"));
    }

    @Test
    void preparateurNePeutPasCreerService() throws Exception {
        mvc.perform(post("/api/services").with(users.preparateur()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nom\":\"Urgence\"}"))
                .andExpect(status().isForbidden());
    }
}
