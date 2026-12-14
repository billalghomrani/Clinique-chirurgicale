package com.clinique.pharmacie.quarantaine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Quarantaine (isoler, libérer, détruire) et lots bloqués (cahier des charges §9, §12). */
@IntegrationTest
class QuarantaineIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired JdbcClient jdbc;

    long central;
    long quarantaine;
    long produit;
    long lot;
    long lotPerime;

    @BeforeEach
    void donnees() {
        central = f.central();
        quarantaine = jdbc.sql("select id from emplacement where type = 'QUARANTAINE'").query(Long.class).single();
        produit = f.produit("P00001", "Amoxicilline 1 g", 12, 0, "40.00");
        lot = f.lot(produit, "A-100", LocalDate.of(2027, 9, 30), "40.0000");
        lotPerime = f.lot(produit, "A-050", LocalDate.of(2026, 10, 31), "40.0000");
        f.stockCentral(lot, 50);
        f.stockCentral(lotPerime, 8);
    }

    private ResultActions operation(String chemin, long lotId, int quantite, String motif, RequestPostProcessor qui)
            throws Exception {
        return mvc.perform(post("/api/quarantaine/" + chemin).with(qui).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"lotId\":%d,\"quantite\":%d,\"motif\":\"%s\"}".formatted(lotId, quantite, motif)));
    }

    @Test
    void isolerPuisLibererEtDetruire() throws Exception {
        operation("isolements", lot, 20, "Emballage abîmé", users.pharmacien()).andExpect(status().isNoContent());
        assertThat(f.stock(lot, central)).isEqualTo(30);
        assertThat(f.stock(lot, quarantaine)).isEqualTo(20);
        mvc.perform(get("/api/quarantaine").with(users.consultation()))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].quantite").value(20))
                .andExpect(jsonPath("$[0].valeur").value(800.0))
                .andExpect(jsonPath("$[0].motif").value("Emballage abîmé"));
        operation("liberations", lot, 15, "Contrôle conforme", users.pharmacien()).andExpect(status().isNoContent());
        operation("destructions", lot, 5, "Non conforme", users.admin()).andExpect(status().isNoContent());
        assertThat(f.stock(lot, central)).isEqualTo(45);
        assertThat(f.stock(lot, quarantaine)).isZero();
        mvc.perform(get("/api/quarantaine/operations").param("lotId", String.valueOf(lot)).with(users.pharmacien()))
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.content[0].type").value("DESTRUCTION"))
                .andExpect(jsonPath("$.content[0].utilisateur").isNotEmpty());
        assertThat(jdbc.sql("select count(*) from journal_audit where entite = 'LOT' and entite_id = ?").param(lot)
                .query(Long.class).single()).isEqualTo(3);
    }

    @Test
    void unLotPerimeNeSortPasDeQuarantaine() throws Exception {
        operation("isolements", lotPerime, 8, "Périmé", users.pharmacien()).andExpect(status().isNoContent());
        operation("liberations", lotPerime, 8, "Erreur", users.pharmacien())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LOT_PERIME"));
        operation("liberations", lot, 1, "Rien isolé", users.pharmacien())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STOCK_INSUFFISANT"));
    }

    @Test
    void seulsLePharmacienEtLAdministrateurDecident() throws Exception {
        operation("isolements", lot, 1, "x", users.preparateur()).andExpect(status().isForbidden());
        operation("isolements", lot, 1, "x", users.consultation()).andExpect(status().isForbidden());
        operation("isolements", lot, 1, "", users.pharmacien()).andExpect(status().isBadRequest());
        mvc.perform(get("/api/quarantaine").with(users.satellite(f.satellite("Chirurgie", "Bloc 1"))))
                .andExpect(status().isForbidden());
    }

    @Test
    void bloquerUnLotEtIsolerSonStockCentral() throws Exception {
        mvc.perform(post("/api/lots/" + lot + "/blocage").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motif\":\"Rappel du fabricant\",\"isolerStockCentral\":true}"))
                .andExpect(status().isNoContent());
        assertThat(f.stock(lot, central)).isZero();
        assertThat(f.stock(lot, quarantaine)).isEqualTo(50);
        mvc.perform(get("/api/lots/bloques").with(users.consultation()))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].motif").value("Rappel du fabricant"))
                .andExpect(jsonPath("$[0].quantiteQuarantaine").value(50))
                .andExpect(jsonPath("$[0].quantiteCentrale").value(0))
                .andExpect(jsonPath("$[0].bloquePar").isNotEmpty());
        operation("liberations", lot, 10, "Contrôle", users.pharmacien())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LOT_BLOQUE"));
        mvc.perform(post("/api/lots/" + lot + "/blocage").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"motif\":\"Encore\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LOT_DEJA_BLOQUE"));
        mvc.perform(post("/api/lots/" + lot + "/deblocage").with(users.pharmacien()).with(csrf()))
                .andExpect(status().isNoContent());
        mvc.perform(post("/api/lots/" + lot + "/deblocage").with(users.pharmacien()).with(csrf()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LOT_NON_BLOQUE"));
        operation("liberations", lot, 10, "Rappel levé", users.pharmacien()).andExpect(status().isNoContent());
        assertThat(jdbc.sql("select action from journal_audit where entite = 'LOT' order by id")
                .query(String.class).list())
                .containsExactly("ISOLEMENT_LOT", "BLOCAGE_LOT", "DEBLOCAGE_LOT", "LIBERATION_LOT");
    }

    @Test
    void unLotBloqueNEstPasPropose() throws Exception {
        long sat = f.satellite("Chirurgie", "Bloc 1");
        long demande = f.demandeValidee(sat, produit, 10);
        mvc.perform(post("/api/lots/" + lot + "/blocage").with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"motif\":\"Rappel\"}"))
                .andExpect(status().isNoContent());
        assertThat(f.stock(lot, central)).isEqualTo(50);
        mvc.perform(get("/api/demandes/" + demande + "/lots-centraux").with(users.pharmacien()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get("/api/stock/produits/" + produit).with(users.pharmacien()))
                .andExpect(jsonPath("$[?(@.numeroLot == 'A-100')].bloque").value(true))
                .andExpect(jsonPath("$[?(@.numeroLot == 'A-100')].motifBlocage").value("Rappel"));
    }
}
