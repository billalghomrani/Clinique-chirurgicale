package com.clinique.pharmacie.stock;

import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.clinique.pharmacie.code.BarcodeDecoder;
import com.clinique.pharmacie.code.BarcodeType;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.config.ClockConfig;
import com.clinique.pharmacie.stock.StockDtos.LotEmplacementResponse;
import com.clinique.pharmacie.stock.StockDtos.MouvementResponse;
import com.clinique.pharmacie.stock.StockDtos.StockLotResponse;
import com.clinique.pharmacie.stock.StockDtos.StockProduitResponse;
import com.clinique.pharmacie.structure.EmplacementType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Consultations du stock et du journal des mouvements (SQL direct, lecture seule). */
@Component
@Transactional(readOnly = true)
class StockLectures {

    private static final String SITUATION = """
            with s as (
                select l.produit_id,
                       sum(st.quantite) filter (where e.type = 'CENTRAL') as qc,
                       sum(st.quantite) filter (where e.type = 'TRANSIT') as qtr,
                       sum(st.quantite) as qt,
                       sum(st.quantite * l.prix_achat_unitaire) filter (where e.type = 'CENTRAL') as vc,
                       min(l.date_peremption) as pp
                from stock st
                join lot l on l.id = st.lot_id
                join emplacement e on e.id = st.emplacement_id
                where st.quantite > 0
                group by l.produit_id)
            """;

    private final JdbcClient jdbc;

