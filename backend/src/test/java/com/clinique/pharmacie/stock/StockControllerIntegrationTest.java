package com.clinique.pharmacie.stock;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import com.clinique.pharmacie.structure.EmplacementRepository;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

@IntegrationTest
class StockControllerIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired StockService stock;
    @Autowired EmplacementRepository emplacements;

    private void entrer(long lot, int q, long emplacement) {
        stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION, lot, q, null, emplacement, "RECEPTION", 1L),
                f.utilisateur());
    }

    @Test
    void stockListeInclutProduitSansStock() throws Exception {
        long id = f.produit("P00001", "Compresse", 100, 5, "1.00");
        mvc.perform(get("/api/stock").with(users.consultation()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.content[0].produitId").value(id))
                .andExpect(jsonPath("$.content[0].quantiteCentrale").value(0))
                .andExpect(jsonPath("$.content[0].sousSeuil").value(true))
                .andExpect(jsonPath("$.content[0].prochainePeremption").doesNotExist());
        mvc.perform(get("/api/stock").param("sousSeuil", "true").with(users.consultation()))
                .andExpect(jsonPath("$.total").value(1));
    }

    @Test
    void valeurEtProchainePeremption() throws Exception {
        long p = f.produit("P00001", "Compresse", 100, 0, "1.00");
        long a = f.lot(p, "A", LocalDate.of(2027, 1, 31), "2.5000");
        long b = f.lot(p, "B", LocalDate.of(2026, 12, 31), "3.0000");
        long bloc = f.satellite("Chirurgie", "Bloc 1");
        entrer(a, 10, f.central());
        entrer(b, 4, f.central());
        entrer(a, 7, bloc);
        mvc.perform(get("/api/stock").with(users.consultation()))
                .andExpect(jsonPath("$.content[0].quantiteCentrale").value(14))
                .andExpect(jsonPath("$.content[0].quantiteTotale").value(21))
                .andExpect(jsonPath("$.content[0].valeurCentrale").value(37.00))
                .andExpect(jsonPath("$.content[0].prochainePeremption").value("2026-12-31"))
                .andExpect(jsonPath("$.content[0].sousSeuil").value(false));
        mvc.perform(get("/api/stock").param("sousSeuil", "true").with(users.consultation()))
                .andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void rechercheParCodeScanne() throws Exception {
        long p = f.produitAvecCode("P00001", "Seringue 5 ml", 100, "03453120000011");
        f.produit("P00002", "Compresse", 100, 0, "1.00");
        long lot = f.lot(p, "A", LocalDate.of(2027, 1, 31), "1.0000");
        mvc.perform(get("/api/stock").param("q", "L%08d".formatted(lot)).with(users.consultation()))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.content[0].produitId").value(p));
        mvc.perform(get("/api/stock").param("q", "]d2010345312000001117271231").with(users.consultation()))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.content[0].produitId").value(p));
    }

    @Test
    void detailParLotTrieFefo() throws Exception {
        long p = f.produit("P00001", "Compresse", 100, 0, "1.00");
        long tard = f.lot(p, "TARD", LocalDate.of(2028, 1, 31), "1.0000");
        long tot = f.lot(p, "TOT", LocalDate.of(2027, 1, 31), "1.0000");
        long bloc = f.satellite("Chirurgie", "Bloc 1");
        entrer(tard, 5, f.central());
        entrer(tot, 2, bloc);
        entrer(tot, 3, f.central());
        mvc.perform(get("/api/stock/produits/" + p).with(users.preparateur()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].numeroLot").value("TOT"))
                .andExpect(jsonPath("$[0].emplacementType").value("CENTRAL"))
                .andExpect(jsonPath("$[0].quantite").value(3))
                .andExpect(jsonPath("$[1].numeroLot").value("TOT"))
                .andExpect(jsonPath("$[1].emplacementNom").value("Chirurgie – Bloc 1"))
                .andExpect(jsonPath("$[2].numeroLot").value("TARD"));
    }

    @Test
    void mouvementsPagines() throws Exception {
        long p = f.produit("P00001", "Compresse", 100, 0, "1.00");
        long a = f.lot(p, "A", LocalDate.of(2027, 1, 31), "1.0000");
        entrer(a, 1, f.central());
        entrer(a, 2, f.central());
        mvc.perform(get("/api/mouvements").param("produitId", String.valueOf(p)).param("size", "500")
                        .with(users.consultation()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.size").value(100))
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.content[0].quantite").value(2))
                .andExpect(jsonPath("$.content[0].type").value("RECEPTION"))
                .andExpect(jsonPath("$.content[0].numeroLot").value("A"))
                .andExpect(jsonPath("$.content[0].destinationNom").value("Pharmacie Centrale"))
                .andExpect(jsonPath("$.content[0].utilisateur").value("Test pharmacien"));
    }

    @Test
    void colonneEnTransit() throws Exception {
        long p = f.produit("P00001", "Seringue 5 ml", 100, 0, "1.00");
        long lot = f.lot(p, "L1", LocalDate.of(2027, 6, 30), "1.0000");
        entrer(lot, 100, f.central());
        stock.enregistrer(new MouvementCommand(MouvementType.ENVOI, lot, 30, f.central(),
                emplacements.transit().getId(), "DEMANDE", 1L), f.utilisateur());
        mvc.perform(get("/api/stock").param("q", "Seringue").with(users.consultation()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].quantiteCentrale").value(70))
                .andExpect(jsonPath("$.content[0].quantiteTransit").value(30))
                .andExpect(jsonPath("$.content[0].quantiteTotale").value(100));
    }
}
