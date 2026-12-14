package com.clinique.pharmacie.tableau;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

import com.clinique.pharmacie.config.ClockConfig;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Stock disponible de chaque produit dans chaque pharmacie, comparé à son seuil. Le disponible exclut les lots
 * périmés et bloqués : ils ne peuvent pas être servis (cahier des charges §11). La quantité suggérée vise le seuil
 * maximal, ou à défaut deux fois le seuil minimal ou la consommation des {@code couverture} prochains jours, selon
 * le plus grand ; la décision reste à l'utilisateur.
 */
@Component
public class NiveauxStock {

    /** Seuil effectif : celui de la pharmacie, sinon celui du produit pour la centrale. */
    static final String SEUILS = """
            seuils as (
                select p.id as produit_id, e.id as emplacement_id,
                       coalesce(se.seuil_min, case when e.type = 'CENTRAL' then p.seuil_min else 0 end) as seuil_min,
                       se.seuil_max
                from produit p
                cross join emplacement e
                left join seuil_emplacement se on se.produit_id = p.id and se.emplacement_id = e.id
                where p.actif and e.actif and e.type in ('CENTRAL', 'SATELLITE')
            ),
            dispo as (
                select l.produit_id, st.emplacement_id,
                       sum(st.quantite) filter (where not l.bloque and l.date_peremption >= :jour) as disponible
                from stock st
                join lot l on l.id = st.lot_id
                where st.quantite > 0
                group by l.produit_id, st.emplacement_id
            ),
            conso as (
                select l.produit_id, m.source_id as emplacement_id, sum(m.quantite) as quantite
                from mouvement m
                join lot l on l.id = m.lot_id
                where m.type in ('SORTIE', 'ENVOI') and m.date_mouvement >= :depuis
                group by l.produit_id, m.source_id
            )
            """;

    public record Niveau(long produitId, String produitCode, String produitNom, String uniteBase, long emplacementId,
            String emplacement, String emplacementType, long disponible, int seuilMin, Integer seuilMax,
            long consommation30j, long quantiteSuggeree) {

        public boolean rupture() {
            return disponible == 0;
        }
    }

    private final JdbcClient jdbc;
    private final Clock clock;

    NiveauxStock(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** Produits au seuil ou en dessous (seuil &gt; 0), ruptures d'abord. */
    public List<Niveau> sousSeuil(Long emplacementId, int couvertureJours) {
        LocalDate jour = LocalDate.now(clock);
        String filtre = emplacementId == null ? "" : " and s.emplacement_id = :emplacement";
        var requete = jdbc.sql("with " + SEUILS + """
                        select p.id, p.code, p.nom, p.unite_base, e.id as emplacement_id, e.nom as emplacement, e.type,
                               coalesce(d.disponible, 0) as disponible, s.seuil_min, s.seuil_max,
                               coalesce(c.quantite, 0) as conso
                        from seuils s
                        join produit p on p.id = s.produit_id
                        join emplacement e on e.id = s.emplacement_id
                        left join dispo d on d.produit_id = s.produit_id and d.emplacement_id = s.emplacement_id
                        left join conso c on c.produit_id = s.produit_id and c.emplacement_id = s.emplacement_id
                        where s.seuil_min > 0 and coalesce(d.disponible, 0) <= s.seuil_min""" + filtre
                        + " order by coalesce(d.disponible, 0) > 0, e.type <> 'CENTRAL', lower(e.nom), lower(p.nom)")
                .param("jour", jour)
                .param("depuis", jour.minusDays(30).atStartOfDay(ClockConfig.ZONE).toOffsetDateTime());
        if (emplacementId != null) {
            requete = requete.param("emplacement", emplacementId);
        }
        return requete.query((rs, i) -> {
            long disponible = rs.getLong("disponible");
            int min = rs.getInt("seuil_min");
            Integer max = (Integer) rs.getObject("seuil_max");
            long conso = rs.getLong("conso");
            return new Niveau(rs.getLong("id"), rs.getString("code"), rs.getString("nom"), rs.getString("unite_base"),
                    rs.getLong("emplacement_id"), rs.getString("emplacement"), rs.getString("type"), disponible, min,
                    max, conso, suggestion(disponible, min, max, conso, couvertureJours));
        }).list();
    }

    public static long suggestion(long disponible, int min, Integer max, long conso30j, int couvertureJours) {
        long cible = max != null ? max : Math.max(2L * min, (long) Math.ceil(conso30j * couvertureJours / 30.0));
        return Math.max(cible - disponible, 0);
    }

    public static OffsetDateTime debutJour(LocalDate jour) {
        return jour.atStartOfDay(ClockConfig.ZONE).toOffsetDateTime();
    }
}
