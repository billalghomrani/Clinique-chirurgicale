package com.clinique.pharmacie.stock;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import com.clinique.pharmacie.structure.EmplacementRepository;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

/** « Ma pharmacie » : une pharmacie satellite ne voit que son propre stock et ses propres mouvements. */
@IntegrationTest
class MaPharmacieIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired StockService stock;
    @Autowired EmplacementRepository emplacements;

    long satA;
    long satB;

    @BeforeEach
    void stockEnvoye() {
        satA = f.satellite("Chirurgie", "Bloc 1");
        satB = f.satellite("Gynécologie", "Salle 2");
        long p = f.produit("P00001", "Seringue 5 ml", 100, 0, "1.00");
        long lot = f.lot(p, "L1", LocalDate.of(2027, 6, 30), "1.0000");
        long central = f.central();
        long transit = emplacements.transit().getId();
        long u = f.utilisateur();
        stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION, lot, 100, null, central, null, null), u);
        stock.enregistrer(new MouvementCommand(MouvementType.ENVOI, lot, 30, central, transit, "DEMANDE", 1L), u);
        stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION_ENVOI, lot, 10, transit, satA, "DEMANDE", 1L), u);
        stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION_ENVOI, lot, 5, transit, satB, "DEMANDE", 2L), u);
    }

    @Test
    void maPharmacieNeMontreQueSonStock() throws Exception {
        mvc.perform(get("/api/ma-pharmacie/stock").with(users.satellite(satA)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].quantite").value(10))
                .andExpect(jsonPath("$[0].numeroLot").value("L1"))
                .andExpect(jsonPath("$[0].produitNom").value("Seringue 5 ml"))
                .andExpect(jsonPath("$[0].unitesParBoite").value(100));
    }

    @Test
    void mesMouvements() throws Exception {
        mvc.perform(get("/api/ma-pharmacie/mouvements").with(users.satellite(satA)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.content[0].type").value("RECEPTION_ENVOI"))
                .andExpect(jsonPath("$.content[0].quantite").value(10))
                .andExpect(jsonPath("$.content[0].destinationNom").value("Chirurgie – Bloc 1"));
    }

    @Test
    void centralNAccedePasAMaPharmacie() throws Exception {
        mvc.perform(get("/api/ma-pharmacie/stock").with(users.pharmacien()))
                .andExpect(status().isForbidden());
    }
}
