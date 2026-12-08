package com.clinique.pharmacie.reception;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;

import com.clinique.pharmacie.support.Fixtures;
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
class ReceptionIntegrationTest {

    static final String AUJOURDHUI = "2026-12-08";

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired JdbcClient jdbc;

    long fournisseur;
    long compresse;

    @BeforeEach
    void donnees() {
        fournisseur = f.fournisseur("MediPlus");
        compresse = f.produit("P00001", "Compresse 10x10", 100, 0, "12.00");
    }

    static String ligne(long produitId, String lot, String peremption, String mode, int quantite, String prix,
            String source) {
        return """
                {"produitId":%d,"numeroLot":"%s","datePeremption":"%s","mode":"%s","quantite":%d,"prixUnitaire":%s,"codeSource":"%s"}"""
                .formatted(produitId, lot, peremption, mode, quantite, prix, source);
    }

    static String reception(long fournisseurId, String date, String... lignes) {
        return """
                {"fournisseurId":%d,"numeroBl":"BL-77","dateReception":"%s","lignes":[%s]}"""
                .formatted(fournisseurId, date, String.join(",", lignes));
    }

    private ResultActions receptionner(RequestPostProcessor qui, String json) throws Exception {
        return mvc.perform(post("/api/receptions").with(qui).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private ResultActions receptionner(String json) throws Exception {
        return receptionner(users.preparateur(), json);
    }

    private long lotId(long produitId, String numero) {
        return jdbc.sql("select id from lot where produit_id = ? and numero = ?").params(produitId, numero)
                .query(Long.class).single();
    }

    private Map<String, Long> compteurs() {
        return Map.of("reception", f.compter("reception"), "ligne_reception", f.compter("ligne_reception"),
                "lot", f.compter("lot"), "mouvement", f.compter("mouvement"), "stock", f.compter("stock"));
    }

    @Test
    void receptionCompleteMetAJourStock() throws Exception {
        String body = receptionner(reception(fournisseur, AUJOURDHUI,
                ligne(compresse, "ab1", "2027-06-30", "BOITE", 3, "1200.00", "CODE_FIXE")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.numero").value(org.hamcrest.Matchers.matchesPattern("^REC-2026-\\d{5}$")))
                .andExpect(jsonPath("$.fournisseurNom").value("MediPlus"))
                .andExpect(jsonPath("$.numeroBl").value("BL-77"))
                .andExpect(jsonPath("$.utilisateur").value("Test preparateur"))
                .andExpect(jsonPath("$.lignes[0].quantiteUnites").value(300))
                .andExpect(jsonPath("$.lignes[0].prixAchatUnitaire").value(12.0))
                .andExpect(jsonPath("$.lignes[0].nombreBoites").value(3))
                .andExpect(jsonPath("$.lignes[0].etiquettesRequises").value(true))
                .andExpect(jsonPath("$.lignes[0].numeroLot").value("AB1"))
                .andExpect(jsonPath("$.lignes[0].datePeremption").value("2027-06-30"))
                .andReturn().getResponse().getContentAsString();
        long receptionId = ((Number) JsonPath.read(body, "$.id")).longValue();
        long lot = lotId(compresse, "AB1");
        assertThat(((Number) JsonPath.read(body, "$.lignes[0].lotId")).longValue()).isEqualTo(lot);
        assertThat(f.stock(lot, f.central())).isEqualTo(300);
        List<Map<String, Object>> mouvements = jdbc.sql(
                "select type, quantite, destination_id, document_type, document_id from mouvement").query().listOfRows();
        assertThat(mouvements).hasSize(1);
        assertThat(mouvements.get(0)).containsEntry("type", "RECEPTION").containsEntry("quantite", 300)
                .containsEntry("destination_id", f.central()).containsEntry("document_type", "RECEPTION")
                .containsEntry("document_id", receptionId);
    }

    @Test
    void ligneGs1SansEtiquette() throws Exception {
        receptionner(reception(fournisseur, AUJOURDHUI,
                ligne(compresse, "AB1", "2027-06-30", "UNITE", 10, "12.00", "GS1_AVEC_LOT")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.lignes[0].etiquettesRequises").value(false));
    }

    @Test
    void nombreBoitesArrondiSuperieur() throws Exception {
        receptionner(reception(fournisseur, AUJOURDHUI,
                ligne(compresse, "AB1", "2027-06-30", "UNITE", 250, "12.00", "SANS_CODE")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.lignes[0].quantiteUnites").value(250))
                .andExpect(jsonPath("$.lignes[0].nombreBoites").value(3));
    }

    @Test
    void peremptionAujourdhuiAcceptee() throws Exception {
        receptionner(reception(fournisseur, AUJOURDHUI,
                ligne(compresse, "AB1", AUJOURDHUI, "UNITE", 1, "12.00", "CODE_FIXE")))
                .andExpect(status().isCreated());
    }

    @Test
    void produitPerimeRefuse() throws Exception {
        receptionner(reception(fournisseur, AUJOURDHUI,
                ligne(compresse, "AB1", "2026-12-07", "UNITE", 1, "12.00", "CODE_FIXE")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PRODUIT_PERIME"));
    }

    @Test
    void toutOuRien() throws Exception {
        long seringue = f.produit("P00002", "Seringue 5 ml", 100, 0, "8.00");
        long inactif = f.produit("P00003", "Gant stérile", 50, 0, "20.00");
        f.desactiverProduit(inactif);
        var avant = compteurs();
        receptionner(reception(fournisseur, AUJOURDHUI,
                ligne(compresse, "AB1", "2027-06-30", "BOITE", 1, "1200.00", "CODE_FIXE"),
                ligne(seringue, "S1", "2027-06-30", "BOITE", 1, "800.00", "CODE_FIXE"),
                ligne(inactif, "G1", "2027-06-30", "BOITE", 1, "1000.00", "CODE_FIXE")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PRODUIT_INACTIF"));
        assertThat(compteurs()).isEqualTo(avant);
    }

    @Test
    void lignesEnDouble() throws Exception {
        receptionner(reception(fournisseur, AUJOURDHUI,
                ligne(compresse, "ab1", "2027-06-30", "UNITE", 1, "12.00", "CODE_FIXE"),
                ligne(compresse, "AB1 ", "2027-06-30", "UNITE", 1, "12.00", "CODE_FIXE")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LIGNES_EN_DOUBLE"));
    }

    @Test
    void dateReceptionFuture() throws Exception {
        receptionner(reception(fournisseur, "2026-12-09",
                ligne(compresse, "AB1", "2027-06-30", "UNITE", 1, "12.00", "CODE_FIXE")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("DATE_RECEPTION_FUTURE"));
    }

    @Test
    void quantiteTropGrandeRefusee() throws Exception {
        receptionner(reception(fournisseur, AUJOURDHUI,
                ligne(compresse, "AB1", "2027-06-30", "BOITE", 10_001, "1200.00", "CODE_FIXE")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("QUANTITE_INVALIDE"));
    }

    @Test
    void fournisseurInactifRefuse() throws Exception {
        f.desactiverFournisseur(fournisseur);
        receptionner(reception(fournisseur, AUJOURDHUI,
                ligne(compresse, "AB1", "2027-06-30", "UNITE", 1, "12.00", "CODE_FIXE")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("FOURNISSEUR_INACTIF"));
    }

    @Test
    void sansLigneRefuse() throws Exception {
        receptionner(reception(fournisseur, AUJOURDHUI))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION"));
    }

    @Test
    void memeLotDeuxReceptionsPrixMoyen() throws Exception {
        receptionner(reception(fournisseur, AUJOURDHUI,
                ligne(compresse, "L1", "2027-06-30", "UNITE", 100, "10", "CODE_FIXE")))
                .andExpect(status().isCreated());
        receptionner(reception(fournisseur, AUJOURDHUI,
                ligne(compresse, "L1", "2027-06-30", "UNITE", 50, "13", "CODE_FIXE")))
                .andExpect(status().isCreated());
        long lot = lotId(compresse, "L1");
        assertThat(jdbc.sql("select prix_achat_unitaire from lot where id = ?").param(lot)
                .query(java.math.BigDecimal.class).single()).isEqualByComparingTo("11.0000");
        assertThat(f.stock(lot, f.central())).isEqualTo(150);
    }

    @Test
    void consultationNePeutPasReceptionner() throws Exception {
        receptionner(users.consultation(), reception(fournisseur, AUJOURDHUI,
                ligne(compresse, "AB1", "2027-06-30", "UNITE", 1, "12.00", "CODE_FIXE")))
                .andExpect(status().isForbidden());
    }

    @Test
    void listeEtDetail() throws Exception {
        String body = receptionner(reception(fournisseur, AUJOURDHUI,
                ligne(compresse, "AB1", "2027-06-30", "BOITE", 3, "1200.00", "CODE_FIXE")))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long id = ((Number) JsonPath.read(body, "$.id")).longValue();
        mvc.perform(get("/api/receptions").param("fournisseurId", String.valueOf(fournisseur))
                        .with(users.consultation()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.content[0].id").value(id))
                .andExpect(jsonPath("$.content[0].fournisseurNom").value("MediPlus"))
                .andExpect(jsonPath("$.content[0].nombreLignes").value(1))
                .andExpect(jsonPath("$.content[0].valeurTotale").value(3600.0));
        mvc.perform(get("/api/receptions/" + id).with(users.consultation()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lignes.length()").value(1))
                .andExpect(jsonPath("$.lignes[0].produitCode").value("P00001"))
                .andExpect(jsonPath("$.lignes[0].codeSource").value("CODE_FIXE"));
        mvc.perform(get("/api/receptions/999999").with(users.consultation()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RECEPTION_INTROUVABLE"));
    }
}
