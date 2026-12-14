package com.clinique.pharmacie.demande;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.clinique.pharmacie.config.ClockConfig;
import com.clinique.pharmacie.demande.DemandeDtos.CompteursResponse;
import com.clinique.pharmacie.demande.DemandeDtos.EcartResponse;
import com.clinique.pharmacie.demande.DemandeDtos.EnvoiEnTransitResponse;
import com.clinique.pharmacie.demande.DemandeDtos.LotCentralResponse;
import com.clinique.pharmacie.demande.DemandeDtos.ProduitDemandableResponse;
import com.clinique.pharmacie.tableau.AlerteLectures;
import com.clinique.pharmacie.tableau.NiveauxStock;
import com.clinique.pharmacie.tableau.ParametresAlerte;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Lectures annexes des demandes : recherche de produits à demander et pastilles du menu. */
@Component
@Transactional(readOnly = true)
class DemandeLectures {

    private final JdbcClient jdbc;
    private final Clock clock;
    private final AlerteLectures alertes;
    private final NiveauxStock niveaux;
    private final ParametresAlerte parametres;

    DemandeLectures(JdbcClient jdbc, Clock clock, AlerteLectures alertes, NiveauxStock niveaux,
            ParametresAlerte parametres) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.alertes = alertes;
        this.niveaux = niveaux;
        this.parametres = parametres;
    }

    /**
     * Lots non périmés en stock à la pharmacie centrale pour les produits de la demande, par produit puis
     * péremption la plus proche d'abord (FEFO) : la préparation propose le premier de chaque produit.
     */
    List<LotCentralResponse> lotsCentraux(long demandeId) {
        return jdbc.sql("""
                        select l.produit_id, l.id, l.numero, l.date_peremption, st.quantite
                        from stock st
                        join lot l on l.id = st.lot_id
                        join emplacement e on e.id = st.emplacement_id
                        where e.type = 'CENTRAL' and st.quantite > 0 and l.date_peremption >= :aujourdhui and not l.bloque
                          and l.produit_id in (select produit_id from ligne_demande where demande_id = :demande)
                        order by l.produit_id, l.date_peremption, l.id""")
                .param("aujourdhui", LocalDate.now(clock))
                .param("demande", demandeId)
                .query((rs, i) -> new LotCentralResponse(rs.getLong("produit_id"), rs.getLong("id"),
                        rs.getString("numero"), rs.getObject("date_peremption", LocalDate.class),
                        rs.getInt("quantite")))
                .list();
    }

    /** Produits actifs dont le nom ou le code contient {@code q}, avec la quantité disponible à la centrale. */
    List<ProduitDemandableResponse> produits(String q, AppUserDetails u) {
        if (q == null || q.isBlank()) {
            return List.of();
        }
        return lire(" and (lower(p.nom) like :motif or lower(p.code) like :motif)", " order by lower(p.nom), p.id limit 20",
                Map.of("motif", "%" + q.strip().toLowerCase(Locale.ROOT) + "%"), u);
    }

    /** Produits de la pharmacie satellite au seuil minimal ou en dessous, avec la quantité suggérée. */
    List<ProduitDemandableResponse> suggestions(AppUserDetails u) {
        List<Long> ids = niveaux.sousSeuil(u.emplacementId(), parametres.lire().couvertureJours()).stream()
                .map(NiveauxStock.Niveau::produitId).toList();
        if (ids.isEmpty()) {
            return List.of();
        }
        return lire(" and p.id in (:ids)", " order by lower(p.nom), p.id", Map.of("ids", ids), u);
    }

    private List<ProduitDemandableResponse> lire(String filtre, String ordre, Map<String, Object> params,
            AppUserDetails u) {
        LocalDate jour = LocalDate.now(clock);
        boolean satellite = u.estSatellite();
        String pharmacie = !satellite ? "" : """
                , coalesce((select sum(st.quantite) from stock st join lot l on l.id = st.lot_id
                            where l.produit_id = p.id and st.emplacement_id = :emplacement and not l.bloque
                              and l.date_peremption >= :jour), 0) as qp,
                  coalesce((select sum(m.quantite) from mouvement m join lot l on l.id = m.lot_id
                            where l.produit_id = p.id and m.type = 'SORTIE' and m.source_id = :emplacement
                              and m.date_mouvement >= :depuis), 0) as conso,
                  se.seuil_min, se.seuil_max""";
        String jointure = !satellite ? ""
                : " left join seuil_emplacement se on se.produit_id = p.id and se.emplacement_id = :emplacement";
        var requete = jdbc.sql("""
                        select p.id, p.code, p.nom, p.forme_dosage, p.unite_base, p.unites_par_boite,
                               coalesce((select sum(st.quantite)
                                         from stock st
                                         join lot l on l.id = st.lot_id
                                         join emplacement e on e.id = st.emplacement_id
                                         where l.produit_id = p.id and e.type = 'CENTRAL'), 0) as qc""" + pharmacie
                        + " from produit p" + jointure + " where p.actif" + filtre + ordre)
                .params(params);
        if (satellite) {
            requete = requete.param("emplacement", u.emplacementId()).param("jour", jour)
                    .param("depuis", NiveauxStock.debutJour(jour.minusDays(30)));
        }
        int couverture = satellite ? parametres.lire().couvertureJours() : 0;
        return requete.query((rs, i) -> {
            Long qp = null;
            Integer min = null;
            Integer max = null;
            Long suggeree = null;
            if (satellite) {
                qp = rs.getLong("qp");
                min = (Integer) rs.getObject("seuil_min");
                max = (Integer) rs.getObject("seuil_max");
                suggeree = min == null || min == 0 && max == null ? null
                        : NiveauxStock.suggestion(qp, min, max, rs.getLong("conso"), couverture);
            }
            return new ProduitDemandableResponse(rs.getLong("id"), rs.getString("code"), rs.getString("nom"),
                    rs.getString("forme_dosage"), rs.getString("unite_base"), rs.getInt("unites_par_boite"),
                    rs.getLong("qc"), qp, min, max, suggeree);
        }).list();
    }

    /** Écarts de réception pas encore traités, les plus anciens d'abord. */
    List<EcartResponse> ecarts() {
        return jdbc.sql("""
                        select le.id, d.id as demande_id, d.numero, e.nom as pharmacie, p.nom as produit, p.unite_base,
                               p.unites_par_boite, l.numero as lot, l.date_peremption, le.quantite_envoyee,
                               le.quantite_recue, le.motif, le.motif_texte, d.recue_le
                        from ligne_envoi le
                        join demande d on d.id = le.demande_id
                        join emplacement e on e.id = d.emplacement_id
                        join lot l on l.id = le.lot_id
                        join produit p on p.id = l.produit_id
                        where le.quantite_recue is not null and le.quantite_recue < le.quantite_envoyee
                          and le.traitement is null
                        order by d.recue_le, le.id""")
                .query((rs, i) -> {
                    int envoye = rs.getInt("quantite_envoyee");
                    int recu = rs.getInt("quantite_recue");
                    String motif = rs.getString("motif");
                    return new EcartResponse(rs.getLong("id"), rs.getLong("demande_id"), rs.getString("numero"),
                            rs.getString("pharmacie"), rs.getString("produit"), rs.getString("unite_base"),
                            rs.getInt("unites_par_boite"), rs.getString("lot"),
                            rs.getObject("date_peremption", LocalDate.class), envoye, recu, envoye - recu,
                            motif == null ? null : MotifReception.valueOf(motif), rs.getString("motif_texte"),
                            DemandeService.heure(rs.getObject("recue_le", OffsetDateTime.class)));
                })
                .list();
    }

    /** Demandes expédiées pas encore réceptionnées, la plus ancienne d'abord, avec le nombre de jours écoulés. */
    List<EnvoiEnTransitResponse> envoisEnTransit() {
        LocalDate aujourdhui = LocalDate.now(clock);
        return jdbc.sql("""
                        select d.id, d.numero, e.nom as pharmacie, d.expediee_le,
                               (select count(distinct le.ligne_demande_id) from ligne_envoi le
                                where le.demande_id = d.id) as nombre
                        from demande d join emplacement e on e.id = d.emplacement_id
                        where d.statut = 'EXPEDIEE'
                        order by d.expediee_le, d.id""")
                .query((rs, i) -> {
                    OffsetDateTime expediee = DemandeService.heure(rs.getObject("expediee_le", OffsetDateTime.class));
                    long jours = ChronoUnit.DAYS.between(expediee.atZoneSameInstant(ClockConfig.ZONE).toLocalDate(),
                            aujourdhui);
                    return new EnvoiEnTransitResponse(rs.getLong("id"), rs.getString("numero"),
                            rs.getString("pharmacie"), expediee, jours, rs.getInt("nombre"));
                })
                .list();
    }

    /**
     * Centrale : demandes à traiter (envoyées ou validées), écarts de réception non traités,
     * retours à décider et inventaires à valider. Pour tous : les alertes critiques (ruptures, lots périmés).
     * Pharmacie satellite : ses envois expédiés, à réceptionner, et ses inventaires renvoyés au comptage.
     */
    CompteursResponse compteurs(AppUserDetails u) {
        if (u.estSatellite()) {
            long aReceptionner = jdbc.sql("select count(*) from demande where emplacement_id = ? and statut = 'EXPEDIEE'")
                    .param(u.emplacementId()).query(Long.class).single();
            long renvoyes = jdbc.sql("""
                            select count(*) from inventaire
                            where emplacement_id = ? and statut = 'EN_COURS' and motif_renvoi is not null""")
                    .param(u.emplacementId()).query(Long.class).single();
            return new CompteursResponse(0, aReceptionner, 0, 0, renvoyes, alertes.critiques(u));
        }
        long aTraiter = jdbc.sql("select count(*) from demande where statut in ('ENVOYEE', 'VALIDEE')")
                .query(Long.class).single();
        long ecarts = jdbc.sql("""
                        select count(*) from ligne_envoi
                        where quantite_recue is not null and quantite_recue < quantite_envoyee and traitement is null""")
                .query(Long.class).single();
        long retours = jdbc.sql("select count(*) from retour where statut = 'ENVOYE'").query(Long.class).single();
        long inventaires = jdbc.sql("select count(*) from inventaire where statut = 'SOUMIS'").query(Long.class)
                .single();
        return new CompteursResponse(aTraiter, 0, ecarts, retours, inventaires, alertes.critiques(u));
    }
}
