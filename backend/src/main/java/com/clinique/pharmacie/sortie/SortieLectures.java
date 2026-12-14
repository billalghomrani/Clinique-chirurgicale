package com.clinique.pharmacie.sortie;

import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.config.ClockConfig;
import com.clinique.pharmacie.sortie.SortieDtos.LigneSortieResponse;
import com.clinique.pharmacie.sortie.SortieDtos.LotSortieResponse;
import com.clinique.pharmacie.sortie.SortieDtos.RetourServiceResponse;
import com.clinique.pharmacie.sortie.SortieDtos.SortieResponse;
import com.clinique.pharmacie.sortie.SortieDtos.SortieResumeResponse;
import com.clinique.pharmacie.sortie.SortieDtos.TotalDemandeurResponse;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Lecture des sorties. Une pharmacie satellite ne voit que les siennes ; la centrale (administrateur,
 * pharmacien, préparateur, consultation) voit celles de toutes les pharmacies.
 */
@Component
@Transactional(readOnly = true)
public class SortieLectures {

    /** Filtres de la liste des sorties et des totaux par demandeur ; tous facultatifs. */
    public record Filtre(Long emplacementId, DemandeurType demandeurType, Long personnelId, Long produitId,
            LocalDate du, LocalDate au, String q) {
    }

    public record ServiceCourt(long id, String nom) {
    }

    private final JdbcClient jdbc;

