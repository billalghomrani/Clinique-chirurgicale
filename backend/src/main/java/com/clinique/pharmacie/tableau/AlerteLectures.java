package com.clinique.pharmacie.tableau;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import com.clinique.pharmacie.config.ClockConfig;
import com.clinique.pharmacie.tableau.AlerteDtos.AlerteResponse;
import com.clinique.pharmacie.tableau.AlerteDtos.AlertesResponse;
import com.clinique.pharmacie.tableau.AlerteDtos.Gravite;
import com.clinique.pharmacie.tableau.AlerteDtos.TypeAlerte;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Alertes calculées à la lecture, toujours à jour (cahier des charges §11) : rien n'est stocké, une alerte disparaît
 * dès que sa cause est réglée. Une pharmacie satellite ne voit que les siennes ; les nouvelles demandes ne
 * concernent que la centrale.
 */
@Service
public class AlerteLectures {

    private final JdbcClient jdbc;
    private final NiveauxStock niveaux;
    private final ParametresAlerte parametres;
    private final Clock clock;

    AlerteLectures(JdbcClient jdbc, NiveauxStock niveaux, ParametresAlerte parametres, Clock clock) {
        this.jdbc = jdbc;
        this.niveaux = niveaux;
        this.parametres = parametres;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public AlertesResponse lister(Long emplacementFiltre, TypeAlerte type, AppUserDetails u) {
        Long emplacement = Perimetre.emplacement(emplacementFiltre, u);
        List<AlerteResponse> toutes = calculer(emplacement, u.estSatellite());
        Map<TypeAlerte, Long> compteurs = new EnumMap<>(TypeAlerte.class);
        for (TypeAlerte t : TypeAlerte.values()) {
            compteurs.put(t, 0L);
        }
        toutes.forEach(a -> compteurs.merge(a.type(), 1L, Long::sum));
        long critiques = toutes.stream().filter(a -> a.gravite() == Gravite.CRITIQUE).count();
        List<AlerteResponse> filtrees = type == null ? toutes : toutes.stream().filter(a -> a.type() == type).toList();
        return new AlertesResponse(compteurs, toutes.size(), critiques, filtrees);
    }

    /** Nombre d'alertes critiques (ruptures et lots périmés) : le badge du menu. */
    @Transactional(readOnly = true)
    public long critiques(AppUserDetails u) {
        return calculer(Perimetre.emplacement(null, u), u.estSatellite()).stream()
                .filter(a -> a.gravite() == Gravite.CRITIQUE).count();
    }

    List<AlerteResponse> calculer(Long emplacement, boolean satellite) {
        ParametresAlerte.Valeurs p = parametres.lire();
        LocalDate jour = LocalDate.now(clock);
        List<AlerteResponse> alertes = new ArrayList<>();
        for (NiveauxStock.Niveau n : niveaux.sousSeuil(emplacement, p.couvertureJours())) {
            alertes.add(new AlerteResponse(n.rupture() ? TypeAlerte.RUPTURE : TypeAlerte.STOCK_FAIBLE,
                    n.rupture() ? Gravite.CRITIQUE : Gravite.ATTENTION, n.emplacementId(), n.emplacement(),
                    n.produitId(), n.produitCode(), n.produitNom(), n.uniteBase(), null, null, null, n.disponible(),
                    n.seuilMin(), n.quantiteSuggeree(), null, null, null, null, null));
        }
        lots(alertes, emplacement, jour, p.peremptionJours());
        if (!satellite) {
            demandesEnvoyees(alertes, emplacement);
        }
        transferts(alertes, emplacement, jour, p.transfertJours());
        ecartsInventaire(alertes, emplacement, jour, p.ecartInventaireJours());
        if (!satellite && emplacement == null) {
            quarantaine(alertes);
        }
        alertes.sort(Comparator.comparing(AlerteResponse::gravite).thenComparing(AlerteResponse::type));
        return alertes;
    }

    /** Lots périmés, proches de la péremption ou bloqués, encore en stock dans une pharmacie. */
    private void lots(List<AlerteResponse> alertes, Long emplacement, LocalDate jour, int peremptionJours) {
        String filtre = emplacement == null ? "" : " and e.id = :emplacement";
        var requete = jdbc.sql("""
                        select l.id as lot_id, l.numero, l.date_peremption, l.bloque, p.id as produit_id, p.code, p.nom,
                               p.unite_base, e.id as emplacement_id, e.nom as emplacement, st.quantite
                        from stock st
                        join lot l on l.id = st.lot_id
                        join produit p on p.id = l.produit_id
                        join emplacement e on e.id = st.emplacement_id
                        where st.quantite > 0 and e.type in ('CENTRAL', 'SATELLITE')
                          and (l.bloque or l.date_peremption <= :limite)""" + filtre
                        + " order by l.date_peremption, lower(p.nom), e.id")
                .param("limite", jour.plusDays(peremptionJours));
        if (emplacement != null) {
            requete = requete.param("emplacement", emplacement);
        }
        requete.query((rs, i) -> {
            LocalDate peremption = rs.getObject("date_peremption", LocalDate.class);
            boolean bloque = rs.getBoolean("bloque");
            boolean perime = peremption.isBefore(jour);
            TypeAlerte type = bloque ? TypeAlerte.STOCK_BLOQUE
                    : perime ? TypeAlerte.PERIME : TypeAlerte.PEREMPTION_PROCHE;
            Gravite gravite = type == TypeAlerte.PERIME ? Gravite.CRITIQUE : Gravite.ATTENTION;
            return new AlerteResponse(type, gravite, rs.getLong("emplacement_id"), rs.getString("emplacement"),
                    rs.getLong("produit_id"), rs.getString("code"), rs.getString("nom"), rs.getString("unite_base"),
                    rs.getLong("lot_id"), rs.getString("numero"), peremption, rs.getLong("quantite"), null, null,
                    (int) ChronoUnit.DAYS.between(jour, peremption), null, null, null, null);
        }).list().forEach(alertes::add);
    }

    /** Demandes envoyées par les pharmacies, en attente de validation par la centrale. */
    private void demandesEnvoyees(List<AlerteResponse> alertes, Long emplacement) {
        String filtre = emplacement == null ? "" : " and d.emplacement_id = :emplacement";
        var requete = jdbc.sql("""
                        select d.id, d.numero, d.urgent, d.envoyee_le, e.id as emplacement_id, e.nom as emplacement,
                               (select count(*) from ligne_demande ld where ld.demande_id = d.id) as lignes
                        from demande d join emplacement e on e.id = d.emplacement_id
                        where d.statut = 'ENVOYEE'""" + filtre + " order by d.urgent desc, d.envoyee_le");
        if (emplacement != null) {
            requete = requete.param("emplacement", emplacement);
        }
        requete.query((rs, i) -> new AlerteResponse(TypeAlerte.NOUVELLE_DEMANDE,
                rs.getBoolean("urgent") ? Gravite.ATTENTION : Gravite.INFO, rs.getLong("emplacement_id"),
                rs.getString("emplacement"), null, null, null, null, null, null, null, rs.getLong("lignes"), null,
                null, null, "DEMANDE", rs.getLong("id"), rs.getString("numero"), date(rs.getObject("envoyee_le",
                        OffsetDateTime.class)))).list().forEach(alertes::add);
    }

    /** Envois expédiés depuis plus de {@code jours} jours et pas encore réceptionnés. */
    private void transferts(List<AlerteResponse> alertes, Long emplacement, LocalDate jour, int jours) {
        String filtre = emplacement == null ? "" : " and d.emplacement_id = :emplacement";
        var requete = jdbc.sql("""
                        select d.id, d.numero, d.expediee_le, e.id as emplacement_id, e.nom as emplacement,
                               (select coalesce(sum(le.quantite_envoyee), 0) from ligne_envoi le where le.demande_id = d.id) as quantite
                        from demande d join emplacement e on e.id = d.emplacement_id
                        where d.statut = 'EXPEDIEE' and d.expediee_le < :limite""" + filtre + " order by d.expediee_le")
                .param("limite", NiveauxStock.debutJour(jour.minusDays(jours - 1L)));
        if (emplacement != null) {
            requete = requete.param("emplacement", emplacement);
        }
        requete.query((rs, i) -> {
            OffsetDateTime expediee = date(rs.getObject("expediee_le", OffsetDateTime.class));
            return new AlerteResponse(TypeAlerte.TRANSFERT_NON_RECEPTIONNE, Gravite.ATTENTION,
                    rs.getLong("emplacement_id"), rs.getString("emplacement"), null, null, null, null, null, null,
                    null, rs.getLong("quantite"), null, null,
                    (int) ChronoUnit.DAYS.between(expediee.toLocalDate(), jour), "DEMANDE", rs.getLong("id"),
                    rs.getString("numero"), expediee);
        }).list().forEach(alertes::add);
    }

    /** Inventaires validés récemment avec des écarts. */
    private void ecartsInventaire(List<AlerteResponse> alertes, Long emplacement, LocalDate jour, int jours) {
        String filtre = emplacement == null ? "" : " and i.emplacement_id = :emplacement";
        var requete = jdbc.sql("""
                        select i.id, i.numero, i.valide_le, e.id as emplacement_id, e.nom as emplacement,
                               count(*) filter (where li.quantite_comptee <> li.quantite_theorique) as ecarts
                        from inventaire i
                        join emplacement e on e.id = i.emplacement_id
                        join ligne_inventaire li on li.inventaire_id = i.id
                        where i.statut = 'VALIDE' and i.valide_le >= :depuis""" + filtre + """

                        group by i.id, e.id
                        having count(*) filter (where li.quantite_comptee <> li.quantite_theorique) > 0
                        order by i.valide_le desc""")
                .param("depuis", NiveauxStock.debutJour(jour.minusDays(jours)));
        if (emplacement != null) {
            requete = requete.param("emplacement", emplacement);
        }
        requete.query((rs, i) -> new AlerteResponse(TypeAlerte.ECART_INVENTAIRE, Gravite.ATTENTION,
                rs.getLong("emplacement_id"), rs.getString("emplacement"), null, null, null, null, null, null, null,
                rs.getLong("ecarts"), null, null, null, "INVENTAIRE", rs.getLong("id"), rs.getString("numero"),
                date(rs.getObject("valide_le", OffsetDateTime.class)))).list().forEach(alertes::add);
    }

    /** Stock isolé en quarantaine, en attente de libération ou de destruction. */
    private void quarantaine(List<AlerteResponse> alertes) {
        jdbc.sql("""
                        select l.id as lot_id, l.numero, l.date_peremption, p.id as produit_id, p.code, p.nom,
                               p.unite_base, e.id as emplacement_id, e.nom as emplacement, st.quantite
                        from stock st
                        join lot l on l.id = st.lot_id
                        join produit p on p.id = l.produit_id
                        join emplacement e on e.id = st.emplacement_id
                        where st.quantite > 0 and e.type = 'QUARANTAINE'
                        order by l.date_peremption, lower(p.nom)""")
                .query((rs, i) -> new AlerteResponse(TypeAlerte.STOCK_BLOQUE, Gravite.ATTENTION,
                        rs.getLong("emplacement_id"), rs.getString("emplacement"), rs.getLong("produit_id"),
                        rs.getString("code"), rs.getString("nom"), rs.getString("unite_base"), rs.getLong("lot_id"),
                        rs.getString("numero"), rs.getObject("date_peremption", LocalDate.class),
                        rs.getLong("quantite"), null, null, null, "QUARANTAINE", null, null, null))
                .list().forEach(alertes::add);
    }

    private static OffsetDateTime date(OffsetDateTime d) {
        return d == null ? null : d.atZoneSameInstant(ClockConfig.ZONE).toOffsetDateTime();
    }
}
