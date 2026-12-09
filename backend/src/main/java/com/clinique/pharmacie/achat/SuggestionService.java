package com.clinique.pharmacie.achat;

import com.clinique.pharmacie.achat.SuggestionDtos.FournisseurSuggere;
import com.clinique.pharmacie.achat.SuggestionDtos.PrixLigne;
import com.clinique.pharmacie.achat.SuggestionDtos.SourceDelai;
import com.clinique.pharmacie.achat.SuggestionDtos.SourcePrix;
import com.clinique.pharmacie.achat.SuggestionDtos.SuggestionResponse;
import com.clinique.pharmacie.fournisseur.Fournisseur;
import com.clinique.pharmacie.fournisseur.FournisseurRepository;
import com.clinique.pharmacie.fournisseur.HistoriquePrix;
import com.clinique.pharmacie.fournisseur.HistoriquePrix.DernierPrix;
import com.clinique.pharmacie.fournisseur.HistoriquePrix.FournisseurProduit;
import com.clinique.pharmacie.produit.Produit;
import com.clinique.pharmacie.reception.ModeQuantite;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Compare les fournisseurs actifs qui ont un prix connu pour au moins une ligne du bon. Le pharmacien choisit :
 * rien n'est imposé, la suggestion ne fait qu'ordonner et signaler le moins cher et le plus rapide.
 */
@Service
public class SuggestionService {

    /** Nombre de bons livrés pris en compte pour le délai moyen d'un fournisseur. */
    static final int BONS_POUR_DELAI = 5;

    private record Delai(BigDecimal jours, SourceDelai source) {
    }

    private final BonDemandeRepository bons;
    private final FournisseurRepository fournisseurs;
    private final HistoriquePrix historique;
    private final JdbcClient jdbc;

