package com.clinique.pharmacie.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.List;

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

/**
 * Cahier des charges §12 : les modifications des demandes, des quantités et des validations, comme celles des
 * achats, des produits et des comptes, laissent une ligne dans le journal d'audit.
 */
@IntegrationTest
class AuditIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired JdbcClient jdbc;

    long seringue;
    long satA;
    long lot;

    @BeforeEach
    void donnees() {
        seringue = f.produit("P00001", "Seringue 5 ml", 100, 0, "1.00");
        satA = f.satellite("Chirurgie", "Bloc 1");
        lot = f.lot(seringue, "L1", LocalDate.of(2027, 3, 31), "1.0000");
        f.stockCentral(lot, 300);
    }

    private List<String> actions(String entite, long id) {
        return jdbc.sql("select action from journal_audit where entite = ? and entite_id = ? order by id")
                .params(entite, id).query(String.class).list();
    }

    private String details(String action) {
        return jdbc.sql("select details from journal_audit where action = ?").param(action).query(String.class)
                .single();
    }

    private String json(String chemin, String corps) throws Exception {
        return mvc.perform(post(chemin).with(users.satellite(satA)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(corps))
                .andExpect(status().is2xxSuccessful()).andReturn().getResponse().getContentAsString();
    }

    @Test
    void toutLeParcoursDUneDemandeEstTrace() throws Exception {
        long id = ((Number) JsonPath.read(json("/api/demandes",
                "{\"urgent\":false,\"lignes\":[{\"produitId\":%d,\"quantite\":200}]}".formatted(seringue)),
                "$.id")).longValue();
        mvc.perform(put("/api/demandes/" + id).with(users.satellite(satA)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"urgent\":true,\"lignes\":[{\"produitId\":%d,\"quantite\":250}]}".formatted(seringue)))
                .andExpect(status().isOk());
        mvc.perform(post("/api/demandes/" + id + "/envoyer").with(users.satellite(satA)).with(csrf()))
                .andExpect(status().isOk());
        String detail = mvc.perform(get("/api/demandes/" + id).with(users.pharmacien())).andReturn().getResponse()
                .getContentAsString();
        long ligne = ((Number) JsonPath.read(detail, "$.lignes[0].id")).longValue();
        mvc.perform(post("/api/demandes/" + id + "/valider").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lignes\":[{\"ligneId\":%d,\"quantiteAccordee\":200,\"motif\":\"STOCK_INSUFFISANT\"}]}"
                                .formatted(ligne)))
                .andExpect(status().isOk());
        mvc.perform(post("/api/demandes/" + id + "/expedier").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lignes\":[{\"ligneDemandeId\":%d,\"lotId\":%d,\"quantite\":200}]}"
                                .formatted(ligne, lot)))
                .andExpect(status().isOk());
        detail = mvc.perform(get("/api/demandes/" + id).with(users.satellite(satA))).andReturn().getResponse()
                .getContentAsString();
        long envoi = ((Number) JsonPath.read(detail, "$.envois[0].id")).longValue();
        json("/api/demandes/" + id + "/receptionner",
                "{\"lignes\":[{\"ligneEnvoiId\":%d,\"quantiteRecue\":195,\"motif\":\"MANQUANT\"}]}".formatted(envoi));
        mvc.perform(post("/api/ecarts/" + envoi + "/traiter").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"traitement\":\"PERTE\",\"motif\":\"Ampoules cassées\"}"))
                .andExpect(status().isOk());

        assertThat(actions("DEMANDE", id)).containsExactly("CREATION_DEMANDE", "MODIFICATION_DEMANDE",
                "ENVOI_DEMANDE", "VALIDATION_DEMANDE", "EXPEDITION_DEMANDE", "RECEPTION_DEMANDE", "TRAITEMENT_ECART");
        assertThat(details("MODIFICATION_DEMANDE"))
                .isEqualTo("Avant : Seringue 5 ml × 200\nAprès : Seringue 5 ml × 250");
        assertThat(details("VALIDATION_DEMANDE"))
                .isEqualTo("Seringue 5 ml : demandé 250, accordé 200 (STOCK_INSUFFISANT)");
        assertThat(details("EXPEDITION_DEMANDE")).isEqualTo("Seringue 5 ml lot L1 × 200");
        assertThat(details("RECEPTION_DEMANDE"))
                .isEqualTo("Seringue 5 ml lot L1 : envoyé 200, reçu 195 (MANQUANT)");
        assertThat(details("TRAITEMENT_ECART"))
                .isEqualTo("Seringue 5 ml lot L1 : 5 manquant(s), PERTE – Ampoules cassées");
        String auteur = jdbc.sql("select u.username from journal_audit j join app_user u on u.id = j.utilisateur_id"
                + " where j.action = 'VALIDATION_DEMANDE'").query(String.class).single();
        assertThat(auteur).isEqualTo("pharmacien");

        mvc.perform(get("/api/audit").param("entite", "DEMANDE").param("q", "STOCK_INSUFFISANT")
                        .with(users.pharmacien()))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.content[0].action").value("VALIDATION_DEMANDE"))
                .andExpect(jsonPath("$.content[0].utilisateur").value("Test pharmacien"));
    }

    @Test
    void refusEtAnnulationAvecLeurMotif() throws Exception {
        long refusee = f.demandeEnvoyee(satA, seringue, 10);
        mvc.perform(post("/api/demandes/" + refusee + "/refuser").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"motif\":\"Produit non référencé\"}"))
                .andExpect(status().isOk());
        long annulee = f.demandeEnvoyee(satA, seringue, 10);
        mvc.perform(post("/api/demandes/" + annulee + "/annuler").with(users.satellite(satA)).with(csrf()))
                .andExpect(status().isOk());
        assertThat(details("REFUS_DEMANDE")).isEqualTo("Produit non référencé");
        assertThat(details("ANNULATION_DEMANDE")).isEqualTo("Statut avant annulation : ENVOYEE");
    }

    @Test
    void produitBonEtCompteTraces() throws Exception {
        long categorie = jdbc.sql("select categorie_id from produit where id = ?").param(seringue)
                .query(Long.class).single();
        mvc.perform(put("/api/produits/" + seringue).with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(("{\"code\":\"P00001\",\"nom\":\"Seringue 5 ml\",\"categorieId\":%d,"
                                + "\"uniteBase\":\"unité\",\"unitesParBoite\":100,\"seuilMin\":40,"
                                + "\"prixAchat\":1.00,\"prixUsage\":1.20}").formatted(categorie)))
                .andExpect(status().isOk());
        assertThat(details("MODIFICATION_PRODUIT")).contains("seuil min 0").contains("seuil min 40");

        long fournisseur = f.fournisseur("Biopharm");
        String bon = mvc.perform(post("/api/bons-demande").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(("{\"numero\":\"bd-12\",\"dateBon\":\"2026-12-08\",\"fournisseurId\":%d,"
                                + "\"lignes\":[{\"produitId\":%d,\"mode\":\"BOITE\",\"quantite\":3}]}")
                                .formatted(fournisseur, seringue)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long bonId = ((Number) JsonPath.read(bon, "$.id")).longValue();
        mvc.perform(post("/api/bons-demande/" + bonId + "/envoyer").with(users.pharmacien()).with(csrf()))
                .andExpect(status().isOk());
        assertThat(actions("BON_DEMANDE", bonId)).containsExactly("CREATION_BON", "ENVOI_BON");
        assertThat(details("ENVOI_BON")).isEqualTo("Biopharm – Seringue 5 ml × 3 boîte(s)");

        long compte = users.details("preparateur", com.clinique.pharmacie.utilisateur.Role.PREPARATEUR).id();
        mvc.perform(put("/api/utilisateurs/" + compte + "/mot-de-passe").with(users.admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"motDePasse\":\"Secret-2026!\"}"))
                .andExpect(status().is2xxSuccessful());
        assertThat(details("CHANGEMENT_MOT_DE_PASSE")).doesNotContain("Secret-2026!");
    }

    @Test
    void valeursPourLesFiltres() throws Exception {
        f.demandeEnvoyee(satA, seringue, 10);
        mvc.perform(get("/api/audit/valeurs").with(users.admin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.actions").value(org.hamcrest.Matchers.hasItems("CREATION_DEMANDE",
                        "ENVOI_DEMANDE")))
                .andExpect(jsonPath("$.entites").value(org.hamcrest.Matchers.hasItem("DEMANDE")))
                .andExpect(jsonPath("$.utilisateurs[*].id").value(
                        org.hamcrest.Matchers.hasItem((int) users.detailsSatellite(satA).id())));
        mvc.perform(get("/api/audit/valeurs").with(users.preparateur())).andExpect(status().isForbidden());
    }
}
