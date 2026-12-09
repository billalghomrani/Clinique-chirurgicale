package com.clinique.pharmacie.demande;

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;

import com.clinique.pharmacie.demande.DemandeDtos.CompteursResponse;
import com.clinique.pharmacie.demande.DemandeDtos.LotCentralResponse;
import com.clinique.pharmacie.demande.DemandeDtos.ProduitDemandableResponse;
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

    DemandeLectures(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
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
                        where e.type = 'CENTRAL' and st.quantite > 0 and l.date_peremption >= :aujourdhui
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
    List<ProduitDemandableResponse> produits(String q) {
        if (q == null || q.isBlank()) {
            return List.of();
        }
        return jdbc.sql("""
                        select p.id, p.code, p.nom, p.forme_dosage, p.unite_base, p.unites_par_boite,
                               coalesce((select sum(st.quantite)
                                         from stock st
                                         join lot l on l.id = st.lot_id
                                         join emplacement e on e.id = st.emplacement_id
                                         where l.produit_id = p.id and e.type = 'CENTRAL'), 0) as qc
                        from produit p
                        where p.actif and (lower(p.nom) like :motif or lower(p.code) like :motif)
                        order by lower(p.nom), p.id
                        limit 20""")
                .param("motif", "%" + q.strip().toLowerCase(Locale.ROOT) + "%")
                .query((rs, i) -> new ProduitDemandableResponse(rs.getLong("id"), rs.getString("code"),
                        rs.getString("nom"), rs.getString("forme_dosage"), rs.getString("unite_base"),
                        rs.getInt("unites_par_boite"), rs.getLong("qc")))
                .list();
    }

    /**
     * Centrale : demandes à traiter (envoyées ou validées) et écarts de réception non traités.
     * Pharmacie satellite : ses envois expédiés, à réceptionner.
     */
    CompteursResponse compteurs(AppUserDetails u) {
        if (u.estSatellite()) {
            long aReceptionner = jdbc.sql("select count(*) from demande where emplacement_id = ? and statut = 'EXPEDIEE'")
                    .param(u.emplacementId()).query(Long.class).single();
            return new CompteursResponse(0, aReceptionner, 0);
        }
        long aTraiter = jdbc.sql("select count(*) from demande where statut in ('ENVOYEE', 'VALIDEE')")
                .query(Long.class).single();
        long ecarts = jdbc.sql("""
                        select count(*) from ligne_envoi
                        where quantite_recue is not null and quantite_recue < quantite_envoyee and traitement is null""")
                .query(Long.class).single();
        return new CompteursResponse(aTraiter, 0, ecarts);
    }
}
