package com.clinique.pharmacie.fournisseur;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.reception.CodeSource;
import com.clinique.pharmacie.reception.ModeQuantite;
import com.clinique.pharmacie.reception.ReceptionDtos.CreerReceptionRequest;
import com.clinique.pharmacie.reception.ReceptionDtos.LigneRequest;
import com.clinique.pharmacie.reception.ReceptionService;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@IntegrationTest
class TarifIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired ReceptionService receptions;

    long fournisseur;
    long produit;

    @BeforeEach
    void donnees() {
        fournisseur = f.fournisseur("MediPlus");
        produit = f.produit("P-TARIF", "Compresse stérile", 10, 0, "9.00");
    }

    private ResultActions enregistrer(RequestPostProcessor qui, long produitId, String prix) throws Exception {
        return mvc.perform(put("/api/fournisseurs/" + fournisseur + "/tarifs/" + produitId).with(qui).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"prixBoite\":" + prix + "}"));
    }

    private void recevoir(LocalDate date, String lot, String prixBoite) {
        receptions.creer(new CreerReceptionRequest(fournisseur, null, date, List.of(new LigneRequest(produit, lot,
                LocalDate.of(2028, 1, 31), ModeQuantite.BOITE, 1, new BigDecimal(prixBoite), CodeSource.GS1_AVEC_LOT)), null),
                f.utilisateur());
    }

    @Test
    void ajouterPuisModifierTarif() throws Exception {
        enregistrer(users.pharmacien(), produit, "1200.00").andExpect(status().isOk())
                .andExpect(jsonPath("$.prixBoite").value(1200.0));
        enregistrer(users.pharmacien(), produit, "1150").andExpect(status().isOk());
        mvc.perform(get("/api/fournisseurs/" + fournisseur + "/tarifs").with(users.consultation()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].produitNom").value("Compresse stérile"))
                .andExpect(jsonPath("$[0].unitesParBoite").value(10))
                .andExpect(jsonPath("$[0].prixBoite").value(1150.0))
                .andExpect(jsonPath("$[0].modifieLe").value(org.hamcrest.Matchers.startsWith("2026-12-08")))
                .andExpect(jsonPath("$[0].dernierPrixReelBoite").doesNotExist());
    }

    @Test
    void dernierPrixReel() throws Exception {
        recevoir(LocalDate.of(2026, 11, 1), "A1", "100.00");
        recevoir(LocalDate.of(2026, 12, 1), "A2", "130.00");
        enregistrer(users.pharmacien(), produit, "120").andExpect(status().isOk())
                .andExpect(jsonPath("$.dernierPrixReelBoite").value(130.0))
                .andExpect(jsonPath("$.dernierPrixReelDate").value("2026-12-01"));
    }

    @Test
    void supprimerTarif() throws Exception {
        enregistrer(users.pharmacien(), produit, "1200").andExpect(status().isOk());
        mvc.perform(delete("/api/fournisseurs/" + fournisseur + "/tarifs/" + produit).with(users.pharmacien()).with(csrf()))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/fournisseurs/" + fournisseur + "/tarifs").with(users.pharmacien()))
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void preparateurNePeutPasModifier() throws Exception {
        enregistrer(users.preparateur(), produit, "1200").andExpect(status().isForbidden());
    }

    @Test
    void produitInconnu() throws Exception {
        enregistrer(users.pharmacien(), 999999, "1200")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("PRODUIT_INTROUVABLE"));
    }

    @Test
    void prixNegatifRefuse() throws Exception {
        enregistrer(users.pharmacien(), produit, "-1")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION"));
    }
}
