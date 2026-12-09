package com.clinique.pharmacie.achat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** Comparaison des fournisseurs pour un bon : prix estimé par ligne, délai, dernière livraison. */
public final class SuggestionDtos {

    private SuggestionDtos() {
    }

    /** D'où vient le prix d'une ligne : dernière réception, tarif indicatif, ou aucun prix connu. */
    public enum SourcePrix { RECEPTION, TARIF, INCONNU }

    /** D'où vient le délai : moyenne des derniers bons livrés, délai habituel saisi, ou inconnu. */
    public enum SourceDelai { HISTORIQUE, HABITUEL, INCONNU }

    public record SuggestionResponse(int nombreLignes, List<FournisseurSuggere> fournisseurs) {
    }

    public record FournisseurSuggere(long fournisseurId, String nom, int lignesCouvertes, int lignesSansPrix,
            BigDecimal totalEstime, BigDecimal delaiJours, SourceDelai sourceDelai, LocalDate derniereLivraison,
            boolean moinsCher, boolean plusRapide, boolean partiel, List<PrixLigne> lignes) {
    }

    /** {@code prixUnitaire} est exprimé dans le mode de la ligne (prix d'une boîte ou d'une unité). */
    public record PrixLigne(long ligneId, long produitId, BigDecimal prixUnitaire, SourcePrix source,
            BigDecimal montant) {
    }
}
