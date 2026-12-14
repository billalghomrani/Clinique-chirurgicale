package com.clinique.pharmacie.retour;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.List;

import com.clinique.pharmacie.stock.MouvementCommand;
import com.clinique.pharmacie.stock.MouvementType;
import com.clinique.pharmacie.stock.StockService;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import com.jayway.jsonpath.JsonPath;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** Retours d'une pharmacie satellite vers la centrale et décisions de la centrale (cahier des charges §9). */
@IntegrationTest
class RetourIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired StockService stock;
    @Autowired JdbcClient jdbc;

    long sat;
    long autreSat;
    long central;
    long transit;
    long quarantaine;
    long produit;
    long lotBon;
    long lotPerime;

    @BeforeEach
    void donnees() {
        sat = f.satellite("Chirurgie", "Bloc 1");
        autreSat = f.satellite("Gynécologie", "Salle 2");
        central = f.central();
        transit = emplacement("TRANSIT");
        quarantaine = emplacement("QUARANTAINE");
        produit = f.produit("P00001", "Compresse stérile", 10, 0, "1.50");
        lotBon = f.lot(produit, "L-BON", LocalDate.of(2027, 6, 30), "1.5000");
        lotPerime = f.lot(produit, "L-PERIME", LocalDate.of(2026, 11, 30), "1.5000");
        long u = f.utilisateur();
        for (long lot : new long[] {lotBon, lotPerime}) {
            stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION, lot, 30, null, sat, null, null), u);
        }
    }

    private long emplacement(String type) {
        return jdbc.sql("select id from emplacement where type = ?").param(type).query(Long.class).single();
    }

    private ResultActions envoyer(long pharmacie, String lignes) throws Exception {
        return mvc.perform(post("/api/retours").with(users.satellite(pharmacie)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Fin de semaine\",\"lignes\":[" + lignes + "]}"));
    }

    private String ligne(long lot, int quantite, String etat, String motif) {
        return """
                {"lotId":%d,"quantite":%d,"etat":"%s","motif":"%s"}""".formatted(lot, quantite, etat, motif);
    }

    private long creerRetour() throws Exception {
        String json = envoyer(sat, ligne(lotBon, 10, "INTACT", "Surplus") + ","
                + ligne(lotPerime, 5, "INTACT", "Périmé")).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(json, "$.id")).longValue();
    }

    private List<Long> lignes(long retour) {
        return jdbc.sql("select id from ligne_retour where retour_id = ? order by lot_id").param(retour)
                .query(Long.class).list();
    }

    private ResultActions traiter(long retour, String decisions) throws Exception {
        return mvc.perform(post("/api/retours/" + retour + "/traitement").with(users.pharmacien()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"lignes\":[" + decisions + "]}"));
    }

    @Test
    void laPharmacieEnvoieLesProduitsEnTransit() throws Exception {
        envoyer(sat, ligne(lotBon, 10, "INTACT", "Surplus") + "," + ligne(lotPerime, 5, "INTACT", "Périmé"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.numero").value(Matchers.matchesPattern("RET-2026-\\d{5}")))
                .andExpect(jsonPath("$.statut").value("ENVOYE"))
                .andExpect(jsonPath("$.pharmacie").isNotEmpty())
                .andExpect(jsonPath("$.lignes.length()").value(2))
                .andExpect(jsonPath("$.lignes[?(@.lotNumero == 'L-PERIME')].perime").value(true))
                .andExpect(jsonPath("$.lignes[?(@.lotNumero == 'L-BON')].valeur").value(15.0));
        assertThat(f.stock(lotBon, sat)).isEqualTo(20);
        assertThat(f.stock(lotBon, transit)).isEqualTo(10);
        assertThat(f.stock(lotPerime, transit)).isEqualTo(5);
        assertThat(jdbc.sql("select count(*) from journal_audit where action = 'CREATION_RETOUR'")
                .query(Long.class).single()).isEqualTo(1);
        mvc.perform(get("/api/demandes/compteurs").with(users.pharmacien()))
                .andExpect(jsonPath("$.retours").value(1));
    }

    @Test
    void onNeRendPasPlusQueSonStock() throws Exception {
        envoyer(sat, ligne(lotBon, 31, "INTACT", "Surplus"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STOCK_INSUFFISANT"));
        envoyer(autreSat, ligne(lotBon, 1, "INTACT", "Surplus"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STOCK_INSUFFISANT"));
        envoyer(sat, ligne(lotBon, 1, "INTACT", "Surplus") + "," + ligne(lotBon, 1, "OUVERT", "Ouvert"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LIGNES_EN_DOUBLE"));
        envoyer(sat, ligne(lotBon, 1, "INTACT", ""))
                .andExpect(status().isBadRequest());
        assertThat(f.compter("retour")).isZero();
    }

    @Test
    void seuleLaPharmacieSatelliteEnvoieUnRetour() throws Exception {
        mvc.perform(post("/api/retours").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"lignes\":[" + ligne(lotBon, 1, "INTACT", "x") + "]}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void laCentraleDecideLigneParLigne() throws Exception {
        long retour = creerRetour();
        List<Long> ids = lignes(retour); // lotBon puis lotPerime
        traiter(retour, """
                {"ligneId":%d,"decision":"ACCEPTE"},{"ligneId":%d,"decision":"QUARANTAINE","motif":"À contrôler"}"""
                .formatted(ids.get(0), ids.get(1)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("TRAITE"))
                .andExpect(jsonPath("$.traitePar").isNotEmpty())
                .andExpect(jsonPath("$.lignes[?(@.lotNumero == 'L-BON')].decision").value("ACCEPTE"));
        assertThat(f.stock(lotBon, central)).isEqualTo(10);
        assertThat(f.stock(lotPerime, quarantaine)).isEqualTo(5);
        assertThat(f.stock(lotBon, transit)).isZero();
        assertThat(jdbc.sql("select motif from operation_quarantaine where lot_id = ?").param(lotPerime)
                .query(String.class).single()).isEqualTo("À contrôler");
        traiter(retour, """
                {"ligneId":%d,"decision":"ACCEPTE"},{"ligneId":%d,"decision":"DETRUIT","motif":"x"}"""
                .formatted(ids.get(0), ids.get(1)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("RETOUR_DEJA_TRAITE"));
    }

    @Test
    void unProduitPerimeOuOuvertNeRejointPasLeStockDisponible() throws Exception {
        long retour = creerRetour();
        List<Long> ids = lignes(retour);
        traiter(retour, """
                {"ligneId":%d,"decision":"ACCEPTE"},{"ligneId":%d,"decision":"ACCEPTE"}"""
                .formatted(ids.get(0), ids.get(1)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LOT_PERIME"));
        String json = envoyer(sat, ligne(lotBon, 2, "OUVERT", "Boîte ouverte")).andReturn().getResponse()
                .getContentAsString();
        long ouvert = ((Number) JsonPath.read(json, "$.id")).longValue();
        traiter(ouvert, "{\"ligneId\":%d,\"decision\":\"ACCEPTE\"}".formatted(lignes(ouvert).get(0)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("RETOUR_NON_ACCEPTABLE"));
        assertThat(f.stock(lotBon, central)).isZero();
    }

    @Test
    void refusEtDestructionDemandentUnMotifEtToutesLesLignes() throws Exception {
        long retour = creerRetour();
        List<Long> ids = lignes(retour);
        traiter(retour, "{\"ligneId\":%d,\"decision\":\"ACCEPTE\"}".formatted(ids.get(0)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("DECISION_MANQUANTE"));
        traiter(retour, """
                {"ligneId":%d,"decision":"REFUSE"},{"ligneId":%d,"decision":"DETRUIT","motif":"Périmé"}"""
                .formatted(ids.get(0), ids.get(1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MOTIF_REQUIS"));
        traiter(retour, """
                {"ligneId":%d,"decision":"REFUSE","motif":"Pas un surplus"},{"ligneId":%d,"decision":"DETRUIT","motif":"Périmé"}"""
                .formatted(ids.get(0), ids.get(1)))
                .andExpect(status().isOk());
        assertThat(f.stock(lotBon, sat)).isEqualTo(30);
        assertThat(f.stock(lotPerime, transit)).isZero();
        assertThat(f.stock(lotPerime, quarantaine)).isZero();
        assertThat(jdbc.sql("select count(*) from mouvement where type = 'DESTRUCTION' and lot_id = ?").param(lotPerime)
                .query(Long.class).single()).isEqualTo(1);
        assertThat(jdbc.sql("select details from journal_audit where action = 'TRAITEMENT_RETOUR'")
                .query(String.class).single()).contains("refuse (Pas un surplus)").contains("detruit (Périmé)");
    }

    @Test
    void lePreparateurNeDecidePas() throws Exception {
        long retour = creerRetour();
        mvc.perform(post("/api/retours/" + retour + "/traitement").with(users.preparateur()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"lignes\":[{\"ligneId\":1,\"decision\":\"ACCEPTE\"}]}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void chacunVoitSesRetours() throws Exception {
        long retour = creerRetour();
        mvc.perform(get("/api/retours").with(users.satellite(sat)))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.content[0].quantite").value(15))
                .andExpect(jsonPath("$.content[0].nombreLignes").value(2));
        mvc.perform(get("/api/retours").with(users.satellite(autreSat)))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/retours/" + retour).with(users.satellite(autreSat)))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/retours").param("statut", "ENVOYE").param("q", "compresse").with(users.consultation()))
                .andExpect(jsonPath("$.total").value(1));
        mvc.perform(get("/api/retours").param("statut", "TRAITE").with(users.consultation()))
                .andExpect(jsonPath("$.total").value(0));
    }
}
