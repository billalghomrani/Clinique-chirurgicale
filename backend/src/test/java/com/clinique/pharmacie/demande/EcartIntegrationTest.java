package com.clinique.pharmacie.demande;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

import com.clinique.pharmacie.demande.DemandeDtos.ExpedierRequest;
import com.clinique.pharmacie.demande.DemandeDtos.LigneExpeditionRequest;
import com.clinique.pharmacie.demande.DemandeDtos.LigneReceptionEnvoiRequest;
import com.clinique.pharmacie.demande.DemandeDtos.ReceptionEnvoiRequest;
import com.clinique.pharmacie.structure.EmplacementRepository;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import com.clinique.pharmacie.utilisateur.Role;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Écarts de réception (retour au stock central ou perte) et envois non réceptionnés (conception §7.7). */
@IntegrationTest
class EcartIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired DemandeService demandes;
    @Autowired ExpeditionService expedition;
    @Autowired EmplacementRepository emplacements;
    @Autowired JdbcClient jdbc;

    long seringue;
    long satA;
    long l1;
    long demande;
    long envoi;
    long central;
    long transit;

    @BeforeEach
    void donnees() {
        seringue = f.produit("P00001", "Seringue 5 ml", 100, 0, "1.00");
        satA = f.satellite("Chirurgie", "Bloc 1");
        l1 = f.lot(seringue, "L1", LocalDate.of(2027, 3, 31), "1.0000");
        f.stockCentral(l1, 300);
        demande = f.demandeExpediee(satA, seringue, l1, 250);
        var sat = users.detailsSatellite(satA);
        envoi = demandes.detail(demande, sat).envois().get(0).id();
        expedition.receptionner(demande, new ReceptionEnvoiRequest(List.of(
                new LigneReceptionEnvoiRequest(envoi, 240, MotifReception.MANQUANT, null))), sat);
        central = f.central();
        transit = emplacements.transit().getId();
    }

    private ResultActions traiter(long ligneEnvoiId, RequestPostProcessor qui, String traitement, String motif)
            throws Exception {
        return mvc.perform(post("/api/ecarts/" + ligneEnvoiId + "/traiter").with(qui).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"traitement\":\"%s\",\"motif\":%s}".formatted(traitement,
                        motif == null ? "null" : "\"" + motif + "\"")));
    }

    private String statut(long id) {
        return demandes.detail(id, users.details("pharmacien", Role.PHARMACIEN)).statut().name();
    }

    @Test
    void listeDesEcarts() throws Exception {
        mvc.perform(get("/api/ecarts").with(users.consultation()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].ligneEnvoiId").value(envoi))
                .andExpect(jsonPath("$[0].demandeId").value(demande))
                .andExpect(jsonPath("$[0].emplacementNom").value("Chirurgie – Bloc 1"))
                .andExpect(jsonPath("$[0].produitNom").value("Seringue 5 ml"))
                .andExpect(jsonPath("$[0].numeroLot").value("L1"))
                .andExpect(jsonPath("$[0].quantiteEnvoyee").value(250))
                .andExpect(jsonPath("$[0].quantiteRecue").value(240))
                .andExpect(jsonPath("$[0].ecart").value(10))
                .andExpect(jsonPath("$[0].motif").value("MANQUANT"));
    }

    @Test
    void retourAuStockCentral() throws Exception {
        traiter(envoi, users.pharmacien(), "RETOUR_CENTRAL", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.demandeId").value(demande))
                .andExpect(jsonPath("$.statut").value("CLOTUREE"));
        assertThat(f.stock(l1, central)).isEqualTo(60);
        assertThat(f.stock(l1, transit)).isZero();
        assertThat(jdbc.sql("""
                        select count(*) from mouvement where type = 'RETOUR_TRANSIT' and quantite = 10
                          and source_id = ? and destination_id = ? and document_type = 'DEMANDE' and document_id = ?""")
                .params(transit, central, demande).query(Long.class).single()).isEqualTo(1);
        mvc.perform(get("/api/ecarts").with(users.pharmacien())).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get("/api/demandes/" + demande).with(users.pharmacien()))
                .andExpect(jsonPath("$.clotureeLe").exists())
                .andExpect(jsonPath("$.envois[0].traitement").value("RETOUR_CENTRAL"))
                .andExpect(jsonPath("$.envois[0].traitePar").value("Test pharmacien"));
    }

    @Test
    void declarerUnePerte() throws Exception {
        traiter(envoi, users.pharmacien(), "PERTE", "Ampoules cassées")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("CLOTUREE"));
        assertThat(f.stock(l1, transit)).isZero();
        assertThat(f.stock(l1, central)).isEqualTo(50);
        assertThat(jdbc.sql("""
                        select count(*) from mouvement where type = 'PERTE_TRANSIT' and quantite = 10
                          and source_id = ? and destination_id is null""")
                .param(transit).query(Long.class).single()).isEqualTo(1);
        mvc.perform(get("/api/demandes/" + demande).with(users.satellite(satA)))
                .andExpect(jsonPath("$.envois[0].traitementMotif").value("Ampoules cassées"));
    }

    @Test
    void perteSansMotif() throws Exception {
        traiter(envoi, users.pharmacien(), "PERTE", " ")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MOTIF_REQUIS"));
        assertThat(f.stock(l1, transit)).isEqualTo(10);
    }

    @Test
    void deuxEcartsUnSeulTraite() throws Exception {
        long l2 = f.lot(seringue, "L2", LocalDate.of(2027, 6, 30), "1.0000");
        f.stockCentral(l2, 100);
        long id = f.demandeValidee(satA, seringue, 100);
        var pharmacien = users.details("pharmacien", Role.PHARMACIEN);
        var sat = users.detailsSatellite(satA);
        long ligne = demandes.detail(id, pharmacien).lignes().get(0).id();
        expedition.expedier(id, new ExpedierRequest(List.of(new LigneExpeditionRequest(ligne, l1, 40),
                new LigneExpeditionRequest(ligne, l2, 60))), pharmacien);
        var envois = demandes.detail(id, sat).envois();
        long e1 = envois.get(0).id();
        long e2 = envois.get(1).id();
        expedition.receptionner(id, new ReceptionEnvoiRequest(List.of(
                new LigneReceptionEnvoiRequest(e1, 35, MotifReception.MANQUANT, null),
                new LigneReceptionEnvoiRequest(e2, 50, MotifReception.ENDOMMAGE, null))), sat);
        int totalL1 = f.stock(l1, central) + f.stock(l1, transit) + f.stock(l1, satA);

        traiter(e1, users.pharmacien(), "RETOUR_CENTRAL", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("RECUE_ECART"));
        assertThat(statut(id)).isEqualTo("RECUE_ECART");
        mvc.perform(get("/api/ecarts").with(users.pharmacien()))
                .andExpect(jsonPath("$[?(@.demandeId == " + id + ")]").isNotEmpty())
                .andExpect(jsonPath("$.length()").value(2));
        assertThat(f.stock(l1, central) + f.stock(l1, transit) + f.stock(l1, satA)).isEqualTo(totalL1);

        traiter(e2, users.pharmacien(), "PERTE", "Cartons écrasés")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("CLOTUREE"));
        mvc.perform(get("/api/ecarts").with(users.pharmacien())).andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void dejaTraite() throws Exception {
        traiter(envoi, users.pharmacien(), "RETOUR_CENTRAL", null).andExpect(status().isOk());
        traiter(envoi, users.pharmacien(), "PERTE", "Encore")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ECART_DEJA_TRAITE"));
        assertThat(f.stock(l1, central)).isEqualTo(60);
    }

    @Test
    void ligneSansEcart() throws Exception {
        long id = f.demandeExpediee(satA, seringue, l1, 10);
        var sat = users.detailsSatellite(satA);
        long e = demandes.detail(id, sat).envois().get(0).id();
        traiter(e, users.pharmacien(), "RETOUR_CENTRAL", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ECART_INEXISTANT"));
        traiter(999_999L, users.pharmacien(), "RETOUR_CENTRAL", null)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ECART_INEXISTANT"));
    }

    @Test
    void envoisNonReceptionnes() throws Exception {
        long id = f.demandeExpediee(satA, seringue, l1, 10);
        jdbc.sql("update demande set expediee_le = ? where id = ?")
                .params(OffsetDateTime.parse("2026-12-05T09:00:00+01:00"), id).update();
        mvc.perform(get("/api/envois-en-transit").with(users.pharmacien()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].demandeId").value(id))
                .andExpect(jsonPath("$[0].emplacementNom").value("Chirurgie – Bloc 1"))
                .andExpect(jsonPath("$[0].joursDepuisEnvoi").value(3))
                .andExpect(jsonPath("$[0].nombreLignes").value(1));
    }

    @Test
    void compteurEcarts() throws Exception {
        mvc.perform(get("/api/demandes/compteurs").with(users.pharmacien()))
                .andExpect(jsonPath("$.ecarts").value(1));
        traiter(envoi, users.pharmacien(), "RETOUR_CENTRAL", null).andExpect(status().isOk());
        mvc.perform(get("/api/demandes/compteurs").with(users.pharmacien()))
                .andExpect(jsonPath("$.ecarts").value(0));
    }

    @Test
    void preparateurNePeutPasTraiter() throws Exception {
        traiter(envoi, users.preparateur(), "RETOUR_CENTRAL", null).andExpect(status().isForbidden());
    }

    @Test
    void satelliteNeVoitPasLesEcarts() throws Exception {
        mvc.perform(get("/api/ecarts").with(users.satellite(satA))).andExpect(status().isForbidden());
        mvc.perform(get("/api/envois-en-transit").with(users.satellite(satA))).andExpect(status().isForbidden());
    }
}
