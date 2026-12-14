package com.clinique.pharmacie.audit;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.config.ClockConfig;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Consultation du journal d'audit : administrateur et pharmacien. */
@RestController
@PreAuthorize("hasAnyRole('ADMIN', 'PHARMACIEN')")
class AuditController {

    record LigneAuditResponse(long id, OffsetDateTime date, String utilisateur, String action, String entite,
            Long entiteId, String reference, String details) {
    }

    /** Ce qui figure déjà dans le journal, pour proposer des filtres qui donnent un résultat. */
    record ValeursAuditResponse(List<String> actions, List<String> entites, List<AuteurAudit> utilisateurs) {
    }

    record AuteurAudit(long id, String nom) {
    }

    private final JdbcClient jdbc;

    AuditController(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/api/audit")
    @Transactional(readOnly = true)
    PageResponse<LigneAuditResponse> lister(@RequestParam(required = false) String entite,
            @RequestParam(required = false) String action, @RequestParam(required = false) Long utilisateurId,
            @RequestParam(required = false) String q, @RequestParam(required = false) LocalDate du,
            @RequestParam(required = false) LocalDate au, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        StringBuilder where = new StringBuilder(" where true");
        Map<String, Object> params = new HashMap<>();
        if (entite != null && !entite.isBlank()) {
            where.append(" and j.entite = :entite");
            params.put("entite", entite);
        }
        if (action != null && !action.isBlank()) {
            where.append(" and j.action = :action");
            params.put("action", action);
        }
        if (utilisateurId != null) {
            where.append(" and j.utilisateur_id = :utilisateur");
            params.put("utilisateur", utilisateurId);
        }
        if (q != null && !q.isBlank()) {
            where.append(" and (lower(coalesce(j.reference, '')) like :motif or lower(coalesce(j.details, '')) like :motif)");
            params.put("motif", "%" + q.strip().toLowerCase(Locale.ROOT) + "%");
        }
        if (du != null) {
            where.append(" and j.date_action >= :du");
            params.put("du", du.atStartOfDay(ClockConfig.ZONE).toOffsetDateTime());
        }
        if (au != null) {
            where.append(" and j.date_action < :au");
            params.put("au", au.plusDays(1).atStartOfDay(ClockConfig.ZONE).toOffsetDateTime());
        }
        long total = jdbc.sql("select count(*) from journal_audit j" + where).params(params).query(Long.class).single();
        Pageable pageable = PageResponse.pageable(page, size, Sort.unsorted());
        List<LigneAuditResponse> contenu = jdbc.sql("""
                        select j.id, j.date_action, u.nom_complet, j.action, j.entite, j.entite_id, j.reference, j.details
                        from journal_audit j join app_user u on u.id = j.utilisateur_id"""
                        + where + " order by j.date_action desc, j.id desc limit :limite offset :decalage")
                .params(params)
                .param("limite", pageable.getPageSize())
                .param("decalage", pageable.getOffset())
                .query((rs, i) -> new LigneAuditResponse(rs.getLong("id"),
                        rs.getObject("date_action", OffsetDateTime.class).atZoneSameInstant(ClockConfig.ZONE)
                                .toOffsetDateTime(),
                        rs.getString("nom_complet"), rs.getString("action"), rs.getString("entite"),
                        rs.getObject("entite_id", Long.class), rs.getString("reference"), rs.getString("details")))
                .list();
        return new PageResponse<>(contenu, total, pageable.getPageNumber(), pageable.getPageSize());
    }

    @GetMapping("/api/audit/valeurs")
    @Transactional(readOnly = true)
    ValeursAuditResponse valeurs() {
        List<String> actions = jdbc.sql("select distinct action from journal_audit order by action")
                .query(String.class).list();
        List<String> entites = jdbc.sql("select distinct entite from journal_audit order by entite")
                .query(String.class).list();
        List<AuteurAudit> utilisateurs = jdbc.sql("""
                        select u.id, u.nom_complet from app_user u
                        where exists (select 1 from journal_audit j where j.utilisateur_id = u.id)
                        order by u.nom_complet""")
                .query((rs, i) -> new AuteurAudit(rs.getLong("id"), rs.getString("nom_complet"))).list();
        return new ValeursAuditResponse(actions, entites, utilisateurs);
    }
}
