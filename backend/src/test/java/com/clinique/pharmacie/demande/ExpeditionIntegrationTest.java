package com.clinique.pharmacie.demande;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.List;

import com.clinique.pharmacie.demande.DemandeDtos.AccordRequest;
import com.clinique.pharmacie.demande.DemandeDtos.DemandeRequest;
import com.clinique.pharmacie.demande.DemandeDtos.DemandeResponse;
import com.clinique.pharmacie.demande.DemandeDtos.LigneDemandeRequest;
import com.clinique.pharmacie.demande.DemandeDtos.ValiderRequest;
import com.clinique.pharmacie.structure.EmplacementRepository;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import com.clinique.pharmacie.utilisateur.Role;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** « Confirmer l'envoi » : les lots préparés passent de la centrale à « En transit » (conception §7.4–7.5). */
@IntegrationTest
class ExpeditionIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired DemandeService demandes;
    @Autowired EmplacementRepository emplacements;
    @Autowired JdbcClient jdbc;

    long seringue;
    long satA;
    long l1;
    long demande;
    long ligne;
    long central;
    long transit;

    @BeforeEach
    void donnees() {
        seringue = f.produit("P00001", "Seringue 5 ml", 100, 0, "1.00");
        satA = f.satellite("Chirurgie", "Bloc 1");
        l1 = f.lot(seringue, "L1", LocalDate.of(2027, 3, 31), "1.0000");
        f.stockCentral(l1, 300);
        demande = f.demandeValidee(satA, seringue, 250);
        ligne = demandes.detail(demande, users.details("pharmacien", Role.PHARMACIEN)).lignes().get(0).id();
        central = f.central();
        transit = emplacements.transit().getId();
    }

    private static String prep(long ligneId, long lotId, int quantite) {
        return "{\"ligneDemandeId\":%d,\"lotId\":%d,\"quantite\":%d}".formatted(ligneId, lotId, quantite);
    }

    private ResultActions expedier(long id, RequestPostProcessor qui, String... lignes) throws Exception {
        return mvc.perform(post("/api/demandes/" + id + "/expedier").with(qui).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"lignes\":[" + String.join(",", lignes) + "]}"));
    }

    private long mouvementsEnvoi() {
        return jdbc.sql("select count(*) from mouvement where type = 'ENVOI'").query(Long.class).single();
    }

    @Test
    void expedierDeplaceVersTransit() throws Exception {
        expedier(demande, users.preparateur(), prep(ligne, l1, 250))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("EXPEDIEE"))
                .andExpect(jsonPath("$.expedieePar").value("Test preparateur"))
                .andExpect(jsonPath("$.expedieeLe").value(Matchers.startsWith("2026-12-08T10:00")))
                .andExpect(jsonPath("$.lignes[0].quantiteEnvoyee").value(250))
                .andExpect(jsonPath("$.envois.length()").value(1))
                .andExpect(jsonPath("$.envois[0].numeroLot").value("L1"))
                .andExpect(jsonPath("$.envois[0].quantiteEnvoyee").value(250))
                .andExpect(jsonPath("$.envois[0].codeLot").value(Matchers.matchesPattern("L\\d{8}")));
        assertThat(f.stock(l1, central)).isEqualTo(50);
        assertThat(f.stock(l1, transit)).isEqualTo(250);
        assertThat(jdbc.sql("""
                        select count(*) from mouvement
                        where type = 'ENVOI' and document_type = 'DEMANDE' and document_id = ?
                          and source_id = ? and destination_id = ? and quantite = 250""")
                .params(demande, central, transit).query(Long.class).single()).isEqualTo(1);
        assertThat(mouvementsEnvoi()).isEqualTo(1);
    }

    @Test
    void deuxLotsPourUneLigne() throws Exception {
        long l2 = f.lot(seringue, "L2", LocalDate.of(2027, 6, 30), "1.0000");
        f.stockCentral(l2, 150);
        expedier(demande, users.pharmacien(), prep(ligne, l1, 100), prep(ligne, l2, 150))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.envois.length()").value(2))
                .andExpect(jsonPath("$.lignes[0].quantiteEnvoyee").value(250))
                .andExpect(jsonPath("$.lignes[0].quantiteAccordee").value(250));
        assertThat(f.stock(l1, transit)).isEqualTo(100);
        assertThat(f.stock(l2, transit)).isEqualTo(150);
    }

    @Test
    void moinsQueLAccordeAjusteLAccord() throws Exception {
        expedier(demande, users.preparateur(), prep(ligne, l1, 200))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lignes[0].quantiteDemandee").value(250))
                .andExpect(jsonPath("$.lignes[0].quantiteAccordee").value(200))
                .andExpect(jsonPath("$.lignes[0].motif").value("STOCK_INSUFFISANT"));
    }

    @Test
    void depasseLAccordeRefuse() throws Exception {
        expedier(demande, users.preparateur(), prep(ligne, l1, 260))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PREPARATION_DEPASSE_ACCORDE"));
        assertThat(f.stock(l1, central)).isEqualTo(300);
    }

    @Test
    void ligneInconnue() throws Exception {
        expedier(demande, users.preparateur(), prep(999_999L, l1, 10))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LIGNE_INCONNUE"));
    }

    @Test
    void memeLotDeuxFois() throws Exception {
        expedier(demande, users.preparateur(), prep(ligne, l1, 10), prep(ligne, l1, 20))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LIGNES_EN_DOUBLE"));
    }

    @Test
    void lotDUnAutreProduit() throws Exception {
        long gants = f.produit("P00002", "Gants stériles", 100, 0, "1.00");
        long g1 = f.lot(gants, "G1", LocalDate.of(2027, 3, 31), "1.0000");
        f.stockCentral(g1, 300);
        expedier(demande, users.preparateur(), prep(ligne, g1, 10))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LOT_AUTRE_PRODUIT"));
    }

    @Test
    void lotPerime() throws Exception {
        long perime = f.lot(seringue, "P1", LocalDate.of(2026, 12, 1), "1.0000");
        f.stockCentral(perime, 300);
        expedier(demande, users.preparateur(), prep(ligne, perime, 100))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LOT_PERIME"));
        assertThat(f.stock(perime, central)).isEqualTo(300);
    }

    @Test
    void stockInsuffisantRienNEstEnregistre() throws Exception {
        long gants = f.produit("P00002", "Gants stériles", 100, 0, "1.00");
        long g1 = f.lot(gants, "G1", LocalDate.of(2027, 3, 31), "1.0000");
        f.stockCentral(g1, 10);
        var sat = users.detailsSatellite(satA);
        var pharmacien = users.details("pharmacien", Role.PHARMACIEN);
        long id = demandes.creer(new DemandeRequest(false, null, List.of(new LigneDemandeRequest(seringue, 250),
                new LigneDemandeRequest(gants, 20))), sat).id();
        demandes.envoyer(id, sat);
        DemandeResponse d = demandes.detail(id, pharmacien);
        long ls = d.lignes().get(0).id();
        long lg = d.lignes().get(1).id();
        demandes.valider(id, new ValiderRequest(List.of(new AccordRequest(ls, 250, null, null),
                new AccordRequest(lg, 20, null, null))), pharmacien);
        long envoisAvant = mouvementsEnvoi();

        expedier(id, users.preparateur(), prep(ls, l1, 250), prep(lg, g1, 20))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STOCK_INSUFFISANT"));

        mvc.perform(get("/api/demandes/" + id).with(users.pharmacien()))
                .andExpect(jsonPath("$.statut").value("VALIDEE"))
                .andExpect(jsonPath("$.envois.length()").value(0));
        assertThat(f.stock(l1, central)).isEqualTo(300);
        assertThat(f.stock(g1, central)).isEqualTo(10);
        assertThat(f.compter("ligne_envoi")).isZero();
        assertThat(mouvementsEnvoi()).isEqualTo(envoisAvant);
    }

    @Test
    void expedierDeuxFois() throws Exception {
        expedier(demande, users.preparateur(), prep(ligne, l1, 250)).andExpect(status().isOk());
        expedier(demande, users.preparateur(), prep(ligne, l1, 250))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DEMANDE_STATUT_INVALIDE"));
        assertThat(f.stock(l1, central)).isEqualTo(50);
        assertThat(mouvementsEnvoi()).isEqualTo(1);
    }

    @Test
    void lotsCentrauxFefo() throws Exception {
        long perime = f.lot(seringue, "P1", LocalDate.of(2026, 12, 1), "1.0000");
        f.stockCentral(perime, 10);
        long l3 = f.lot(seringue, "L3", LocalDate.of(2027, 1, 31), "1.0000");
        f.stockCentral(l3, 20);
        mvc.perform(get("/api/demandes/" + demande + "/lots-centraux").with(users.preparateur()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].lotId").value(l3))
                .andExpect(jsonPath("$[0].numeroLot").value("L3"))
                .andExpect(jsonPath("$[0].quantite").value(20))
                .andExpect(jsonPath("$[0].produitId").value(seringue))
                .andExpect(jsonPath("$[1].lotId").value(l1));
    }

    @Test
    void satelliteNePeutPasExpedier() throws Exception {
        expedier(demande, users.satellite(satA), prep(ligne, l1, 250))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/demandes/" + demande + "/lots-centraux").with(users.satellite(satA)))
                .andExpect(status().isForbidden());
    }
}
