package com.clinique.pharmacie.inventaire;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class InventaireDtos {

    private InventaireDtos() {
    }

    /**
     * Ouverture d'un inventaire de son propre emplacement (la centrale pour la pharmacie centrale).
     *
     * @param categorieId inventaire partiel limité à cette catégorie de produits, facultatif
     * @param aveugle     cacher les quantités attendues à ceux qui comptent
     */
    public record CreationRequest(Long categorieId, Boolean aveugle, @Size(max = 1000) String note) {
    }

    /** Quantité comptée d'une ligne (null : remettre à « non compté ») et raison de l'écart. */
    public record ComptageRequest(@Min(0) @Max(1_000_000) Integer quantiteComptee, @Size(max = 300) String motifEcart) {
    }

    /** Lecture au scanner : ajoute {@code quantite} au comptage du lot, en l'ajoutant à l'inventaire au besoin. */
    public record AjoutRequest(@NotNull Long lotId, @Min(1) @Max(1_000_000) int quantite) {
    }

    public record MotifRequest(@NotBlank @Size(max = 300) String motif) {
    }

    /**
     * Une ligne : quantité attendue (photographiée à l'entrée du lot dans l'inventaire), comptée et écart. Les
     * quantités attendues, écarts et stock actuel sont nuls quand le comptage est à l'aveugle pour ce lecteur.
     */
    public record LigneInventaireResponse(long id, long produitId, String produitCode, String produitNom,
            String formeDosage, String uniteBase, int unitesParBoite, long lotId, String lotNumero,
            LocalDate datePeremption, boolean perime, boolean bloque, Integer quantiteTheorique,
            Integer quantiteComptee, Integer ecart, BigDecimal valeurEcart, String motifEcart, String comptePar,
            OffsetDateTime compteLe, Integer stockActuel, Integer quantiteAvant, Integer quantiteApres) {
    }

    /** Chiffres d'un inventaire ; écarts et valeurs nuls quand ils sont cachés au lecteur. */
    public record Resume(int lignes, int comptees, Integer ecarts, Integer manquants, Integer excedents,
            BigDecimal valeurManquants, BigDecimal valeurExcedents) {
    }

    public record InventaireResponse(long id, String numero, long emplacementId, String emplacement,
            String emplacementType, StatutInventaire statut, Long categorieId, String categorie, boolean aveugle,
            boolean quantitesMasquees, String note, String creePar, OffsetDateTime creeLe, String soumisPar,
            OffsetDateTime soumisLe, String validePar, OffsetDateTime valideLe, String annulePar,
            OffsetDateTime annuleLe, String motifAnnulation, String motifRenvoi, Resume resume,
            List<LigneInventaireResponse> lignes) {
    }

    public record InventaireResumeResponse(long id, String numero, long emplacementId, String emplacement,
            StatutInventaire statut, String categorie, boolean aveugle, OffsetDateTime creeLe, String creePar,
            int lignes, int comptees, Integer ecarts, BigDecimal valeurEcart, OffsetDateTime valideLe,
            String motifRenvoi) {
    }

    /** Lot trouvé pour l'ajouter au comptage. */
    public record LotTrouveResponse(long lotId, long produitId, String produitCode, String produitNom,
            String lotNumero, LocalDate datePeremption, boolean dansInventaire) {
    }
}
