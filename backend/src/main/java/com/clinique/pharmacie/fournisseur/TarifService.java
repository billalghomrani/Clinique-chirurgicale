package com.clinique.pharmacie.fournisseur;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.fournisseur.HistoriquePrix.DernierPrix;
import com.clinique.pharmacie.fournisseur.HistoriquePrix.FournisseurProduit;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Tarifs indicatifs d'un fournisseur, affichés avec le dernier prix réellement payé. */
@Service
public class TarifService {

    public record TarifRequest(@NotNull @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal prixBoite) {
    }

    /** {@code dernierPrixReelBoite} et {@code dernierPrixReelDate} sont nuls tant que rien n'a été reçu. */
    public record TarifResponse(long produitId, String produitCode, String produitNom, int unitesParBoite,
            BigDecimal prixBoite, Instant modifieLe, BigDecimal dernierPrixReelBoite, LocalDate dernierPrixReelDate) {
    }

    private record LigneTarif(long produitId, String code, String nom, int unitesParBoite, BigDecimal prixBoite,
            Instant modifieLe) {
    }

    private final TarifIndicatifRepository tarifs;
    private final FournisseurRepository fournisseurs;
    private final HistoriquePrix historique;
    private final JdbcClient jdbc;
    private final Clock clock;
    private final AuditService audit;

    TarifService(TarifIndicatifRepository tarifs, FournisseurRepository fournisseurs, HistoriquePrix historique,
            JdbcClient jdbc, Clock clock, AuditService audit) {
        this.tarifs = tarifs;
        this.fournisseurs = fournisseurs;
        this.historique = historique;
        this.jdbc = jdbc;
        this.clock = clock;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public List<TarifResponse> lister(long fournisseurId) {
        verifierFournisseur(fournisseurId);
        return reponses(fournisseurId, lignes(fournisseurId, null));
    }

    @Transactional
    public TarifResponse enregistrer(long fournisseurId, long produitId, BigDecimal prixBoite) {
        verifierFournisseur(fournisseurId);
        boolean produitExiste = jdbc.sql("select count(*) from produit where id = ?").param(produitId)
                .query(Long.class).single() > 0;
        if (!produitExiste) {
            throw new NotFoundException("PRODUIT_INTROUVABLE", "Produit introuvable");
        }
        List<TarifResponse> avant = reponses(fournisseurId, lignes(fournisseurId, produitId));
        TarifIndicatif tarif = tarifs.findByFournisseurIdAndProduitId(fournisseurId, produitId)
                .orElseGet(() -> new TarifIndicatif(fournisseurId, produitId));
        tarif.changerPrix(prixBoite.setScale(2, RoundingMode.HALF_UP), Instant.now(clock));
        tarifs.saveAndFlush(tarif);
        TarifResponse reponse = reponses(fournisseurId, lignes(fournisseurId, produitId)).get(0);
        audit.journaliserUtilisateurCourant("MODIFICATION_TARIF", "FOURNISSEUR", fournisseurId,
                reponse.produitCode(), reponse.produitNom() + " : " + reponse.prixBoite().toPlainString()
                        + " DA la boîte" + (avant.isEmpty() ? "" : " (avant " + avant.get(0).prixBoite().toPlainString()
                                + " DA)"));
        return reponse;
    }

    @Transactional
    public void supprimer(long fournisseurId, long produitId) {
        verifierFournisseur(fournisseurId);
        List<TarifResponse> avant = reponses(fournisseurId, lignes(fournisseurId, produitId));
        tarifs.supprimer(fournisseurId, produitId);
        if (!avant.isEmpty()) {
            audit.journaliserUtilisateurCourant("SUPPRESSION_TARIF", "FOURNISSEUR", fournisseurId,
                    avant.get(0).produitCode(), avant.get(0).produitNom() + " : "
                            + avant.get(0).prixBoite().toPlainString() + " DA la boîte retiré");
        }
    }

    private void verifierFournisseur(long fournisseurId) {
        if (!fournisseurs.existsById(fournisseurId)) {
            throw new NotFoundException("FOURNISSEUR_INTROUVABLE", "Fournisseur introuvable");
        }
    }

    private List<LigneTarif> lignes(long fournisseurId, Long produitId) {
        String filtre = produitId == null ? "" : " and t.produit_id = :produit";
        var requete = jdbc.sql("""
                        select t.produit_id, p.code, p.nom, p.unites_par_boite, t.prix_boite, t.modifie_le
                        from tarif_indicatif t
                        join produit p on p.id = t.produit_id
                        where t.fournisseur_id = :fournisseur""" + filtre + " order by lower(p.nom), p.id")
                .param("fournisseur", fournisseurId);
        if (produitId != null) {
            requete = requete.param("produit", produitId);
        }
        return requete.query((rs, i) -> new LigneTarif(rs.getLong("produit_id"), rs.getString("code"),
                rs.getString("nom"), rs.getInt("unites_par_boite"), rs.getBigDecimal("prix_boite"),
                rs.getObject("modifie_le", OffsetDateTime.class).toInstant())).list();
    }

    private List<TarifResponse> reponses(long fournisseurId, List<LigneTarif> lignes) {
        Map<FournisseurProduit, DernierPrix> derniers =
                historique.derniersPrixUnitaires(lignes.stream().map(LigneTarif::produitId).toList());
        return lignes.stream().map(l -> {
            DernierPrix dernier = derniers.get(new FournisseurProduit(fournisseurId, l.produitId()));
            BigDecimal prixReel = dernier == null ? null
                    : dernier.prixUnitaire().multiply(BigDecimal.valueOf(l.unitesParBoite()))
                            .setScale(2, RoundingMode.HALF_UP);
            return new TarifResponse(l.produitId(), l.code(), l.nom(), l.unitesParBoite(), l.prixBoite(),
                    l.modifieLe(), prixReel, dernier == null ? null : dernier.date());
        }).toList();
    }
}
