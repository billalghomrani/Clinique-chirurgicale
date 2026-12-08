package com.clinique.pharmacie.stock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.produit.Produit;
import com.clinique.pharmacie.produit.ProduitRepository;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

@IntegrationTest
class LotServiceIntegrationTest {

    static final LocalDate JUIN_2027 = LocalDate.of(2027, 6, 30);

    @Autowired LotService lots;
    @Autowired StockService stock;
    @Autowired ProduitRepository produits;
    @Autowired Fixtures f;

    Produit produit;

    @BeforeEach
    void donnees() {
        produit = produits.findById(f.produit("P00001", "Compresse", 100, 0, "1.00")).orElseThrow();
    }

    @Test
    void creeLotNormalise() {
        Lot lot = lots.trouverOuCreer(produit, " ab-12 ", JUIN_2027, new BigDecimal("0.5000"), 10);
        assertThat(lot.getNumero()).isEqualTo("AB-12");
        assertThat(lot.getDatePeremption()).isEqualTo(JUIN_2027);
    }

    @Test
    void memeLotMemeDateReutilise() {
        Lot a = lots.trouverOuCreer(produit, "AB-12", JUIN_2027, new BigDecimal("0.5000"), 10);
        Lot b = lots.trouverOuCreer(produit, "ab-12", JUIN_2027, new BigDecimal("0.5000"), 10);
        assertThat(b.getId()).isEqualTo(a.getId());
    }

    @Test
    void memeLotAutreDateRefuse() {
        lots.trouverOuCreer(produit, "AB-12", JUIN_2027, new BigDecimal("0.5000"), 10);
        assertThatThrownBy(() -> lots.trouverOuCreer(produit, "AB-12", LocalDate.of(2027, 7, 31),
                new BigDecimal("0.5000"), 10))
                .isInstanceOfSatisfying(BusinessException.class,
                        e -> assertThat(e.getCode()).isEqualTo("LOT_PEREMPTION_INCOHERENTE"));
    }

    @Test
    void prixMoyenPondere() {
        Lot lot = lots.trouverOuCreer(produit, "AB-12", JUIN_2027, new BigDecimal("10.0000"), 100);
        stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION, lot.getId(), 100, null, f.central(), null, null),
                f.utilisateur());
        Lot meme = lots.trouverOuCreer(produit, "AB-12", JUIN_2027, new BigDecimal("13.0000"), 50);
        assertThat(meme.getPrixAchatUnitaire()).isEqualByComparingTo("11.0000");
    }
}
