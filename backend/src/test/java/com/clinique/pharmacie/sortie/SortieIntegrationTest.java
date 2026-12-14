package com.clinique.pharmacie.sortie;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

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

/** Sorties d'une pharmacie satellite : remise au personnel ou au patient, retours du service. */
@IntegrationTest
class SortieIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired StockService stock;
    @Autowired JdbcClient jdbc;

    long sat;
    long autreSat;
    long produit;
    long lotProche;
    long lotLoin;
    long lotPerime;
    long medecin;
    long infirmier;

    @BeforeEach
    void donnees() {
        sat = f.satellite("Chirurgie", "Bloc 1");
        autreSat = f.satellite("Gynécologie", "Salle 2");
        produit = f.produit("P00001", "Seringue 5 ml", 100, 0, "2.00");
        lotProche = f.lot(produit, "L-PROCHE", LocalDate.of(2027, 3, 31), "2.0000");
        lotLoin = f.lot(produit, "L-LOIN", LocalDate.of(2028, 1, 31), "3.0000");
        lotPerime = f.lot(produit, "L-PERIME", LocalDate.of(2026, 12, 1), "2.0000");
        long u = f.utilisateur();
        for (long lot : new long[] {lotProche, lotLoin, lotPerime}) {
            stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION, lot, 20, null, sat, null, null), u);
        }
        medecin = jdbc.sql("insert into personnel (nom, prenom, categorie) values ('Benali', 'Karim', 'MEDECIN') returning id")
                .query(Long.class).single();
        infirmier = jdbc.sql("insert into personnel (nom, categorie) values ('Amrani', 'INFIRMIER') returning id")
                .query(Long.class).single();
    }

    private ResultActions creer(long pharmacie, String json) throws Exception {
        return mvc.perform(post("/api/sorties").with(users.satellite(pharmacie)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private String sortieMedecin(long lot, int demande, int remis) {
        return """
                {"demandeurType":"MEDECIN","personnelId":%d,"patientNom":"Mme Kaci","numeroDossier":"D-77",
                 "lignes":[{"produitId":%d,"quantiteDemandee":%d,"lots":[{"lotId":%d,"quantite":%d}]}]}"""
                .formatted(medecin, produit, demande, lot, remis);
    }

    @Test
    void remiseAUnMedecinPourUnPatient() throws Exception {
        creer(sat, sortieMedecin(lotProche, 5, 5))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.numero").value(Matchers.matchesPattern("SOR-2026-\\d{5}")))
                .andExpect(jsonPath("$.demandeurType").value("MEDECIN"))
                .andExpect(jsonPath("$.demandeurNom").value("Karim Benali"))
                .andExpect(jsonPath("$.patientNom").value("Mme Kaci"))
                .andExpect(jsonPath("$.numeroDossier").value("D-77"))
                .andExpect(jsonPath("$.service").value("Chirurgie"))
                .andExpect(jsonPath("$.lignes[0].quantiteRemise").value(5))
                .andExpect(jsonPath("$.lignes[0].lots[0].numeroLot").value("L-PROCHE"));
        assertThat(f.stock(lotProche, sat)).isEqualTo(15);
        assertThat(jdbc.sql("select count(*) from mouvement where type = 'SORTIE' and destination_id is null")
                .query(Long.class).single()).isEqualTo(1);
        assertThat(jdbc.sql("select reference from journal_audit where action = 'CREATION_SORTIE'")
                .query(String.class).single()).startsWith("SOR-2026-");
    }

    @Test
    void remiseAuPatientSansPersonnel() throws Exception {
        creer(sat, """
                {"demandeurType":"PATIENT","patientNom":"M. Ouali",
                 "lignes":[{"produitId":%d,"quantiteDemandee":2,"lots":[{"lotId":%d,"quantite":2}]}]}"""
                .formatted(produit, lotLoin))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.demandeurNom").value("M. Ouali"))
                .andExpect(jsonPath("$.personnelId").isEmpty());
        creer(sat, """
                {"demandeurType":"PATIENT","lignes":[{"produitId":%d,"quantiteDemandee":2,"lots":[{"lotId":%d,"quantite":2}]}]}"""
                .formatted(produit, lotLoin))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("PATIENT_REQUIS"));
    }

    @Test
    void sansPatientLeMotifEstObligatoire() throws Exception {
        String sansMotif = """
                {"demandeurType":"INFIRMIER","personnelId":%d,
                 "lignes":[{"produitId":%d,"quantiteDemandee":2,"lots":[{"lotId":%d,"quantite":2}]}]}"""
                .formatted(infirmier, produit, lotLoin);
        creer(sat, sansMotif).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("MOTIF_REQUIS"));
        creer(sat, sansMotif.replace("\"personnelId\"", "\"motif\":\"Chariot de soins\",\"personnelId\""))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.motif").value("Chariot de soins"))
                .andExpect(jsonPath("$.demandeurNom").value("Amrani"));
    }

    @Test
    void lePersonnelDoitCorrespondreALaCategorieEtEtreActif() throws Exception {
        creer(sat, sortieMedecin(lotProche, 1, 1).replace("\"MEDECIN\"", "\"SAGE_FEMME\""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("DEMANDEUR_INCOHERENT"));
        jdbc.sql("update personnel set actif = false where id = ?").param(medecin).update();
        creer(sat, sortieMedecin(lotProche, 1, 1))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PERSONNEL_INACTIF"));
        creer(sat, sortieMedecin(lotProche, 1, 1).replace("\"personnelId\":" + medecin + ",", ""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("PERSONNEL_REQUIS"));
    }

    @Test
    void unLotPerimeOuBloqueNePeutPasEtreRemis() throws Exception {
        creer(sat, sortieMedecin(lotPerime, 1, 1))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LOT_PERIME"));
        jdbc.sql("update lot set bloque = true where id = ?").param(lotProche).update();
        creer(sat, sortieMedecin(lotProche, 1, 1))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LOT_BLOQUE"));
        assertThat(f.compter("sortie")).isZero();
    }

    @Test
    void stockEtQuantitesControles() throws Exception {
        creer(sat, sortieMedecin(lotProche, 50, 30))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STOCK_INSUFFISANT"));
        creer(sat, sortieMedecin(lotProche, 2, 3))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("QUANTITE_REMISE_DEPASSE"));
        creer(autreSat, sortieMedecin(lotProche, 2, 2))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STOCK_INSUFFISANT"));
        creer(sat, """
                {"demandeurType":"MEDECIN","personnelId":%d,"patientNom":"X",
                 "lignes":[{"produitId":%d,"quantiteDemandee":2,"lots":[]}]}""".formatted(medecin, produit))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("SORTIE_VIDE"));
        assertThat(f.stock(lotProche, sat)).isEqualTo(20);
    }

    @Test
    void remisePartielleMarqueeIncomplete() throws Exception {
        creer(sat, sortieMedecin(lotProche, 10, 4)).andExpect(status().isCreated());
        mvc.perform(get("/api/sorties").with(users.satellite(sat)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.content[0].quantiteRemise").value(4))
                .andExpect(jsonPath("$.content[0].incomplete").value(true));
    }

    @Test
    void servicesLisiblesParLaPharmacie() throws Exception {
        mvc.perform(get("/api/sorties/services").with(users.satellite(sat)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.nom == 'Chirurgie')]").exists());
    }

    @Test
    void laCentraleNeCreePasDeSortie() throws Exception {
        mvc.perform(post("/api/sorties").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(sortieMedecin(lotProche, 1, 1)))
                .andExpect(status().isForbidden());
    }

    @Test
    void chaquePharmacieNeVoitQueSesSortiesLaCentraleVoitTout() throws Exception {
        String r = creer(sat, sortieMedecin(lotProche, 1, 1)).andReturn().getResponse().getContentAsString();
        long id = ((Number) JsonPath.read(r, "$.id")).longValue();
        mvc.perform(get("/api/sorties/" + id).with(users.satellite(autreSat)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("SORTIE_INTROUVABLE"));
        mvc.perform(get("/api/sorties").with(users.satellite(autreSat)))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/sorties").with(users.consultation()))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.content[0].pharmacie").value("Chirurgie – Bloc 1"));
        mvc.perform(get("/api/sorties/" + id).with(users.pharmacien()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.numero").value(Matchers.matchesPattern("SOR-2026-\\d{5}")));
    }

    @Test
    void filtresEtTotauxParPersonne() throws Exception {
        creer(sat, sortieMedecin(lotProche, 3, 3)).andExpect(status().isCreated());
        creer(sat, sortieMedecin(lotLoin, 2, 2)).andExpect(status().isCreated());
        creer(sat, """
                {"demandeurType":"INFIRMIER","personnelId":%d,"motif":"Chariot",
                 "lignes":[{"produitId":%d,"quantiteDemandee":1,"lots":[{"lotId":%d,"quantite":1}]}]}"""
                .formatted(infirmier, produit, lotProche)).andExpect(status().isCreated());

        mvc.perform(get("/api/sorties").param("demandeurType", "INFIRMIER").with(users.pharmacien()))
                .andExpect(jsonPath("$.total").value(1));
        mvc.perform(get("/api/sorties").param("q", "kaci").with(users.pharmacien()))
                .andExpect(jsonPath("$.total").value(2));
        mvc.perform(get("/api/sorties").param("du", "2026-12-09").with(users.pharmacien()))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/sorties/totaux").param("emplacementId", String.valueOf(sat)).with(users.pharmacien()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].demandeurNom").value("Karim Benali"))
                .andExpect(jsonPath("$[0].nombreSorties").value(2))
                .andExpect(jsonPath("$[0].quantiteNette").value(5))
                .andExpect(jsonPath("$[0].valeurNette").value(12.0));
    }

    @Test
    void retourDuServiceIntactRentreEnStockLeResteNon() throws Exception {
        String r = creer(sat, sortieMedecin(lotProche, 5, 5)).andReturn().getResponse().getContentAsString();
        long id = ((Number) JsonPath.read(r, "$.id")).longValue();
        long lotSortie = ((Number) JsonPath.read(r, "$.lignes[0].lots[0].id")).longValue();
        String retour = """
                {"renduPar":"Inf. Amrani","lignes":[
                  {"lotSortieId":%d,"quantite":2,"etat":"INTACT","motif":"Non utilisé"},
                  {"lotSortieId":%d,"quantite":1,"etat":"OUVERT","motif":"Emballage ouvert"}]}"""
                .formatted(lotSortie, lotSortie);
        mvc.perform(post("/api/sorties/" + id + "/retours").with(users.satellite(sat)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(retour))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.retours.length()").value(2))
                .andExpect(jsonPath("$.lignes[0].lots[0].quantiteRetournee").value(3));
        assertThat(f.stock(lotProche, sat)).isEqualTo(17);

        mvc.perform(post("/api/sorties/" + id + "/retours").with(users.satellite(sat)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"renduPar":"X","lignes":[{"lotSortieId":%d,"quantite":3,"etat":"INTACT","motif":"m"}]}"""
                                .formatted(lotSortie)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("RETOUR_DEPASSE_REMIS"));
        mvc.perform(post("/api/sorties/" + id + "/retours").with(users.satellite(autreSat)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"renduPar":"X","lignes":[{"lotSortieId":%d,"quantite":1,"etat":"INTACT","motif":"m"}]}"""
                                .formatted(lotSortie)))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/sorties/totaux").with(users.pharmacien()))
                .andExpect(jsonPath("$[0].quantiteNette").value(2));
    }
}