    SuggestionService(BonDemandeRepository bons, FournisseurRepository fournisseurs, HistoriquePrix historique,
            JdbcClient jdbc) {
        this.bons = bons;
        this.fournisseurs = fournisseurs;
        this.historique = historique;
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public SuggestionResponse suggerer(long bonId) {
        BonDemande bon = bons.findDetailById(bonId).orElseThrow(BonDemandeService::bonIntrouvable);
        List<LigneBonDemande> lignes = bon.getLignes();
        Set<Long> produitIds = new HashSet<>();
        lignes.forEach(l -> produitIds.add(l.getProduit().getId()));

        Map<FournisseurProduit, DernierPrix> recus = historique.derniersPrixUnitaires(produitIds);
        Map<FournisseurProduit, BigDecimal> tarifs = tarifs(produitIds);
        Set<Long> candidats = new HashSet<>();
        recus.keySet().forEach(k -> candidats.add(k.fournisseurId()));
        tarifs.keySet().forEach(k -> candidats.add(k.fournisseurId()));
        List<Fournisseur> actifs = fournisseurs.findAllById(candidats).stream().filter(Fournisseur::isActif).toList();
        if (actifs.isEmpty()) {
            return new SuggestionResponse(lignes.size(), List.of());
        }
        Set<Long> ids = new HashSet<>();
        actifs.forEach(f -> ids.add(f.getId()));
        Map<Long, BigDecimal> moyennes = delaisMoyens(ids);
        Map<Long, LocalDate> dernieres = dernieresLivraisons(ids);

        List<FournisseurSuggere> brut = new ArrayList<>();
        for (Fournisseur f : actifs) {
            List<PrixLigne> prix = lignes.stream().map(l -> prixLigne(f.getId(), l, recus, tarifs)).toList();
            int couvertes = (int) prix.stream().filter(p -> p.prixUnitaire() != null).count();
            BigDecimal total = prix.stream().map(PrixLigne::montant).filter(Objects::nonNull)
                    .reduce(BigDecimal.ZERO, BigDecimal::add).setScale(2, RoundingMode.HALF_UP);
            Delai delai = delai(f, moyennes);
            brut.add(new FournisseurSuggere(f.getId(), f.getNom(), couvertes, lignes.size() - couvertes, total,
                    delai.jours(), delai.source(), dernieres.get(f.getId()), false, false,
                    couvertes < lignes.size(), prix));
        }
        return new SuggestionResponse(lignes.size(), avecBadges(brut));
    }

    /** Prix d'une ligne chez un fournisseur, dans le mode de la ligne : dernière réception, sinon tarif. */
    private static PrixLigne prixLigne(long fournisseurId, LigneBonDemande ligne,
            Map<FournisseurProduit, DernierPrix> recus, Map<FournisseurProduit, BigDecimal> tarifs) {
        Produit p = ligne.getProduit();
        FournisseurProduit cle = new FournisseurProduit(fournisseurId, p.getId());
        boolean boite = ligne.getMode() == ModeQuantite.BOITE;
        BigDecimal unitaire;
        SourcePrix source;
        DernierPrix recu = recus.get(cle);
        BigDecimal tarif = tarifs.get(cle);
        if (recu != null) {
            BigDecimal prix = boite ? recu.prixUnitaire().multiply(BigDecimal.valueOf(p.getUnitesParBoite()))
                    : recu.prixUnitaire();
            unitaire = prix.setScale(2, RoundingMode.HALF_UP);
            source = SourcePrix.RECEPTION;
        } else if (tarif != null) {
            unitaire = boite ? tarif.setScale(2, RoundingMode.HALF_UP)
                    : tarif.divide(BigDecimal.valueOf(p.getUnitesParBoite()), 2, RoundingMode.HALF_UP);
            source = SourcePrix.TARIF;
        } else {
            return new PrixLigne(ligne.getId(), p.getId(), null, SourcePrix.INCONNU, null);
        }
        BigDecimal montant = unitaire.multiply(BigDecimal.valueOf(ligne.getQuantite()))
                .setScale(2, RoundingMode.HALF_UP);
        return new PrixLigne(ligne.getId(), p.getId(), unitaire, source, montant);
    }

    private static Delai delai(Fournisseur f, Map<Long, BigDecimal> moyennes) {
        BigDecimal moyenne = moyennes.get(f.getId());
        if (moyenne != null) {
            return new Delai(moyenne.setScale(1, RoundingMode.HALF_UP), SourceDelai.HISTORIQUE);
        }
        if (f.getDelaiHabituelJours() != null) {
            return new Delai(BigDecimal.valueOf(f.getDelaiHabituelJours()).setScale(1), SourceDelai.HABITUEL);
        }
        return new Delai(null, SourceDelai.INCONNU);
    }

    /**
     * Les badges ne départagent que les fournisseurs qui couvrent le plus de lignes : un total plus bas obtenu en
     * omettant des produits ne fait pas un fournisseur « moins cher ».
     */
    private static List<FournisseurSuggere> avecBadges(List<FournisseurSuggere> brut) {
        int max = brut.stream().mapToInt(FournisseurSuggere::lignesCouvertes).max().orElse(0);
        List<FournisseurSuggere> complets = brut.stream().filter(s -> s.lignesCouvertes() == max).toList();
        BigDecimal minTotal = complets.stream().map(FournisseurSuggere::totalEstime)
                .min(Comparator.naturalOrder()).orElse(null);
        BigDecimal minDelai = complets.stream().map(FournisseurSuggere::delaiJours).filter(Objects::nonNull)
                .min(Comparator.naturalOrder()).orElse(null);
        return brut.stream()
                .map(s -> {
                    boolean complet = s.lignesCouvertes() == max;
                    boolean moinsCher = complet && s.totalEstime().compareTo(minTotal) == 0;
                    boolean plusRapide = complet && minDelai != null && s.delaiJours() != null
                            && s.delaiJours().compareTo(minDelai) == 0;
                    return new FournisseurSuggere(s.fournisseurId(), s.nom(), s.lignesCouvertes(), s.lignesSansPrix(),
                            s.totalEstime(), s.delaiJours(), s.sourceDelai(), s.derniereLivraison(), moinsCher,
                            plusRapide, s.partiel(), s.lignes());
                })
                .sorted(Comparator.comparingInt(FournisseurSuggere::lignesCouvertes).reversed()
                        .thenComparing(FournisseurSuggere::totalEstime)
                        .thenComparing(FournisseurSuggere::nom, String.CASE_INSENSITIVE_ORDER)
                        .thenComparingLong(FournisseurSuggere::fournisseurId))
                .toList();
    }

    private Map<FournisseurProduit, BigDecimal> tarifs(Collection<Long> produitIds) {
        Map<FournisseurProduit, BigDecimal> resultat = new HashMap<>();
        if (produitIds.isEmpty()) {
            return resultat;
        }
        jdbc.sql("select fournisseur_id, produit_id, prix_boite from tarif_indicatif where produit_id in (:produits)")
                .param("produits", produitIds)
                .query(rs -> {
                    resultat.put(new FournisseurProduit(rs.getLong("fournisseur_id"), rs.getLong("produit_id")),
                            rs.getBigDecimal("prix_boite"));
                });
        return resultat;
    }

    /**
     * Délai moyen, en jours, entre l'envoi d'un bon et sa première réception, sur les {@link #BONS_POUR_DELAI}
     * derniers bons livrés de chaque fournisseur (une réception datée avant l'envoi compte pour zéro).
     */
    private Map<Long, BigDecimal> delaisMoyens(Collection<Long> fournisseurIds) {
        Map<Long, BigDecimal> resultat = new HashMap<>();
        jdbc.sql("""
                        with premieres as (
                            select b.id, b.fournisseur_id, b.date_envoi, min(r.date_reception) as premiere
                            from bon_demande b
                            join reception r on r.bon_demande_id = b.id
                            where b.fournisseur_id in (:fournisseurs) and b.date_envoi is not null
                            group by b.id, b.fournisseur_id, b.date_envoi
                        ), classees as (
                            select fournisseur_id, greatest(0, premiere - date_envoi) as jours,
                                   row_number() over (partition by fournisseur_id
                                                      order by premiere desc, id desc) as rang
                            from premieres
                        )
                        select fournisseur_id, avg(jours) as moyenne
                        from classees where rang <= :nombre
                        group by fournisseur_id""")
                .param("fournisseurs", fournisseurIds)
                .param("nombre", BONS_POUR_DELAI)
                .query(rs -> {
                    resultat.put(rs.getLong("fournisseur_id"), rs.getBigDecimal("moyenne"));
                });
        return resultat;
    }

    private Map<Long, LocalDate> dernieresLivraisons(Collection<Long> fournisseurIds) {
        Map<Long, LocalDate> resultat = new HashMap<>();
        jdbc.sql("""
                        select fournisseur_id, max(date_reception) as derniere
                        from reception where fournisseur_id in (:fournisseurs)
                        group by fournisseur_id""")
                .param("fournisseurs", fournisseurIds)
                .query(rs -> {
                    resultat.put(rs.getLong("fournisseur_id"), rs.getObject("derniere", LocalDate.class));
                });
        return resultat;
    }
}
