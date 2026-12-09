package com.clinique.pharmacie.demande;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import com.jayway.jsonpath.JsonPath;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Demandes des pharmacies satellites : brouillon, envoi, annulation, visibilité, liste et compteurs. */
@IntegrationTest
class DemandeIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;

    long seringue;
    long satA;
    long satB;

    @BeforeEach
    void donnees() {
        seringue = f.produit("P00001", "Seringue 5 ml", 100, 0, "1.00");
        satA = f.satellite("Chirurgie", "Bloc 1");
        satB = f.satellite("Gynécologie", "Salle 2");
        long lot = f.lot(seringue, "L1", LocalDate.of(2027, 6, 30), "1.0000");
        f.stockCentral(lot, 300);
    }

    private static String corps(boolean urgent, String lignes) {
        return "{\"urgent\":%s,\"note\":null,\"lignes\":[%s]}".formatted(urgent, lignes);
    }

    private static String ligne(long produitId, int quantite) {
        return "{\"produitId\":%d,\"quantite\":%d}".formatted(produitId, quantite);
    }

    private ResultActions creer(RequestPostProcessor qui, String json) throws Exception {
        return mvc.perform(post("/api/demandes").with(qui).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private long brouillon(long sat, boolean urgent, int quantite) throws Exception {
        String body = creer(users.satellite(sat), corps(urgent, ligne(seringue, quantite)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(body, "$.id")).longValue();
    }

    private ResultActions action(long id, String action, RequestPostProcessor qui) throws Exception {
        return mvc.perform(post("/api/demandes/" + id + "/" + action).with(qui).with(csrf()));
    }

    private long envoyee(long sat, boolean urgent) throws Exception {
        long id = brouillon(sat, urgent, 100);
        action(id, "envoyer", users.satellite(sat)).andExpect(status().isOk());
        return id;
    }

    @Test
    void creerBrouillon() throws Exception {
        creer(users.satellite(satA), corps(true, ligne(seringue, 250)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.numero").value(Matchers.matchesPattern("DEM-2026-\\d{5}")))
                .andExpect(jsonPath("$.statut").value("BROUILLON"))
                .andExpect(jsonPath("$.urgent").value(true))
                .andExpect(jsonPath("$.emplacementNom").value("Chirurgie – Bloc 1"))
                .andExpect(jsonPath("$.lignes.length()").value(1))
                .andExpect(jsonPath("$.lignes[0].quantiteDemandee").value(250))
                .andExpect(jsonPath("$.lignes[0].unitesParBoite").value(100))
                .andExpect(jsonPath("$.lignes[0].stockCentral").value(300))
                .andExpect(jsonPath("$.lignes[0].quantiteAccordee").doesNotExist())
                .andExpect(jsonPath("$.lignes[0].quantiteEnvoyee").value(0));
    }

    @Test
    void memeProduitFusionne() throws Exception {
        creer(users.satellite(satA), corps(false, ligne(seringue, 100) + "," + ligne(seringue, 50)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.lignes.length()").value(1))
                .andExpect(jsonPath("$.lignes[0].quantiteDemandee").value(150));
    }

    @Test
    void quantiteTropGrande() throws Exception {
        creer(users.satellite(satA), corps(false, ligne(seringue, 600_000) + "," + ligne(seringue, 400_001)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("QUANTITE_INVALIDE"));
    }

    @Test
    void produitInactifRefuse() throws Exception {
        f.desactiverProduit(seringue);
        creer(users.satellite(satA), corps(false, ligne(seringue, 10)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PRODUIT_INACTIF"));
    }

    @Test
    void envoyerPuisModifierRefuse() throws Exception {
        long id = brouillon(satA, false, 100);
        action(id, "envoyer", users.satellite(satA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("ENVOYEE"))
                .andExpect(jsonPath("$.envoyeeLe").value(Matchers.startsWith("2026-12-08T10:00")));
        mvc.perform(put("/api/demandes/" + id).with(users.satellite(satA)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(corps(false, ligne(seringue, 5))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DEMANDE_NON_MODIFIABLE"));
    }

    @Test
    void modifierRemplaceLesLignes() throws Exception {
        long id = brouillon(satA, false, 100);
        mvc.perform(put("/api/demandes/" + id).with(users.satellite(satA)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(corps(true, ligne(seringue, 40))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.urgent").value(true))
                .andExpect(jsonPath("$.lignes.length()").value(1))
                .andExpect(jsonPath("$.lignes[0].quantiteDemandee").value(40));
    }

    @Test
    void envoyerSansLigne() throws Exception {
        String body = creer(users.satellite(satA), corps(false, ""))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long id = ((Number) JsonPath.read(body, "$.id")).longValue();
        action(id, "envoyer", users.satellite(satA))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DEMANDE_SANS_LIGNE"));
    }

    @Test
    void annulerAvantValidation() throws Exception {
        long id = envoyee(satA, false);
        action(id, "annuler", users.satellite(satA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("ANNULEE"));
        action(id, "annuler", users.satellite(satA))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DEMANDE_NON_ANNULABLE"));
    }

    @Test
    void demandeDUneAutrePharmacieIntrouvable() throws Exception {
        long id = envoyee(satA, false);
        mvc.perform(get("/api/demandes/" + id).with(users.satellite(satB)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("DEMANDE_INTROUVABLE"));
        mvc.perform(put("/api/demandes/" + id).with(users.satellite(satB)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(corps(false, ligne(seringue, 5))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("DEMANDE_INTROUVABLE"));
        action(id, "annuler", users.satellite(satB))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("DEMANDE_INTROUVABLE"));
        mvc.perform(get("/api/demandes").with(users.satellite(satB)))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/demandes").with(users.satellite(satA)))
                .andExpect(jsonPath("$.total").value(1));
    }

    @Test
    void centralNeVoitPasLesBrouillons() throws Exception {
        long id = brouillon(satA, false, 100);
        mvc.perform(get("/api/demandes").with(users.pharmacien()))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/demandes/" + id).with(users.pharmacien()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("DEMANDE_INTROUVABLE"));
    }

    @Test
    void brouillonAnnuleInvisibleALaCentrale() throws Exception {
        long id = brouillon(satA, false, 100);
        action(id, "annuler", users.satellite(satA)).andExpect(jsonPath("$.statut").value("ANNULEE"));
        mvc.perform(get("/api/demandes").with(users.pharmacien()))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/demandes/" + id).with(users.pharmacien()))
                .andExpect(status().isNotFound());
    }

    @Test
    void aTraiterUrgentesDAbord() throws Exception {
        long normale1 = envoyee(satA, false);
        long urgente = envoyee(satB, true);
        long normale2 = envoyee(satA, false);
        mvc.perform(get("/api/demandes").param("aTraiter", "true").with(users.pharmacien()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.content[0].id").value(urgente))
                .andExpect(jsonPath("$.content[0].emplacementNom").value("Gynécologie – Salle 2"))
                .andExpect(jsonPath("$.content[1].id").value(normale1))
                .andExpect(jsonPath("$.content[2].id").value(normale2))
                .andExpect(jsonPath("$.content[2].nombreLignes").value(1));
    }

    @Test
    void centralNePeutPasCreer() throws Exception {
        creer(users.pharmacien(), corps(false, ligne(seringue, 10)))
                .andExpect(status().isForbidden());
    }

    @Test
    void rechercheProduitAvecStockCentral() throws Exception {
        mvc.perform(get("/api/demandes/produits").param("q", "serin").with(users.satellite(satA)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].nom").value("Seringue 5 ml"))
                .andExpect(jsonPath("$[0].quantiteCentrale").value(300))
                .andExpect(jsonPath("$[0].unitesParBoite").value(100));
        mvc.perform(get("/api/demandes/produits").param("q", " ").with(users.satellite(satA)))
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void compteurs() throws Exception {
        envoyee(satA, false);
        mvc.perform(get("/api/demandes/compteurs").with(users.pharmacien()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.aTraiter").value(1))
                .andExpect(jsonPath("$.aReceptionner").value(0))
                .andExpect(jsonPath("$.ecarts").value(0));
        mvc.perform(get("/api/demandes/compteurs").with(users.satellite(satA)))
                .andExpect(jsonPath("$.aTraiter").value(0))
                .andExpect(jsonPath("$.aReceptionner").value(0));
    }
}
