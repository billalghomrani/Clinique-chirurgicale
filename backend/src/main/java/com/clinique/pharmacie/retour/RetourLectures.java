package com.clinique.pharmacie.retour;

import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.config.ClockConfig;
import com.clinique.pharmacie.retour.RetourDtos.LigneRetourResponse;
import com.clinique.pharmacie.retour.RetourDtos.RetourResponse;
import com.clinique.pharmacie.retour.RetourDtos.RetourResumeResponse;
import com.clinique.pharmacie.sortie.EtatRetour;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Lecture des retours : une pharmacie satellite ne voit que les siens, la centrale voit tous les retours. */
@Component
@Transactional(readOnly = true)
public class RetourLectures {

    public record Filtre(Long emplacementId, StatutRetour statut, LocalDate du, LocalDate au, String q) {
    }

    private final JdbcClient jdbc;
    private final Clock clock;

    RetourLectures(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    public RetourResponse detail(long id, AppUserDetails u) {
        RetourResponse entete = jdbc.sql("""
                        select r.*, e.nom as pharmacie, c.nom_complet as cree_par_nom, t.nom_complet as traite_par_nom
                        from retour r
                        join emplacement e on e.id = r.emplacement_id
                        join app_user c on c.id = r.cree_par
                        left join app_user t on t.id = r.traite_par
                        where r.id = :id""" + (u.estSatellite() ? " and r.emplacement_id = :pharmacie" : ""))
                .param("id", id)
                .params(u.estSatellite() ? Map.of("pharmacie", u.emplacementId()) : Map.of())
                .query((rs, i) -> new RetourResponse(rs.getLong("id"), rs.getString("numero"),
                        rs.getLong("emplacement_id"), rs.getString("pharmacie"),
                        StatutRetour.valueOf(rs.getString("statut")), rs.getString("note"), date(rs, "cree_le"),
                        rs.getString("cree_par_nom"), date(rs, "traite_le"), rs.getString("traite_par_nom"), List.of()))
                .optional().orElseThrow(RetourService::introuvable);
        LocalDate aujourdhui = LocalDate.now(clock);
        List<LigneRetourResponse> lignes = jdbc.sql("""
                        select lr.*, p.id as produit_id, p.code, p.nom, p.forme_dosage, p.unite_base, l.numero as lot_numero,
                               l.date_peremption, l.bloque, lr.quantite * l.prix_achat_unitaire as valeur
                        from ligne_retour lr
                        join lot l on l.id = lr.lot_id
                        join produit p on p.id = l.produit_id
                        where lr.retour_id = ?
                        order by lower(p.nom), l.date_peremption, lr.id""")
                .param(id)
                .query((rs, i) -> {
                    LocalDate peremption = rs.getObject("date_peremption", LocalDate.class);
                    String decision = rs.getString("decision");
                    return new LigneRetourResponse(rs.getLong("id"), rs.getLong("produit_id"), rs.getString("code"),
                            rs.getString("nom"), rs.getString("forme_dosage"), rs.getString("unite_base"),
                            rs.getLong("lot_id"), rs.getString("lot_numero"), peremption,
                            peremption.isBefore(aujourdhui), rs.getBoolean("bloque"), rs.getInt("quantite"),
                            rs.getBigDecimal("valeur").setScale(2, RoundingMode.HALF_UP),
                            EtatRetour.valueOf(rs.getString("etat")), rs.getString("motif"),
                            decision == null ? null : DecisionRetour.valueOf(decision), rs.getString("decision_motif"));
                })
                .list();
        RetourResponse r = entete;
        return new RetourResponse(r.id(), r.numero(), r.emplacementId(), r.pharmacie(), r.statut(), r.note(), r.date(),
                r.creePar(), r.traiteLe(), r.traitePar(), lignes);
    }

    public PageResponse<RetourResumeResponse> lister(Filtre f, int page, int size, AppUserDetails u) {
        Map<String, Object> params = new HashMap<>();
        StringBuilder where = new StringBuilder(" where true");
        Long pharmacie = u.estSatellite() ? u.emplacementId() : f.emplacementId();
        if (pharmacie != null) {
            where.append(" and r.emplacement_id = :pharmacie");
            params.put("pharmacie", pharmacie);
        }
        if (f.statut() != null) {
            where.append(" and r.statut = :statut");
            params.put("statut", f.statut().name());
        }
        if (f.du() != null) {
            where.append(" and r.cree_le >= :du");
            params.put("du", f.du().atStartOfDay(ClockConfig.ZONE).toOffsetDateTime());
        }
        if (f.au() != null) {
            where.append(" and r.cree_le < :au");
            params.put("au", f.au().plusDays(1).atStartOfDay(ClockConfig.ZONE).toOffsetDateTime());
        }
        if (f.q() != null && !f.q().isBlank()) {
            where.append(" ").append("""
                     and (lower(r.numero) like :motif or exists (select 1 from ligne_retour lq
                          join lot lo on lo.id = lq.lot_id join produit pq on pq.id = lo.produit_id
                          where lq.retour_id = r.id and (lower(pq.nom) like :motif or lower(pq.code) like :motif
                                or lower(lo.numero) like :motif)))""");
            params.put("motif", "%" + f.q().strip().toLowerCase(Locale.ROOT) + "%");
        }
        long total = jdbc.sql("select count(*) from retour r" + where).params(params).query(Long.class).single();
        Pageable pageable = PageResponse.pageable(page, size, Sort.unsorted());
        // Les retours en attente de décision d'abord, puis les plus récents.
        List<RetourResumeResponse> contenu = jdbc.sql("""
                        select r.id, r.numero, r.emplacement_id, e.nom as pharmacie, r.statut, r.cree_le, r.traite_le,
                               u.nom_complet,
                               (select count(*) from ligne_retour lr where lr.retour_id = r.id) as nombre,
                               (select coalesce(sum(lr.quantite), 0) from ligne_retour lr where lr.retour_id = r.id) as quantite,
                               (select coalesce(sum(lr.quantite * l.prix_achat_unitaire), 0) from ligne_retour lr
                                 join lot l on l.id = lr.lot_id where lr.retour_id = r.id) as valeur
                        from retour r
                        join emplacement e on e.id = r.emplacement_id
                        join app_user u on u.id = r.cree_par"""
                        + where + " order by (r.statut = 'ENVOYE') desc, r.cree_le desc, r.id desc"
                        + " limit :limite offset :decalage")
                .params(params)
                .param("limite", pageable.getPageSize())
                .param("decalage", pageable.getOffset())
                .query((rs, i) -> new RetourResumeResponse(rs.getLong("id"), rs.getString("numero"),
                        rs.getLong("emplacement_id"), rs.getString("pharmacie"),
                        StatutRetour.valueOf(rs.getString("statut")), date(rs, "cree_le"), rs.getString("nom_complet"),
                        rs.getInt("nombre"), rs.getLong("quantite"),
                        rs.getBigDecimal("valeur").setScale(2, RoundingMode.HALF_UP), date(rs, "traite_le")))
                .list();
        return new PageResponse<>(contenu, total, pageable.getPageNumber(), pageable.getPageSize());
    }

    private static OffsetDateTime date(ResultSet rs, String colonne) throws SQLException {
        OffsetDateTime d = rs.getObject(colonne, OffsetDateTime.class);
        return d == null ? null : d.atZoneSameInstant(ClockConfig.ZONE).toOffsetDateTime();
    }
}
