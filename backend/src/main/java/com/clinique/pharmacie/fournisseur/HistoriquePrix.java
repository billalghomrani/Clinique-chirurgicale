package com.clinique.pharmacie.fournisseur;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Prix réellement payés : dernier prix de réception de chaque produit chez chaque fournisseur. */
@Component
public class HistoriquePrix {

    public record FournisseurProduit(long fournisseurId, long produitId) {
    }

    /** {@code prixUnitaire} : prix d'une unité de base, tel qu'enregistré sur la ligne de réception. */
    public record DernierPrix(BigDecimal prixUnitaire, LocalDate date) {
    }

    private final JdbcClient jdbc;

    HistoriquePrix(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Pour chaque (fournisseur, produit) déjà reçu parmi {@code produitIds} : la ligne de réception payante la plus
     * récente. Les lignes à prix nul (unités gratuites, dons) ne sont pas un prix.
     */
    public Map<FournisseurProduit, DernierPrix> derniersPrixUnitaires(Collection<Long> produitIds) {
        Map<FournisseurProduit, DernierPrix> resultat = new HashMap<>();
        if (produitIds.isEmpty()) {
            return resultat;
        }
        jdbc.sql("""
                        select distinct on (r.fournisseur_id, l.produit_id)
                               r.fournisseur_id, l.produit_id, l.prix_achat_unitaire, r.date_reception
                        from ligne_reception l
                        join reception r on r.id = l.reception_id
                        where l.produit_id in (:produits) and l.prix_achat_unitaire > 0
                        order by r.fournisseur_id, l.produit_id, r.date_reception desc, r.id desc, l.id desc""")
                .param("produits", produitIds)
                .query(rs -> {
                    resultat.put(new FournisseurProduit(rs.getLong("fournisseur_id"), rs.getLong("produit_id")),
                            new DernierPrix(rs.getBigDecimal("prix_achat_unitaire"),
                                    rs.getObject("date_reception", LocalDate.class)));
                });
        return resultat;
    }
}