    SortieLectures(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public SortieResponse detail(long id, AppUserDetails u) {
        SortieResponse entete = jdbc.sql("""
                        select s.*, e.nom as pharmacie, sv.nom as service, u.nom_complet as cree_par_nom
                        from sortie s
                        join emplacement e on e.id = s.emplacement_id
                        join app_user u on u.id = s.cree_par
                        left join service_hospitalier sv on sv.id = s.service_id
                        where s.id = :id""" + (u.estSatellite() ? " and s.emplacement_id = :pharmacie" : ""))
                .param("id", id)
                .params(u.estSatellite() ? Map.of("pharmacie", u.emplacementId()) : Map.of())
                .query((rs, i) -> new SortieResponse(rs.getLong("id"), rs.getString("numero"), date(rs, "cree_le"),
                        rs.getLong("emplacement_id"), rs.getString("pharmacie"),
                        DemandeurType.valueOf(rs.getString("demandeur_type")), rs.getObject("personnel_id", Long.class),
                        rs.getString("demandeur_nom"), rs.getString("patient_nom"), rs.getString("numero_dossier"),
                        rs.getObject("service_id", Long.class), rs.getString("service"), rs.getString("motif"),
                        rs.getString("note"), rs.getString("cree_par_nom"), List.of(), List.of()))
                .optional().orElseThrow(SortieService::introuvable);

        Map<Long, List<LotSortieResponse>> lotsParLigne = new HashMap<>();
        jdbc.sql("""
                        select ls.id, ls.ligne_id, ls.lot_id, l.numero, l.date_peremption, ls.quantite, ls.quantite_retournee
                        from lot_sortie ls
                        join ligne_sortie li on li.id = ls.ligne_id
                        join lot l on l.id = ls.lot_id
                        where li.sortie_id = ? order by l.date_peremption, ls.id""")
                .param(id)
                .query(rs -> {
                    lotsParLigne.computeIfAbsent(rs.getLong("ligne_id"), k -> new ArrayList<>())
                            .add(new LotSortieResponse(rs.getLong("id"), rs.getLong("lot_id"), rs.getString("numero"),
                                    rs.getObject("date_peremption", LocalDate.class), rs.getInt("quantite"),
                                    rs.getInt("quantite_retournee")));
                });
        List<LigneSortieResponse> lignes = jdbc.sql("""
                        select li.id, p.id as produit_id, p.code, p.nom, p.forme_dosage, p.unite_base, li.quantite_demandee
                        from ligne_sortie li join produit p on p.id = li.produit_id
                        where li.sortie_id = ? order by li.id""")
                .param(id)
                .query((rs, i) -> {
                    List<LotSortieResponse> lots = lotsParLigne.getOrDefault(rs.getLong("id"), List.of());
                    return new LigneSortieResponse(rs.getLong("id"), rs.getLong("produit_id"), rs.getString("code"),
                            rs.getString("nom"), rs.getString("forme_dosage"), rs.getString("unite_base"),
                            rs.getInt("quantite_demandee"), lots.stream().mapToInt(LotSortieResponse::quantite).sum(),
                            lots);
                })
                .list();
        List<RetourServiceResponse> retours = jdbc.sql("""
                        select r.id, r.lot_sortie_id, p.nom, l.numero, r.quantite, r.etat, r.motif, r.rendu_par,
                               u.nom_complet, r.recu_le
                        from retour_service r
                        join lot_sortie ls on ls.id = r.lot_sortie_id
                        join ligne_sortie li on li.id = ls.ligne_id
                        join lot l on l.id = ls.lot_id
                        join produit p on p.id = l.produit_id
                        join app_user u on u.id = r.recu_par
                        where li.sortie_id = ? order by r.recu_le, r.id""")
                .param(id)
                .query((rs, i) -> new RetourServiceResponse(rs.getLong("id"), rs.getLong("lot_sortie_id"),
                        rs.getString("nom"), rs.getString("numero"), rs.getInt("quantite"),
                        EtatRetour.valueOf(rs.getString("etat")), rs.getString("motif"), rs.getString("rendu_par"),
                        rs.getString("nom_complet"), date(rs, "recu_le")))
                .list();
        SortieResponse s = entete;
        return new SortieResponse(s.id(), s.numero(), s.date(), s.emplacementId(), s.pharmacie(), s.demandeurType(),
                s.personnelId(), s.demandeurNom(), s.patientNom(), s.numeroDossier(), s.serviceId(), s.service(),
                s.motif(), s.note(), s.creePar(), lignes, retours);
    }

    public PageResponse<SortieResumeResponse> lister(Filtre f, int page, int size, AppUserDetails u) {
        Map<String, Object> params = new HashMap<>();
        String where = where(f, u, params);
        long total = jdbc.sql("select count(*) from sortie s" + where).params(params).query(Long.class).single();
        Pageable pageable = PageResponse.pageable(page, size, Sort.unsorted());
        List<SortieResumeResponse> contenu = jdbc.sql("""
                        select s.id, s.numero, s.cree_le, s.emplacement_id, e.nom as pharmacie, s.demandeur_type,
                               s.demandeur_nom, s.patient_nom, s.numero_dossier, sv.nom as service, u.nom_complet,
                               (select count(*) from ligne_sortie li where li.sortie_id = s.id) as nombre,
                               (select coalesce(sum(ls.quantite), 0) from lot_sortie ls join ligne_sortie li on li.id = ls.ligne_id
                                 where li.sortie_id = s.id) as remis,
                               (select coalesce(sum(ls.quantite_retournee), 0) from lot_sortie ls
                                 join ligne_sortie li on li.id = ls.ligne_id where li.sortie_id = s.id) as retourne,
                               (select coalesce(sum(li.quantite_demandee), 0) from ligne_sortie li where li.sortie_id = s.id) as demande
                        from sortie s
                        join emplacement e on e.id = s.emplacement_id
                        join app_user u on u.id = s.cree_par
                        left join service_hospitalier sv on sv.id = s.service_id"""
                        + where + " order by s.cree_le desc, s.id desc limit :limite offset :decalage")
                .params(params)
                .param("limite", pageable.getPageSize())
                .param("decalage", pageable.getOffset())
                .query((rs, i) -> new SortieResumeResponse(rs.getLong("id"), rs.getString("numero"),
                        date(rs, "cree_le"), rs.getLong("emplacement_id"), rs.getString("pharmacie"),
                        DemandeurType.valueOf(rs.getString("demandeur_type")), rs.getString("demandeur_nom"),
                        rs.getString("patient_nom"), rs.getString("numero_dossier"), rs.getString("service"),
                        rs.getInt("nombre"), rs.getLong("remis"), rs.getLong("retourne"),
                        rs.getLong("remis") < rs.getLong("demande"), rs.getString("nom_complet")))
                .list();
        return new PageResponse<>(contenu, total, pageable.getPageNumber(), pageable.getPageSize());
    }

    /** Quantité et valeur nettes (remis moins rendu) reçues par chaque demandeur, les plus gros d'abord. */
    public List<TotalDemandeurResponse> totaux(Filtre f, AppUserDetails u) {
        Map<String, Object> params = new HashMap<>();
        String where = where(f, u, params);
        String filtreProduit = f.produitId() == null ? "" : " and li.produit_id = :produit";
        Map<List<Object>, TotalDemandeurResponse> resultat = new LinkedHashMap<>();
        jdbc.sql("""
                        select s.demandeur_type, s.demandeur_nom, s.personnel_id, count(distinct s.id) as nombre,
                               coalesce(sum(ls.quantite - ls.quantite_retournee), 0) as quantite,
                               coalesce(sum((ls.quantite - ls.quantite_retournee) * l.prix_achat_unitaire), 0) as valeur
                        from sortie s
                        join ligne_sortie li on li.sortie_id = s.id
                        join lot_sortie ls on ls.ligne_id = li.id
                        join lot l on l.id = ls.lot_id"""
                        + where + filtreProduit + " " + """
                         group by s.demandeur_type, s.demandeur_nom, s.personnel_id
                         order by valeur desc, quantite desc, s.demandeur_nom
                         limit 200""")
                .params(params)
                .query(rs -> {
                    TotalDemandeurResponse t = new TotalDemandeurResponse(
                            DemandeurType.valueOf(rs.getString("demandeur_type")), rs.getString("demandeur_nom"),
                            rs.getObject("personnel_id", Long.class), rs.getInt("nombre"), rs.getLong("quantite"),
                            rs.getBigDecimal("valeur").setScale(2, RoundingMode.HALF_UP));
                    resultat.put(List.of(t.demandeurType(), t.demandeurNom()), t);
                });
        return new ArrayList<>(resultat.values());
    }

    public List<ServiceCourt> services() {
        return jdbc.sql("select id, nom from service_hospitalier where actif order by lower(nom)")
                .query((rs, i) -> new ServiceCourt(rs.getLong("id"), rs.getString("nom"))).list();
    }

    private static String where(Filtre f, AppUserDetails u, Map<String, Object> params) {
        StringBuilder where = new StringBuilder(" where true");
        Long pharmacie = u.estSatellite() ? u.emplacementId() : f.emplacementId();
        if (pharmacie != null) {
            where.append(" and s.emplacement_id = :pharmacie");
            params.put("pharmacie", pharmacie);
        }
        if (f.demandeurType() != null) {
            where.append(" and s.demandeur_type = :type");
            params.put("type", f.demandeurType().name());
        }
        if (f.personnelId() != null) {
            where.append(" and s.personnel_id = :personnel");
            params.put("personnel", f.personnelId());
        }
        if (f.produitId() != null) {
            where.append(" and exists (select 1 from ligne_sortie lp where lp.sortie_id = s.id and lp.produit_id = :produit)");
            params.put("produit", f.produitId());
        }
        if (f.du() != null) {
            where.append(" and s.cree_le >= :du");
            params.put("du", f.du().atStartOfDay(ClockConfig.ZONE).toOffsetDateTime());
        }
        if (f.au() != null) {
            where.append(" and s.cree_le < :au");
            params.put("au", f.au().plusDays(1).atStartOfDay(ClockConfig.ZONE).toOffsetDateTime());
        }
        if (f.q() != null && !f.q().isBlank()) {
            where.append(" and (lower(s.numero) like :motif or lower(s.demandeur_nom) like :motif"
                    + " or lower(coalesce(s.patient_nom, '')) like :motif or lower(coalesce(s.numero_dossier, '')) like :motif)");
            params.put("motif", "%" + f.q().strip().toLowerCase(Locale.ROOT) + "%");
        }
        return where.toString();
    }

    private static OffsetDateTime date(ResultSet rs, String colonne) throws SQLException {
        return rs.getObject(colonne, OffsetDateTime.class).atZoneSameInstant(ClockConfig.ZONE).toOffsetDateTime();
    }
}
