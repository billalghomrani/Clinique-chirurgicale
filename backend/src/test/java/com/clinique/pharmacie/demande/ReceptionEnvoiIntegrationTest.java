package com.clinique.pharmacie.demande;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.List;

import com.clinique.pharmacie.demande.DemandeDtos.ExpedierRequest;
import com.clinique.pharmacie.demande.DemandeDtos.LigneExpeditionRequest;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Réception de l'envoi par la pharmacie satellite (conception §7.6) : rien n'entre avant sa confirmation. */
@IntegrationTest
class ReceptionEnvoiIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired DemandeService demandes;
    @Autowired ExpeditionService expedition;
    @Autowired EmplacementRepository emplacements;

    long seringue;
    long satA;
    long satB;
    long l1;
    long demande;
    long envoi;
    long central;
    long transit;

    @BeforeEach
    void donnees() {
        seringue = f.produit("P00001", "Seringue 5 ml", 100, 0, "1.00");
        satA = f.satellite("Chirurgie", "Bloc 1");
        satB = f.satellite("Gynécologie", "Salle 2");
        l1 = f.lot(seringue, "L1", LocalDate.of(2027, 3, 31), "1.0000");
        f.stockCentral(l1, 300);
        demande = f.demandeExpediee(satA, seringue, l1, 250);
        envoi = demandes.detail(demande, users.detailsSatellite(satA)).envois().get(0).id();
        central = f.central();
        transit = emplacements.transit().getId();
    }

    private static String recu(long ligneEnvoiId, int quantite, String motif, String texte) {
        return "{\"ligneEnvoiId\":%d,\"quantiteRecue\":%d,\"motif\":%s,\"motifTexte\":%s}".formatted(ligneEnvoiId,
                quantite, motif == null ? "null" : "\"" + motif + "\"", texte == null ? "null" : "\"" + texte + "\"");
    }

    private ResultActions receptionner(long id, RequestPostProcessor qui, String... lignes) throws Exception {
        return mvc.perform(post("/api/demandes/" + id + "/receptionner").with(qui).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"lignes\":[" + String.join(",", lignes) + "]}"));
    }

    @Test
    void rienNEntreAvantConfirmation() {
        assertThat(f.stock(l1, satA)).isZero();
        assertThat(f.stock(l1, transit)).isEqualTo(250);
        assertThat(f.stock(l1, central)).isEqualTo(50);
    }

    @Test
    void receptionComplete() throws Exception {
        receptionner(demande, users.satellite(satA), recu(envoi, 250, "MANQUANT", "ignoré"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("RECUE"))
                .andExpect(jsonPath("$.recuePar").value("Test satellite-" + satA))
                .andExpect(jsonPath("$.recueLe").value(Matchers.startsWith("2026-12-08T10:00")))
                .andExpect(jsonPath("$.envois[0].quantiteRecue").value(250))
                .andExpect(jsonPath("$.envois[0].motif").doesNotExist())
                .andExpect(jsonPath("$.envois[0].motifTexte").doesNotExist());
        assertThat(f.stock(l1, satA)).isEqualTo(250);
        assertThat(f.stock(l1, transit)).isZero();
    }

    @Test
    void receptionAvecEcart() throws Exception {
        receptionner(demande, users.satellite(satA), recu(envoi, 240, "MANQUANT", null))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("RECUE_ECART"))
                .andExpect(jsonPath("$.envois[0].quantiteRecue").value(240))
                .andExpect(jsonPath("$.envois[0].motif").value("MANQUANT"));
        assertThat(f.stock(l1, satA)).isEqualTo(240);
        assertThat(f.stock(l1, transit)).isEqualTo(10);
    }

    @Test
    void rienRecuSurUneLigne() throws Exception {
        receptionner(demande, users.satellite(satA), recu(envoi, 0, "ENDOMMAGE", null))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("RECUE_ECART"));
        assertThat(f.stock(l1, satA)).isZero();
        assertThat(f.stock(l1, transit)).isEqualTo(250);
    }

    @Test
    void conservationDesQuantites() throws Exception {
        receptionner(demande, users.satellite(satA), recu(envoi, 240, "MANQUANT", null)).andExpect(status().isOk());
        assertThat(f.stock(l1, central) + f.stock(l1, transit) + f.stock(l1, satA)).isEqualTo(300);
    }

    @Test
    void ecartSansMotif() throws Exception {
        receptionner(demande, users.satellite(satA), recu(envoi, 240, null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MOTIF_REQUIS"));
        receptionner(demande, users.satellite(satA), recu(envoi, 240, "AUTRE", " "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MOTIF_REQUIS"));
    }

    @Test
    void plusQueLEnvoye() throws Exception {
        receptionner(demande, users.satellite(satA), recu(envoi, 251, null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("QUANTITE_RECUE_TROP_GRANDE"));
        assertThat(f.stock(l1, satA)).isZero();
    }

    @Test
    void ligneManquanteDansLaRequete() throws Exception {
        long l2 = f.lot(seringue, "L2", LocalDate.of(2027, 6, 30), "1.0000");
        f.stockCentral(l2, 100);
        long id = f.demandeValidee(satA, seringue, 100);
        var pharmacien = users.details("pharmacien", Role.PHARMACIEN);
        long ligne = demandes.detail(id, pharmacien).lignes().get(0).id();
        expedition.expedier(id, new ExpedierRequest(List.of(new LigneExpeditionRequest(ligne, l1, 40),
                new LigneExpeditionRequest(ligne, l2, 60))), pharmacien);
        var envois = demandes.detail(id, users.detailsSatellite(satA)).envois();
        receptionner(id, users.satellite(satA), recu(envois.get(0).id(), 40, null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LIGNES_INCOMPLETES"));
        receptionner(id, users.satellite(satA), recu(envoi, 250, null, null), recu(envois.get(1).id(), 60, null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LIGNES_INCOMPLETES"));
    }

    @Test
    void receptionnerDeuxFois() throws Exception {
        receptionner(demande, users.satellite(satA), recu(envoi, 250, null, null)).andExpect(status().isOk());
        receptionner(demande, users.satellite(satA), recu(envoi, 250, null, null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DEMANDE_STATUT_INVALIDE"));
        assertThat(f.stock(l1, satA)).isEqualTo(250);
    }

    @Test
    void autrePharmacieNePeutPasReceptionner() throws Exception {
        receptionner(demande, users.satellite(satB), recu(envoi, 250, null, null))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("DEMANDE_INTROUVABLE"));
    }

    @Test
    void pharmacienNePeutPasReceptionner() throws Exception {
        receptionner(demande, users.pharmacien(), recu(envoi, 250, null, null))
                .andExpect(status().isForbidden());
    }

    @Test
    void compteurAReceptionner() throws Exception {
        mvc.perform(get("/api/demandes/compteurs").with(users.satellite(satA)))
                .andExpect(jsonPath("$.aReceptionner").value(1));
        receptionner(demande, users.satellite(satA), recu(envoi, 250, null, null)).andExpect(status().isOk());
        mvc.perform(get("/api/demandes/compteurs").with(users.satellite(satA)))
                .andExpect(jsonPath("$.aReceptionner").value(0));
    }
}
