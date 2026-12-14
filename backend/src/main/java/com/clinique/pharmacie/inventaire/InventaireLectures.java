package com.clinique.pharmacie.inventaire;

import java.math.BigDecimal;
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
import com.clinique.pharmacie.inventaire.InventaireDtos.InventaireResponse;
import com.clinique.pharmacie.inventaire.InventaireDtos.InventaireResumeResponse;
import com.clinique.pharmacie.inventaire.InventaireDtos.LigneInventaireResponse;
import com.clinique.pharmacie.inventaire.InventaireDtos.LotTrouveResponse;
import com.clinique.pharmacie.inventaire.InventaireDtos.Resume;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Lecture des inventaires : une pharmacie ne voit que les siens. Pendant un comptage à l'aveugle, les quantités
 * attendues et les écarts sont cachés à ceux qui comptent (pas au pharmacien ni à l'administrateur).
 */
@Component
@Transactional(readOnly = true)
public class InventaireLectures {

    public record Filtre(Long emplacementId, StatutInventaire statut) {
    }

    private static final String LIGNES = """
            select li.*, p.id as produit_id, p.code, p.nom, p.forme_dosage, p.unite_base, p.unites_par_boite,
                   l.numero as lot_numero, l.date_peremption, l.bloque, l.prix_achat_unitaire,
                   coalesce(s.quantite, 0) as stock_actuel, c.nom_complet as compte_par_nom
            from ligne_inventaire li
            join inventaire i on i.id = li.inventaire_id
            join lot l on l.id = li.lot_id
            join produit p on p.id = l.produit_id
            left join stock s on s.lot_id = li.lot_id and s.emplacement_id = i.emplacement_id
            left join app_user c on c.id = li.compte_par
            """;

    private final JdbcClient jdbc;
    private final Clock clock;

    InventaireLectures(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    private record Entete(long id, String numero, long emplacementId, String emplacement, String emplacementType,
            StatutInventaire statut, Long categorieId, String categorie, boolean aveugle, String note, String creePar,
            OffsetDateTime creeLe, String soumisPar, OffsetDateTime soumisLe, String validePar,
            OffsetDateTime valideLe, String annulePar, OffsetDateTime annuleLe, String motifAnnulation,
            String motifRenvoi) {
    }

    public InventaireResponse detail(long id, AppUserDetails u) {
        Entete e = entete(id, u);
        boolean masque = masque(e.aveugle(), e.statut(), u);
        LocalDate aujourdhui = LocalDate.now(clock);
        List<LigneInventaireResponse> lignes = jdbc.sql(LIGNES + """
                        where li.inventaire_id = ?
                        order by (li.quantite_comptee is null) desc, lower(p.nom), l.date_peremption, li.id""")
                .param(id)
                .query((rs, i) -> ligne(rs, masque, aujourdhui))
                .list();
        int comptees = 0;
        int manquants = 0;
        int excedents = 0;
        BigDecimal valeurManquants = BigDecimal.ZERO;
        BigDecimal valeurExcedents = BigDecimal.ZERO;
        for (LigneInventaireResponse l : lignes) {
            if (l.quantiteComptee() != null) {
                comptees++;
            }
            if (!masque && l.ecart() != null && l.ecart() != 0) {
                if (l.ecart() < 0) {
                    manquants++;
                    valeurManquants = valeurManquants.add(l.valeurEcart().negate());
                } else {
                    excedents++;
                    valeurExcedents = valeurExcedents.add(l.valeurEcart());
                }
            }
        }
        Resume resume = masque
                ? new Resume(lignes.size(), comptees, null, null, null, null, null)
                : new Resume(lignes.size(), comptees, manquants + excedents, manquants, excedents,
                        valeurManquants.setScale(2, RoundingMode.HALF_UP),
                        valeurExcedents.setScale(2, RoundingMode.HALF_UP));
        return new InventaireResponse(e.id(), e.numero(), e.emplacementId(), e.emplacement(), e.emplacementType(),
                e.statut(), e.categorieId(), e.categorie(), e.aveugle(), masque, e.note(), e.creePar(), e.creeLe(),
                e.soumisPar(), e.soumisLe(), e.validePar(), e.valideLe(), e.annulePar(), e.annuleLe(),
                e.motifAnnulation(), e.motifRenvoi(), resume, lignes);
    }

    /** Une ligne, telle que l'écran la remplace après une saisie. */
    public LigneInventaireResponse ligne(long id, long ligneId, AppUserDetails u) {
        Entete e = entete(id, u);
        boolean masque = masque(e.aveugle(), e.statut(), u);
        LocalDate aujourdhui = LocalDate.now(clock);
        return jdbc.sql(LIGNES + " where li.id = ? and li.inventaire_id = ?")
                .params(ligneId, id)
                .query((rs, i) -> ligne(rs, masque, aujourdhui))
                .single();
    }

    public PageResponse<InventaireResumeResponse> lister(Filtre f, int page, int size, AppUserDetails u) {
        Map<String, Object> params = new HashMap<>();
        StringBuilder where = new StringBuilder(" where true");
        Long emplacement = u.estSatellite() ? u.emplacementId() : f.emplacementId();
        if (emplacement != null) {
            where.append(" and i.emplacement_id = :emplacement");
            params.put("emplacement", emplacement);
        }
        if (f.statut() != null) {
            where.append(" and i.statut = :statut");
            params.put("statut", f.statut().name());
        }
        long total = jdbc.sql("select count(*) from inventaire i" + where).params(params).query(Long.class).single();
        Pageable pageable = PageResponse.pageable(page, size, Sort.unsorted());
        boolean valideur = InventaireService.valideur(u);
        // Les inventaires ouverts d'abord (à valider, puis en cours), puis les plus récents.
        List<InventaireResumeResponse> contenu = jdbc.sql("""
                        select i.id, i.numero, i.emplacement_id, e.nom as emplacement, i.statut, c.nom as categorie,
                               i.aveugle, i.cree_le, u.nom_complet, i.valide_le, i.motif_renvoi,
                               (select count(*) from ligne_inventaire li where li.inventaire_id = i.id) as lignes,
                               (select count(*) from ligne_inventaire li where li.inventaire_id = i.id
                                  and li.quantite_comptee is not null) as comptees,
                               (select count(*) from ligne_inventaire li where li.inventaire_id = i.id
                                  and li.quantite_comptee <> li.quantite_theorique) as ecarts,
                               (select coalesce(sum((li.quantite_comptee - li.quantite_theorique) * l.prix_achat_unitaire), 0)
                                  from ligne_inventaire li join lot l on l.id = li.lot_id
                                  where li.inventaire_id = i.id and li.quantite_comptee is not null) as valeur_ecart
                        from inventaire i
                        join emplacement e on e.id = i.emplacement_id
                        join app_user u on u.id = i.cree_par
                        left join categorie c on c.id = i.categorie_id"""
                        + where
                        + " order by case i.statut when 'SOUMIS' then 0 when 'EN_COURS' then 1 else 2 end,"
                        + " i.cree_le desc, i.id desc limit :limite offset :decalage")
                .params(params)
                .param("limite", pageable.getPageSize())
                .param("decalage", pageable.getOffset())
                .query((rs, i) -> {
                    StatutInventaire statut = StatutInventaire.valueOf(rs.getString("statut"));
                    boolean masque = rs.getBoolean("aveugle") && statut == StatutInventaire.EN_COURS && !valideur;
                    return new InventaireResumeResponse(rs.getLong("id"), rs.getString("numero"),
                            rs.getLong("emplacement_id"), rs.getString("emplacement"), statut,
                            rs.getString("categorie"), rs.getBoolean("aveugle"), date(rs, "cree_le"),
                            rs.getString("nom_complet"), rs.getInt("lignes"), rs.getInt("comptees"),
                            masque ? null : rs.getInt("ecarts"),
                            masque ? null : rs.getBigDecimal("valeur_ecart").setScale(2, RoundingMode.HALF_UP),
                            date(rs, "valide_le"), rs.getString("motif_renvoi"));
                })
                .list();
        return new PageResponse<>(contenu, total, pageable.getPageNumber(), pageable.getPageSize());
    }

    /** Lots à ajouter au comptage : produit, code ou numéro de lot, dans la catégorie d'un inventaire partiel. */
    public List<LotTrouveResponse> rechercherLots(long id, String q, AppUserDetails u) {
        Entete e = entete(id, u);
        if (q == null || q.strip().length() < 2) {
            return List.of();
        }
        return jdbc.sql("""
                        select l.id, p.id as produit_id, p.code, p.nom, l.numero, l.date_peremption,
                               exists (select 1 from ligne_inventaire li where li.inventaire_id = :id and li.lot_id = l.id)
                                 as present
                        from lot l join produit p on p.id = l.produit_id
                        where p.actif and (lower(p.nom) like :q or lower(p.code) like :q or lower(l.numero) like :q)
                          and (cast(:categorie as bigint) is null or p.categorie_id = :categorie)
                        order by lower(p.nom), l.date_peremption desc
                        limit 20""")
                .param("id", id)
                .param("q", "%" + q.strip().toLowerCase(Locale.ROOT) + "%")
                .param("categorie", e.categorieId())
                .query((rs, i) -> new LotTrouveResponse(rs.getLong("id"), rs.getLong("produit_id"), rs.getString("code"),
                        rs.getString("nom"), rs.getString("numero"), rs.getObject("date_peremption", LocalDate.class),
                        rs.getBoolean("present")))
                .list();
    }

    static boolean masque(boolean aveugle, StatutInventaire statut, AppUserDetails u) {
        return aveugle && statut == StatutInventaire.EN_COURS && !InventaireService.valideur(u);
    }

    private Entete entete(long id, AppUserDetails u) {
        return jdbc.sql("""
                        select i.*, e.nom as emplacement, e.type as emplacement_type, c.nom as categorie,
                               cr.nom_complet as cree_par_nom, so.nom_complet as soumis_par_nom,
                               va.nom_complet as valide_par_nom, an.nom_complet as annule_par_nom
                        from inventaire i
                        join emplacement e on e.id = i.emplacement_id
                        join app_user cr on cr.id = i.cree_par
                        left join categorie c on c.id = i.categorie_id
                        left join app_user so on so.id = i.soumis_par
                        left join app_user va on va.id = i.valide_par
                        left join app_user an on an.id = i.annule_par
                        where i.id = :id""" + (u.estSatellite() ? " and i.emplacement_id = :pharmacie" : ""))
                .param("id", id)
                .params(u.estSatellite() ? Map.of("pharmacie", u.emplacementId()) : Map.of())
                .query((rs, i) -> new Entete(rs.getLong("id"), rs.getString("numero"), rs.getLong("emplacement_id"),
                        rs.getString("emplacement"), rs.getString("emplacement_type"),
                        StatutInventaire.valueOf(rs.getString("statut")), rs.getObject("categorie_id", Long.class),
                        rs.getString("categorie"), rs.getBoolean("aveugle"), rs.getString("note"),
                        rs.getString("cree_par_nom"), date(rs, "cree_le"), rs.getString("soumis_par_nom"),
                        date(rs, "soumis_le"), rs.getString("valide_par_nom"), date(rs, "valide_le"),
                        rs.getString("annule_par_nom"), date(rs, "annule_le"), rs.getString("motif_annulation"),
                        rs.getString("motif_renvoi")))
                .optional().orElseThrow(InventaireService::introuvable);
    }

    private static LigneInventaireResponse ligne(ResultSet rs, boolean masque, LocalDate aujourdhui)
            throws SQLException {
        LocalDate peremption = rs.getObject("date_peremption", LocalDate.class);
        int theorique = rs.getInt("quantite_theorique");
        Integer comptee = rs.getObject("quantite_comptee", Integer.class);
        Integer ecart = comptee == null ? null : comptee - theorique;
        BigDecimal valeur = ecart == null ? null
                : rs.getBigDecimal("prix_achat_unitaire").multiply(BigDecimal.valueOf(ecart)).setScale(2,
                        RoundingMode.HALF_UP);
        return new LigneInventaireResponse(rs.getLong("id"), rs.getLong("produit_id"), rs.getString("code"),
                rs.getString("nom"), rs.getString("forme_dosage"), rs.getString("unite_base"),
                rs.getInt("unites_par_boite"), rs.getLong("lot_id"), rs.getString("lot_numero"), peremption,
                peremption.isBefore(aujourdhui), rs.getBoolean("bloque"), masque ? null : theorique, comptee,
                masque ? null : ecart, masque ? null : valeur, rs.getString("motif_ecart"),
                rs.getString("compte_par_nom"), date(rs, "compte_le"), masque ? null : rs.getInt("stock_actuel"),
                rs.getObject("quantite_avant", Integer.class), rs.getObject("quantite_apres", Integer.class));
    }

    private static OffsetDateTime date(ResultSet rs, String colonne) throws SQLException {
        OffsetDateTime d = rs.getObject(colonne, OffsetDateTime.class);
        return d == null ? null : d.atZoneSameInstant(ClockConfig.ZONE).toOffsetDateTime();
    }
}
