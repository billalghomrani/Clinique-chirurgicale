package com.clinique.pharmacie.stock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;

import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

@IntegrationTest
class StockServiceIntegrationTest {

    @Autowired StockService stock;
    @Autowired Fixtures f;
    @Autowired JdbcClient jdbc;

    long lot;
    long central;
    long bloc;
    long user;

    @BeforeEach
    void donnees() {
        long produit = f.produit("P00001", "Compresse", 100, 0, "1.00");
        lot = f.lot(produit, "AB1", LocalDate.of(2027, 6, 30), "0.1200");
        central = f.central();
        bloc = f.satellite("Chirurgie", "Bloc 1");
        user = f.utilisateur();
    }

    private void mouvement(MouvementType type, int q, Long source, Long destination) {
        stock.enregistrer(new MouvementCommand(type, lot, q, source, destination, null, null), user);
    }

    @Test
    void entreeAugmenteStock() {
        mouvement(MouvementType.RECEPTION, 10, null, central);
        assertThat(f.stock(lot, central)).isEqualTo(10);
        assertThat(f.compter("mouvement")).isEqualTo(1);
    }

    @Test
    void transfertDeplaceStock() {
        mouvement(MouvementType.RECEPTION, 10, null, central);
        mouvement(MouvementType.ENVOI, 4, central, bloc);
        assertThat(f.stock(lot, central)).isEqualTo(6);
        assertThat(f.stock(lot, bloc)).isEqualTo(4);
    }

    @Test
    void sortieSuperieureAuStockRefusee() {
        mouvement(MouvementType.RECEPTION, 6, null, central);
        long avant = f.compter("mouvement");
        assertThatThrownBy(() -> mouvement(MouvementType.ENVOI, 7, central, bloc))
                .isInstanceOfSatisfying(BusinessException.class,
                        e -> assertThat(e.getCode()).isEqualTo("STOCK_INSUFFISANT"));
        assertThat(f.stock(lot, central)).isEqualTo(6);
        assertThat(f.stock(lot, bloc)).isZero();
        assertThat(f.compter("mouvement")).isEqualTo(avant);
    }

    @Test
    void quantiteNulleRefusee() {
        assertThatThrownBy(() -> mouvement(MouvementType.RECEPTION, 0, null, central))
                .isInstanceOfSatisfying(BusinessException.class,
                        e -> assertThat(e.getCode()).isEqualTo("QUANTITE_INVALIDE"));
    }

    @Test
    void invariantStockEgaleSommeMouvements() {
        mouvement(MouvementType.RECEPTION, 50, null, central);
        mouvement(MouvementType.ENVOI, 20, central, bloc);
        mouvement(MouvementType.RETOUR_SERVICE, 5, bloc, central);
        mouvement(MouvementType.DESTRUCTION, 3, central, null);
        mouvement(MouvementType.AJUSTEMENT_INVENTAIRE, 2, null, bloc);

        long ecarts = jdbc.sql("""
                with flux as (
                    select destination_id as emplacement_id, lot_id, quantite from mouvement where destination_id is not null
                    union all
                    select source_id, lot_id, -quantite from mouvement where source_id is not null)
                select count(*) from (
                    select f.emplacement_id, f.lot_id, sum(f.quantite) as attendu from flux f group by 1, 2) a
                full join stock s on s.lot_id = a.lot_id and s.emplacement_id = a.emplacement_id
                where coalesce(a.attendu, 0) <> coalesce(s.quantite, 0)""").query(Long.class).single();
        assertThat(ecarts).isZero();
        assertThat(f.stock(lot, central)).isEqualTo(32);
        assertThat(f.stock(lot, bloc)).isEqualTo(17);
    }

    @Test
    void mouvementImmuable() {
        mouvement(MouvementType.RECEPTION, 10, null, central);
        assertThatThrownBy(() -> jdbc.sql("update mouvement set quantite = 1").update())
                .hasMessageContaining("mouvement immuable");
    }
}
