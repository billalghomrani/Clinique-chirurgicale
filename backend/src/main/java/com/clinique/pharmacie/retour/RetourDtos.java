package com.clinique.pharmacie.retour;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

import com.clinique.pharmacie.sortie.EtatRetour;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Objets échangés par l'API des retours vers la pharmacie centrale ; quantités en unités de base. */
public final class RetourDtos {

    private RetourDtos() {
    }

    public record RetourRequest(
            @Size(max = 1000) String note,
            @NotNull @Size(min = 1, max = 200) List<@Valid @NotNull LigneRetourRequest> lignes) {
    }

    /** Un lot rendu : quantité, état constaté et raison du retour (périmé, rappel, surplus, endommagé…). */
    public record LigneRetourRequest(@NotNull Long lotId, @NotNull @Min(1) Integer quantite, @NotNull EtatRetour etat,
            @NotBlank @Size(max = 300) String motif) {
    }

    /** Une décision par ligne du retour, toutes les lignes en une fois. */
    public record TraitementRequest(
            @NotNull @Size(min = 1, max = 200) List<@Valid @NotNull DecisionLigneRequest> lignes) {
    }

    /** {@code motif} est obligatoire pour un refus ou une destruction. */
    public record DecisionLigneRequest(@NotNull Long ligneId, @NotNull DecisionRetour decision,
            @Size(max = 300) String motif) {
    }

    public record LigneRetourResponse(long id, long produitId, String produitCode, String produitNom,
            String formeDosage, String uniteBase, long lotId, String lotNumero, LocalDate datePeremption,
            boolean perime, boolean bloque, int quantite, BigDecimal valeur, EtatRetour etat, String motif,
            DecisionRetour decision, String decisionMotif) {
    }

    public record RetourResponse(long id, String numero, long emplacementId, String pharmacie, StatutRetour statut,
            String note, OffsetDateTime date, String creePar, OffsetDateTime traiteLe, String traitePar,
            List<LigneRetourResponse> lignes) {
    }

    public record RetourResumeResponse(long id, String numero, long emplacementId, String pharmacie,
            StatutRetour statut, OffsetDateTime date, String creePar, int nombreLignes, long quantite,
            BigDecimal valeur, OffsetDateTime traiteLe) {
    }
}
