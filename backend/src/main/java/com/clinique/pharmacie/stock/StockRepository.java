package com.clinique.pharmacie.stock;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Écritures atomiques sur la table {@code stock} (quantité d'un lot dans un emplacement). */
@Repository
class StockRepository {

    private final JdbcClient jdbc;

    StockRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Retire {@code q} unités si elles sont disponibles ; renvoie le nombre de lignes modifiées (0 = stock insuffisant). */
    int decrementer(long lotId, long emplacementId, int q) {
        return jdbc.sql("""
                        update stock set quantite = quantite - :q
                        where lot_id = :lot and emplacement_id = :emplacement and quantite >= :q""")
                .param("q", q).param("lot", lotId).param("emplacement", emplacementId)
                .update();
    }

    void incrementer(long lotId, long emplacementId, int q) {
        jdbc.sql("""
                        insert into stock (lot_id, emplacement_id, quantite) values (:lot, :emplacement, :q)
                        on conflict (lot_id, emplacement_id) do update set quantite = stock.quantite + excluded.quantite""")
                .param("q", q).param("lot", lotId).param("emplacement", emplacementId)
                .update();
    }

    int quantiteTotaleLot(long lotId) {
        return jdbc.sql("select coalesce(sum(quantite), 0) from stock where lot_id = ?")
                .param(lotId).query(Integer.class).single();
    }
}
