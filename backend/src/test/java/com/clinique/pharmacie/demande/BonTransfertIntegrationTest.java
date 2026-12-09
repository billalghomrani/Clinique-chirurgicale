package com.clinique.pharmacie.demande;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@IntegrationTest
class BonTransfertIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;

    long seringue;
    long satA;
    long l1;

    @BeforeEach
    void donnees() {
        seringue = f.produit("P00001", "Seringue 5 ml", 100, 0, "1.00");
        satA = f.satellite("Chirurgie", "Bloc 1");
        l1 = f.lot(seringue, "L1", LocalDate.of(2027, 3, 31), "1.0000");
        f.stockCentral(l1, 300);
    }

    @Test
    void avantExpedition() throws Exception {
        long id = f.demandeValidee(satA, seringue, 100);
        mvc.perform(get("/api/demandes/" + id + "/bon-transfert").with(users.preparateur()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BON_TRANSFERT_INDISPONIBLE"));
    }

    @Test
    void satelliteTelechargeSonBon() throws Exception {
        long id = f.demandeExpediee(satA, seringue, l1, 100);
        mvc.perform(get("/api/demandes/" + id + "/bon-transfert").with(users.satellite(satA)))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(header().string("Content-Disposition",
                        Matchers.allOf(Matchers.startsWith("inline"),
                                Matchers.matchesPattern(".*bon-transfert-DEM-2026-\\d{5}\\.pdf.*"))));
    }

    @Test
    void autrePharmacie() throws Exception {
        long id = f.demandeExpediee(satA, seringue, l1, 100);
        long satB = f.satellite("Gynécologie", "Salle 2");
        mvc.perform(get("/api/demandes/" + id + "/bon-transfert").with(users.satellite(satB)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("DEMANDE_INTROUVABLE"));
    }
}