    StockLectures(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    PageResponse<StockProduitResponse> situation(String q, Long categorieId, Boolean sousSeuil, int page, int size) {
        Map<String, Object> params = new HashMap<>();
        StringBuilder where = new StringBuilder(" where p.actif");
        if (q != null && !q.isBlank()) {
            where.append(" and (lower(p.nom) like :motif or lower(p.code) like :motif");
            params.put("motif", "%" + q.strip().toLowerCase(Locale.ROOT) + "%");
            var code = BarcodeDecoder.decode(q);
            if (code.type() == BarcodeType.INTERNE) {
                where.append(" or p.id = (select produit_id from lot where id = :lotId)");
                params.put("lotId", code.lotIdInterne());
            } else if (code.cleProduit() != null) {
                where.append(" or exists (select 1 from code_fabricant c where c.produit_id = p.id and c.code = :cle)");
                params.put("cle", code.cleProduit());
            }
            where.append(')');
        }
        if (categorieId != null) {
            where.append(" and p.categorie_id = :categorieId");
            params.put("categorieId", categorieId);
        }
        if (Boolean.TRUE.equals(sousSeuil)) {
            where.append(" and coalesce(s.qc, 0) < p.seuil_min");
        }
        String from = " from produit p left join s on s.produit_id = p.id" + where;

        long total = jdbc.sql(SITUATION + "select count(*)" + from).params(params).query(Long.class).single();
        Pageable pageable = PageResponse.pageable(page, size, Sort.unsorted());
        List<StockProduitResponse> contenu = jdbc.sql(SITUATION + """
                        select p.id, p.code, p.nom, p.unite_base, p.seuil_min,
                               coalesce(s.qc, 0) as qc, coalesce(s.qtr, 0) as qtr, coalesce(s.qt, 0) as qt, coalesce(s.vc, 0) as vc, s.pp
                        """ + from + " order by lower(p.nom), p.id limit :limite offset :decalage")
                .params(params)
                .param("limite", pageable.getPageSize())
                .param("decalage", pageable.getOffset())
                .query((rs, i) -> {
                    long qc = rs.getLong("qc");
                    int seuil = rs.getInt("seuil_min");
                    return new StockProduitResponse(rs.getLong("id"), rs.getString("code"), rs.getString("nom"),
                            rs.getString("unite_base"), qc, rs.getLong("qtr"), rs.getLong("qt"),
                            rs.getBigDecimal("vc").setScale(2, RoundingMode.HALF_UP),
                            rs.getObject("pp", LocalDate.class), seuil, qc < seuil);
                })
                .list();
        return new PageResponse<>(contenu, total, pageable.getPageNumber(), pageable.getPageSize());
    }

    /** Lots en stock d'un produit, par emplacement, dans l'ordre de sortie (péremption la plus proche d'abord). */
    List<StockLotResponse> detailProduit(long produitId) {
        return jdbc.sql("""
                        select l.id, l.numero, l.date_peremption, l.prix_achat_unitaire, l.bloque, l.motif_blocage,
                               e.id as emplacement_id, e.nom as emplacement_nom, e.type, st.quantite
                        from stock st
                        join lot l on l.id = st.lot_id
                        join emplacement e on e.id = st.emplacement_id
                        where l.produit_id = :produit and st.quantite > 0
                        order by l.date_peremption, e.type <> 'CENTRAL', lower(e.nom), l.id""")
                .param("produit", produitId)
                .query((rs, i) -> new StockLotResponse(rs.getLong("id"), rs.getString("numero"),
                        rs.getObject("date_peremption", LocalDate.class), rs.getLong("emplacement_id"),
                        rs.getString("emplacement_nom"), EmplacementType.valueOf(rs.getString("type")),
                        rs.getInt("quantite"), rs.getBigDecimal("prix_achat_unitaire"), rs.getBoolean("bloque"),
                        rs.getString("motif_blocage")))
                .list();
    }

    /** Lots présents dans un emplacement (« Ma pharmacie »), par produit puis péremption. */
    List<LotEmplacementResponse> stockEmplacement(long emplacementId) {
        return jdbc.sql("""
                        select p.id as produit_id, p.code, p.nom, p.unite_base, p.unites_par_boite, p.forme_dosage,
                               l.id as lot_id, l.numero, l.date_peremption, l.bloque, st.quantite
                        from stock st
                        join lot l on l.id = st.lot_id
                        join produit p on p.id = l.produit_id
                        where st.emplacement_id = :emplacement and st.quantite > 0
                        order by lower(p.nom), l.date_peremption, l.id""")
                .param("emplacement", emplacementId)
                .query((rs, i) -> new LotEmplacementResponse(rs.getLong("produit_id"), rs.getString("code"),
                        rs.getString("nom"), rs.getString("unite_base"), rs.getInt("unites_par_boite"),
                        rs.getLong("lot_id"), rs.getString("numero"), rs.getObject("date_peremption", LocalDate.class),
                        rs.getInt("quantite"), rs.getString("forme_dosage"), rs.getBoolean("bloque")))
                .list();
    }

    /** Journal des mouvements ; {@code emplacementId} non nul : seulement ceux qui entrent ou sortent de ce lieu. */
    PageResponse<MouvementResponse> mouvements(Long produitId, Long lotId, Long emplacementId, int page, int size) {
        Map<String, Object> params = new HashMap<>();
        StringBuilder where = new StringBuilder(" where true");
        if (produitId != null) {
            where.append(" and l.produit_id = :produit");
            params.put("produit", produitId);
        }
        if (lotId != null) {
            where.append(" and m.lot_id = :lot");
            params.put("lot", lotId);
        }
        if (emplacementId != null) {
            where.append(" and (m.source_id = :emplacement or m.destination_id = :emplacement)");
            params.put("emplacement", emplacementId);
        }
        String from = " from mouvement m join lot l on l.id = m.lot_id" + where;
        long total = jdbc.sql("select count(*)" + from).params(params).query(Long.class).single();
        Pageable pageable = PageResponse.pageable(page, size, Sort.unsorted());
        List<MouvementResponse> contenu = jdbc.sql("""
                        select m.id, m.date_mouvement, m.type, p.id as produit_id, p.code, p.nom, l.id as lot_id,
                               l.numero, m.quantite, es.nom as source_nom, ed.nom as destination_nom,
                               u.nom_complet, m.document_type, m.document_id
                        from mouvement m
                        join lot l on l.id = m.lot_id
                        join produit p on p.id = l.produit_id
                        join app_user u on u.id = m.utilisateur_id
                        left join emplacement es on es.id = m.source_id
                        left join emplacement ed on ed.id = m.destination_id
                        """ + where + " order by m.date_mouvement desc, m.id desc limit :limite offset :decalage")
                .params(params)
                .param("limite", pageable.getPageSize())
                .param("decalage", pageable.getOffset())
                .query((rs, i) -> mouvement(rs))
                .list();
        return new PageResponse<>(contenu, total, pageable.getPageNumber(), pageable.getPageSize());
    }

    private static MouvementResponse mouvement(ResultSet rs) throws SQLException {
        OffsetDateTime date = rs.getObject("date_mouvement", OffsetDateTime.class)
                .atZoneSameInstant(ClockConfig.ZONE).toOffsetDateTime();
        return new MouvementResponse(rs.getLong("id"), date, MouvementType.valueOf(rs.getString("type")),
                rs.getLong("produit_id"), rs.getString("code"), rs.getString("nom"), rs.getLong("lot_id"),
                rs.getString("numero"), rs.getInt("quantite"), rs.getString("source_nom"),
                rs.getString("destination_nom"), rs.getString("nom_complet"), rs.getString("document_type"),
                rs.getObject("document_id", Long.class));
    }
}
