package com.clinique.pharmacie.achat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.matchesPattern;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import java.time.LocalDate;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

@IntegrationTest
class ReceptionBonIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;

    long produit;
    long autre;
    long mediplus;
    long sanofi;
    long bon;

    @BeforeEach
    void donnees() {
        produit = f.produit("P-RB1", "Compresse stérile", 10, 0, "5.00");
        autre = f.produit("P-RB2", "Bande Velpeau", 5, 0, "2.00");
        mediplus = f.fournisseur("MediPlus");
        sanofi = f.fournisseur("Sanofi");
        bon = f.bonEnvoye("BC-001-2026", mediplus, LocalDate.of(2026, 12, 1), produit, 10);
    }

    private static String ligne(long produitId, String lot, int boites) {
        return """
                {"produitId":%d,"numeroLot":"%s","datePeremption":"2028-01-31","mode":"BOITE","quantite":%d,"prixUnitaire":100,"codeSource":"GS1_AVEC_LOT"}"""
                .formatted(produitId, lot, boites);
    }

    private ResultActions receptionner(long fournisseurId, Long bonId, String... lignes) throws Exception {
        String json = """
                {"fournisseurId":%d,"numeroBl":null,"dateReception":"2026-12-08","bonDemandeId":%s,"lignes":[%s]}"""
                .formatted(fournisseurId, bonId, String.join(",", lignes));
        return mvc.perform(post("/api/receptions").with(users.preparateur()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private ResultActions detailBon() throws Exception {
        return mvc.perform(get("/api/bons-demande/" + bon).with(users.consultation()));
    }

    private ResultActions action(String verbe) throws Exception {
        return mvc.perform(post("/api/bons-demande/" + bon + "/" + verbe).with(users.pharmacien()).with(csrf()));
    }

    private Map<String, Long> compteurs() {
        return Map.of("reception", f.compter("reception"), "lot", f.compter("lot"),
                "mouvement", f.compter("mouvement"));
    }

    @Test
    void receptionPartielle() throws Exception {
        receptionner(mediplus, bon, ligne(produit, "A1", 4))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.bonDemandeId").value(bon))
                .andExpect(jsonPath("$.bonDemandeNumero").value("BC-001-2026"))
                .andExpect(jsonPath("$.lignes[0].horsBon").value(false));
        detailBon()
                .andExpect(jsonPath("$.statut").value("RECU_PARTIEL"))
                .andExpect(jsonPath("$.lignes[0].recuUnites").value(40))
                .andExpect(jsonPath("$.lignes[0].resteUnites").value(60))
                .andExpect(jsonPath("$.receptions[0].numero").value(matchesPattern("^REC-2026-\\d{5}$")));
    }

    @Test
    void receptionComplete() throws Exception {
        receptionner(mediplus, bon, ligne(produit, "A1", 4)).andExpect(status().isCreated());
        receptionner(mediplus, bon, ligne(produit, "A2", 6)).andExpect(status().isCreated());
        detailBon()
                .andExpect(jsonPath("$.statut").value("RECU"))
                .andExpect(jsonPath("$.lignes[0].resteUnites").value(0))
                .andExpect(jsonPath("$.receptions.length()").value(2));
    }

    @Test
    void surLivraisonResteZero() throws Exception {
        receptionner(mediplus, bon, ligne(produit, "A1", 12)).andExpect(status().isCreated());
        detailBon()
                .andExpect(jsonPath("$.statut").value("RECU"))
                .andExpect(jsonPath("$.lignes[0].recuUnites").value(120))
                .andExpect(jsonPath("$.lignes[0].resteUnites").value(0));
    }

    @Test
    void produitHorsBon() throws Exception {
        receptionner(mediplus, bon, ligne(produit, "A1", 4), ligne(autre, "B1", 2))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.lignes[?(@.produitId == " + autre + ")].horsBon").value(true))
                .andExpect(jsonPath("$.lignes[?(@.produitId == " + produit + ")].horsBon").value(false));
        detailBon().andExpect(jsonPath("$.statut").value("RECU_PARTIEL"))
                .andExpect(jsonPath("$.lignes.length()").value(1));
    }

    @Test
    void bonAutreFournisseurRefuse() throws Exception {
        Map<String, Long> avant = compteurs();
        receptionner(sanofi, bon, ligne(produit, "A1", 4))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BON_AUTRE_FOURNISSEUR"));
        assertThat(compteurs()).isEqualTo(avant);
    }

    @Test
    void bonClotureRefuse() throws Exception {
        receptionner(mediplus, bon, ligne(produit, "A1", 4)).andExpect(status().isCreated());
        action("cloturer").andExpect(status().isOk()).andExpect(jsonPath("$.statut").value("CLOTURE"));
        Map<String, Long> avant = compteurs();
        receptionner(mediplus, bon, ligne(produit, "A2", 6))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BON_NON_RECEPTIONNABLE"));
        assertThat(compteurs()).isEqualTo(avant);
    }

    @Test
    void bonBrouillonRefuse() throws Exception {
        long brouillon = f.bon("BC-002-2026", mediplus, produit, 5);
        receptionner(mediplus, brouillon, ligne(produit, "A1", 4))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BON_NON_RECEPTIONNABLE"));
    }

    @Test
    void bonInconnu() throws Exception {
        receptionner(mediplus, 999999L, ligne(produit, "A1", 4))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("BON_INTROUVABLE"));
    }

    @Test
    void annulerRefuseApresReception() throws Exception {
        receptionner(mediplus, bon, ligne(autre, "B1", 2)).andExpect(status().isCreated());
        detailBon().andExpect(jsonPath("$.statut").value("ENVOYE"));
        action("annuler").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BON_NON_ANNULABLE"));
    }

    @Test
    void cloturerApresLivraisonHorsBonSeulement() throws Exception {
        receptionner(mediplus, bon, ligne(autre, "B1", 2)).andExpect(status().isCreated());
        detailBon().andExpect(jsonPath("$.statut").value("ENVOYE"));
        action("cloturer").andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("CLOTURE"))
                .andExpect(jsonPath("$.lignes[0].resteUnites").value(100));
    }

    @Test
    void cloturerLeReste() throws Exception {
        receptionner(mediplus, bon, ligne(produit, "A1", 4)).andExpect(status().isCreated());
        action("cloturer").andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("CLOTURE"))
                .andExpect(jsonPath("$.lignes[0].resteUnites").value(60));
    }

    @Test
    void sansBonInchange() throws Exception {
        receptionner(mediplus, null, ligne(produit, "A1", 4))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.bonDemandeId").doesNotExist())
                .andExpect(jsonPath("$.lignes[0].horsBon").value(false));
        detailBon().andExpect(jsonPath("$.statut").value("ENVOYE"));
    }

    @Test
    void listeAfficheLeBon() throws Exception {
        receptionner(mediplus, bon, ligne(produit, "A1", 4)).andExpect(status().isCreated());
        mvc.perform(get("/api/receptions").with(users.consultation()))
                .andExpect(jsonPath("$.content[0].bonDemandeNumero").value("BC-001-2026"));
    }
}
