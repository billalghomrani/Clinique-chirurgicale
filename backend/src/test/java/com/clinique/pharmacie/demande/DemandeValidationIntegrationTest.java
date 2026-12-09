package com.clinique.pharmacie.demande;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.List;

import com.clinique.pharmacie.demande.DemandeDtos.DemandeRequest;
import com.clinique.pharmacie.demande.DemandeDtos.LigneDemandeRequest;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Validation par le pharmacien (quantité accordée, motif) et refus motivé (conception §7.3). */
@IntegrationTest
class DemandeValidationIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired DemandeService demandes;

    long seringue;
    long satA;
    long demande;
    long ligne;

    @BeforeEach
    void donnees() throws Exception {
        seringue = f.produit("P00001", "Seringue 5 ml", 100, 0, "1.00");
        satA = f.satellite("Chirurgie", "Bloc 1");
        long lot = f.lot(seringue, "L1", LocalDate.of(2027, 6, 30), "1.0000");
        f.stockCentral(lot, 300);
        demande = f.demandeEnvoyee(satA, seringue, 250);
        ligne = premiereLigne(demande);
    }

    private long premiereLigne(long id) throws Exception {
        String body = mvc.perform(get("/api/demandes/" + id).with(users.pharmacien()))
                .andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(body, "$.lignes[0].id")).longValue();
    }

    private static String accord(long ligneId, int quantite, String motif, String texte) {
        return "{\"ligneId\":%d,\"quantiteAccordee\":%d,\"motif\":%s,\"motifTexte\":%s}".formatted(ligneId, quantite,
                motif == null ? "null" : "\"" + motif + "\"", texte == null ? "null" : "\"" + texte + "\"");
    }

    private ResultActions valider(long id, RequestPostProcessor qui, String... accords) throws Exception {
        return mvc.perform(post("/api/demandes/" + id + "/valider").with(qui).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"lignes\":[" + String.join(",", accords) + "]}"));
    }

    private ResultActions refuser(long id, String motif) throws Exception {
        return mvc.perform(post("/api/demandes/" + id + "/refuser").with(users.pharmacien()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"motif\":\"" + motif + "\"}"));
    }

    @Test
    void validerTelQuel() throws Exception {
        valider(demande, users.pharmacien(), accord(ligne, 250, null, null))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("VALIDEE"))
                .andExpect(jsonPath("$.lignes[0].quantiteAccordee").value(250))
                .andExpect(jsonPath("$.lignes[0].motif").doesNotExist())
                .andExpect(jsonPath("$.valideePar").value("Test pharmacien"))
                .andExpect(jsonPath("$.valideeLe").exists());
    }

    @Test
    void motifIgnoreQuandToutEstAccorde() throws Exception {
        valider(demande, users.pharmacien(), accord(ligne, 250, "AUTRE", "rien"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lignes[0].motif").doesNotExist())
                .andExpect(jsonPath("$.lignes[0].motifTexte").doesNotExist());
    }

    @Test
    void accordeMoinsAvecMotif() throws Exception {
        valider(demande, users.pharmacien(), accord(ligne, 200, "STOCK_INSUFFISANT", null))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lignes[0].quantiteDemandee").value(250))
                .andExpect(jsonPath("$.lignes[0].quantiteAccordee").value(200))
                .andExpect(jsonPath("$.lignes[0].motif").value("STOCK_INSUFFISANT"));
    }

    @Test
    void accordeMoinsSansMotif() throws Exception {
        valider(demande, users.pharmacien(), accord(ligne, 200, null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MOTIF_REQUIS"));
    }

    @Test
    void autreSansTexte() throws Exception {
        valider(demande, users.pharmacien(), accord(ligne, 200, "AUTRE", "  "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MOTIF_REQUIS"));
    }

    @Test
    void autreAvecTexte() throws Exception {
        valider(demande, users.pharmacien(), accord(ligne, 200, "AUTRE", "Réservé au bloc 2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lignes[0].motif").value("AUTRE"))
                .andExpect(jsonPath("$.lignes[0].motifTexte").value("Réservé au bloc 2"));
    }

    @Test
    void accordeAuDela() throws Exception {
        valider(demande, users.pharmacien(), accord(ligne, 300, null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("QUANTITE_ACCORDEE_INVALIDE"));
    }

    @Test
    void rienAccorde() throws Exception {
        valider(demande, users.pharmacien(), accord(ligne, 0, "RUPTURE", null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("RIEN_ACCORDE"));
    }

    @Test
    void lignesIncompletes() throws Exception {
        long gants = f.produit("P00002", "Gants stériles", 100, 0, "1.00");
        var u = users.detailsSatellite(satA);
        long id = demandes.creer(new DemandeRequest(false, null, List.of(new LigneDemandeRequest(seringue, 10),
                new LigneDemandeRequest(gants, 20))), u).id();
        demandes.envoyer(id, u);
        valider(id, users.pharmacien(), accord(premiereLigne(id), 10, null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LIGNES_INCOMPLETES"));
        valider(id, users.pharmacien(), accord(premiereLigne(id), 10, null, null),
                accord(premiereLigne(id), 10, null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LIGNES_INCOMPLETES"));
    }

    @Test
    void validerDeuxFois() throws Exception {
        valider(demande, users.pharmacien(), accord(ligne, 250, null, null)).andExpect(status().isOk());
        valider(demande, users.pharmacien(), accord(ligne, 250, null, null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DEMANDE_STATUT_INVALIDE"));
    }

    @Test
    void refuserVisibleParLaPharmacie() throws Exception {
        refuser(demande, "Produit non référencé")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("REFUSEE"));
        mvc.perform(get("/api/demandes/" + demande).with(users.satellite(satA)))
                .andExpect(jsonPath("$.statut").value("REFUSEE"))
                .andExpect(jsonPath("$.motifRefus").value("Produit non référencé"));
        refuser(demande, "Encore")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DEMANDE_STATUT_INVALIDE"));
    }

    @Test
    void refuserApresValidation() throws Exception {
        valider(demande, users.pharmacien(), accord(ligne, 250, null, null)).andExpect(status().isOk());
        refuser(demande, "Rupture chez tous les fournisseurs")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("REFUSEE"));
    }

    @Test
    void refuserSansMotif() throws Exception {
        refuser(demande, "")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION"));
    }

    @Test
    void preparateurNePeutPasValider() throws Exception {
        valider(demande, users.preparateur(), accord(ligne, 250, null, null))
                .andExpect(status().isForbidden());
    }

    @Test
    void valideeResteATraiter() throws Exception {
        valider(demande, users.pharmacien(), accord(ligne, 250, null, null)).andExpect(status().isOk());
        mvc.perform(get("/api/demandes/compteurs").with(users.pharmacien()))
                .andExpect(jsonPath("$.aTraiter").value(1));
    }
}
