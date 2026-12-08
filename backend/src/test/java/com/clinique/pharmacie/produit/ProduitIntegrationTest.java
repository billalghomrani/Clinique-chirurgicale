package com.clinique.pharmacie.produit;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@IntegrationTest
class ProduitIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired JdbcClient jdbc;

    long consommable;

    @BeforeEach
    void categorie() {
        consommable = jdbc.sql("select id from categorie where nom = 'Consommable'").query(Long.class).single();
    }

    private String produit(String code, String nom, String codesFabricantJson) {
        return """
                {"code":"%s","nom":"%s","categorieId":%d,"formeDosage":null,"uniteBase":"pièce",
                 "unitesParBoite":100,"seuilMin":5,"prixAchat":12.00,"prixUsage":15.50%s}"""
                .formatted(code, nom, consommable, codesFabricantJson == null ? "" : ",\"codesFabricant\":" + codesFabricantJson);
    }

    private ResultActions creer(RequestPostProcessor qui, String json) throws Exception {
        return mvc.perform(post("/api/produits").with(qui).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private long creerId(String json) throws Exception {
        String body = creer(users.pharmacien(), json).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(body, "$.id")).longValue();
    }

    private ResultActions ajouterCode(long produitId, String code) throws Exception {
        return mvc.perform(post("/api/produits/" + produitId + "/codes-fabricant").with(users.pharmacien()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"" + code.replace("\\", "\\\\").replace("\"", "\\\"") + "\"}"));
    }

    @Test
    void creerProduitAvecCodeFabricantEan13() throws Exception {
        creer(users.pharmacien(), produit(" p00001 ", "Compresse stérile 10x10", "[\"4006381333931\"]"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.code").value("P00001"))
                .andExpect(jsonPath("$.categorieNom").value("Consommable"))
                .andExpect(jsonPath("$.unitesParBoite").value(100))
                .andExpect(jsonPath("$.prixUsage").value(15.50))
                .andExpect(jsonPath("$.codesFabricant[0].code").value("04006381333931"))
                .andExpect(jsonPath("$.codesFabricant[0].type").value("GTIN"));
    }

    @Test
    void codeSuivant() throws Exception {
        mvc.perform(get("/api/produits/code-suivant").with(users.preparateur()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.code").value("P00001"));
        creerId(produit("P00001", "A", null));
        creerId(produit("P00007", "B", null));
        creerId(produit("X1", "C", null));
        mvc.perform(get("/api/produits/code-suivant").with(users.preparateur()))
                .andExpect(jsonPath("$.code").value("P00008"));
    }

    @Test
    void codeEnDouble() throws Exception {
        creerId(produit("P00001", "A", null));
        creer(users.pharmacien(), produit("p00001", "B", null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PRODUIT_CODE_EXISTE"));
    }

    @Test
    void codeFabricantDejaLie() throws Exception {
        creerId(produit("P00001", "A", "[\"4006381333931\"]"));
        creer(users.pharmacien(), produit("P00002", "B", "[\"04006381333931\"]"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CODE_FABRICANT_EXISTE"));
    }

    @Test
    void ajouterCodeFabricantDepuisScanGs1() throws Exception {
        long id = creerId(produit("P00001", "A", null));
        ajouterCode(id, "]d2010345312000001117271231" + "10ABC123")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.code").value("03453120000011"))
                .andExpect(jsonPath("$.type").value("GTIN"));
    }

    @Test
    void ajouterCodeHibc() throws Exception {
        long id = creerId(produit("P00001", "A", null));
        ajouterCode(id, "+A123BJC5D6E71/$$3271231LOT2024AU")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.code").value("A123BJC5D6E71"))
                .andExpect(jsonPath("$.type").value("HIBC"));
    }

    @Test
    void codeInterneRefuse() throws Exception {
        long id = creerId(produit("P00001", "A", null));
        ajouterCode(id, "L00000001")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("CODE_INTERNE_NON_AUTORISE"));
    }

    @Test
    void codeFabricantInvalideRefuse() throws Exception {
        long id = creerId(produit("P00001", "A", null));
        ajouterCode(id, "4006381333932")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("CODE_FABRICANT_INVALIDE"));
    }

    @Test
    void supprimerCodeFabricant() throws Exception {
        long id = creerId(produit("P00001", "A", "[\"4006381333931\"]"));
        String body = mvc.perform(get("/api/produits/" + id).with(users.pharmacien()))
                .andReturn().getResponse().getContentAsString();
        long codeId = ((Number) JsonPath.read(body, "$.codesFabricant[0].id")).longValue();
        mvc.perform(delete("/api/produits/" + id + "/codes-fabricant/" + codeId).with(users.pharmacien()).with(csrf()))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/produits/" + id).with(users.pharmacien()))
                .andExpect(jsonPath("$.codesFabricant.length()").value(0));
    }

    @Test
    void rechercheParCodeFabricantEtParNom() throws Exception {
        creerId(produit("P00001", "Compresse stérile", "[\"4006381333931\"]"));
        creerId(produit("P00002", "Paracétamol 1 g", null));
        mvc.perform(get("/api/produits").param("q", "4006381333931").with(users.consultation()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.content[0].code").value("P00001"));
        mvc.perform(get("/api/produits").param("q", "para").with(users.consultation()))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.content[0].nom").value("Paracétamol 1 g"));
        mvc.perform(get("/api/produits").param("categorieId", String.valueOf(consommable)).with(users.consultation()))
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.content[0].nom").value("Compresse stérile"));
    }

    @Test
    void modifierProduit() throws Exception {
        long id = creerId(produit("P00001", "A", null));
        mvc.perform(put("/api/produits/" + id).with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(produit("P00001", "Compresse 20x20", null).replace("}", ",\"actif\":false}")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nom").value("Compresse 20x20"))
                .andExpect(jsonPath("$.actif").value(false));
    }

    @Test
    void validation() throws Exception {
        creer(users.pharmacien(), produit("P00001", "A", null).replace("\"unitesParBoite\":100", "\"unitesParBoite\":0"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION"))
                .andExpect(jsonPath("$.champs.unitesParBoite").exists());
    }

    @Test
    void droits() throws Exception {
        creer(users.preparateur(), produit("P00001", "A", null)).andExpect(status().isCreated());
        creer(users.consultation(), produit("P00002", "B", null)).andExpect(status().isForbidden());
    }
}
