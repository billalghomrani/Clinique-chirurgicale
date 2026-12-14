package com.clinique.pharmacie.quarantaine;

import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.config.ClockConfig;
import com.clinique.pharmacie.quarantaine.QuarantaineDtos.LotBloqueResponse;
import com.clinique.pharmacie.quarantaine.QuarantaineDtos.LotQuarantaineResponse;
import com.clinique.pharmacie.quarantaine.QuarantaineDtos.OperationResponse;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@Transactional(readOnly = true)
public class QuarantaineLectures {

    private final JdbcClient jdbc;
    private final Clock clock;

    QuarantaineLectures(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** Ce qui est en quarantaine, lot par lot, avec la date et le motif du dernier isolement. */
    public List<LotQuarantaineResponse> lots() {
        LocalDate aujourdhui = LocalDate.now(clock);
        return jdbc.sql("""
                        select l.id, p.id as produit_id, p.code, p.nom, p.forme_dosage, p.unite_base, l.numero,
                               l.date_peremption, l.bloque, st.quantite, st.quantite * l.prix_achat_unitaire as valeur,
                               o.date_operation, o.motif
                        from stock st
                        join emplacement e on e.id = st.emplacement_id and e.type = 'QUARANTAINE'
                        join lot l on l.id = st.lot_id
                        join produit p on p.id = l.produit_id
                        left join lateral (select oq.date_operation, oq.motif from operation_quarantaine oq
                                           where oq.lot_id = l.id and oq.type = 'ISOLEMENT'
                                           order by oq.date_operation desc, oq.id desc limit 1) o on true
                        where st.quantite > 0
                        order by l.date_peremption, lower(p.nom), l.id""")
                .query((rs, i) -> {
                    LocalDate peremption = rs.getObject("date_peremption", LocalDate.class);
                    return new LotQuarantaineResponse(rs.getLong("id"), rs.getLong("produit_id"), rs.getString("code"),
                            rs.getString("nom"), rs.getString("forme_dosage"), rs.getString("unite_base"),
                            rs.getString("numero"), peremption, peremption.isBefore(aujourdhui),
                            rs.getBoolean("bloque"), rs.getInt("quantite"),
                            rs.getBigDecimal("valeur").setScale(2, RoundingMode.HALF_UP), date(rs, "date_operation"),
                            rs.getString("motif"));
                })
                .list();
    }

    public PageResponse<OperationResponse> operations(Long lotId, TypeOperation type, int page, int size) {
        Map<String, Object> params = new HashMap<>();
        StringBuilder where = new StringBuilder(" where true");
        if (lotId != null) {
            where.append(" and o.lot_id = :lot");
            params.put("lot", lotId);
        }
        if (type != null) {
            where.append(" and o.type = :type");
            params.put("type", type.name());
        }
        long total = jdbc.sql("select count(*) from operation_quarantaine o" + where).params(params)
                .query(Long.class).single();
        Pageable pageable = PageResponse.pageable(page, size, Sort.unsorted());
        List<OperationResponse> contenu = jdbc.sql("""
                        select o.*, p.nom, l.numero, r.numero as retour_numero, u.nom_complet
                        from operation_quarantaine o
                        join lot l on l.id = o.lot_id
                        join produit p on p.id = l.produit_id
                        join app_user u on u.id = o.utilisateur_id
                        left join retour r on r.id = o.retour_id"""
                        + where + " order by o.date_operation desc, o.id desc limit :limite offset :decalage")
                .params(params)
                .param("limite", pageable.getPageSize())
                .param("decalage", pageable.getOffset())
                .query((rs, i) -> new OperationResponse(rs.getLong("id"), TypeOperation.valueOf(rs.getString("type")),
                        date(rs, "date_operation"), rs.getLong("lot_id"), rs.getString("nom"), rs.getString("numero"),
                        rs.getInt("quantite"), rs.getString("motif"), rs.getObject("retour_id", Long.class),
                        rs.getString("retour_numero"), rs.getString("nom_complet")))
                .list();
        return new PageResponse<>(contenu, total, pageable.getPageNumber(), pageable.getPageSize());
    }

    /** Les lots bloqués et où se trouve encore leur stock. */
    public List<LotBloqueResponse> lotsBloques() {
        LocalDate aujourdhui = LocalDate.now(clock);
        return jdbc.sql("""
                        select l.id, p.id as produit_id, p.code, p.nom, p.forme_dosage, p.unite_base, l.numero,
                               l.date_peremption, l.motif_blocage, u.nom_complet, l.bloque_le,
                               coalesce(sum(st.quantite) filter (where e.type = 'CENTRAL'), 0) as central,
                               coalesce(sum(st.quantite) filter (where e.type = 'SATELLITE'), 0) as satellites,
                               coalesce(sum(st.quantite) filter (where e.type = 'TRANSIT'), 0) as transit,
                               coalesce(sum(st.quantite) filter (where e.type = 'QUARANTAINE'), 0) as quarantaine
                        from lot l
                        join produit p on p.id = l.produit_id
                        left join app_user u on u.id = l.bloque_par
                        left join stock st on st.lot_id = l.id
                        left join emplacement e on e.id = st.emplacement_id
                        where l.bloque
                        group by l.id, p.id, u.nom_complet
                        order by l.bloque_le desc nulls last, l.id""")
                .query((rs, i) -> {
                    LocalDate peremption = rs.getObject("date_peremption", LocalDate.class);
                    return new LotBloqueResponse(rs.getLong("id"), rs.getLong("produit_id"), rs.getString("code"),
                            rs.getString("nom"), rs.getString("forme_dosage"), rs.getString("unite_base"),
                            rs.getString("numero"), peremption, peremption.isBefore(aujourdhui),
                            rs.getString("motif_blocage"), rs.getString("nom_complet"), date(rs, "bloque_le"),
                            rs.getInt("central"), rs.getInt("satellites"), rs.getInt("transit"),
                            rs.getInt("quarantaine"));
                })
                .list();
    }

    private static OffsetDateTime date(ResultSet rs, String colonne) throws SQLException {
        OffsetDateTime d = rs.getObject(colonne, OffsetDateTime.class);
        return d == null ? null : d.atZoneSameInstant(ClockConfig.ZONE).toOffsetDateTime();
    }
}
