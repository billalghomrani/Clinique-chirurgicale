package com.clinique.pharmacie.sortie;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Objets échangés par l'API des sorties (remises au personnel ou au patient) ; quantités en unités de base. */
public final class SortieDtos {

    private SortieDtos() {
    }

    /**
     * Une sortie : le demandeur (un membre du personnel, ou le patient), le patient éventuel et les produits.
     * Sans patient, {@code motif} (usage du service) est obligatoire.
     */
    public record SortieRequest(
            @NotNull DemandeurType demandeurType,
            Long personnelId,
            @Size(max = 170) String patientNom,
            @Size(max = 40) String numeroDossier,
            Long serviceId,
            @Size(max = 300) String motif,
            @Size(max = 1000) String note,
            @NotNull @Size(min = 1, max = 200) List<@Valid @NotNull LigneSortieRequest> lignes) {
    }

    /** Un produit demandé et les lots réellement remis (vide si rien n'a pu être remis). */
    public record LigneSortieRequest(@NotNull Long produitId, @NotNull @Min(1) Integer quantiteDemandee,
            @NotNull @Size(max = 50) List<@Valid @NotNull LotSortieRequest> lots) {
    }

    public record LotSortieRequest(@NotNull Long lotId, @NotNull @Min(1) Integer quantite) {
    }

    /** Produits rendus par le service, lot par lot. */
    public record RetourServiceRequest(
            @NotBlank @Size(max = 170) String renduPar,
            @NotNull @Size(min = 1, max = 200) List<@Valid @NotNull LigneRetourServiceRequest> lignes) {
    }

    public record LigneRetourServiceRequest(@NotNull Long lotSortieId, @NotNull @Min(1) Integer quantite,
            @NotNull EtatRetour etat, @NotBlank @Size(max = 300) String motif) {
    }

    public record SortieResumeResponse(long id, String numero, OffsetDateTime date, long emplacementId,
            String pharmacie, DemandeurType demandeurType, String demandeurNom, String patientNom,
            String numeroDossier, String service, int nombreProduits, long quantiteRemise, long quantiteRetournee,
            boolean incomplete, String creePar) {
    }

    public record SortieResponse(long id, String numero, OffsetDateTime date, long emplacementId, String pharmacie,
            DemandeurType demandeurType, Long personnelId, String demandeurNom, String patientNom,
            String numeroDossier, Long serviceId, String service, String motif, String note, String creePar,
            List<LigneSortieResponse> lignes, List<RetourServiceResponse> retours) {
    }

    public record LigneSortieResponse(long id, long produitId, String produitCode, String produitNom,
            String formeDosage, String uniteBase, int quantiteDemandee, int quantiteRemise,
            List<LotSortieResponse> lots) {
    }

    public record LotSortieResponse(long id, long lotId, String numeroLot, LocalDate datePeremption, int quantite,
            int quantiteRetournee) {
    }

    public record RetourServiceResponse(long id, long lotSortieId, String produitNom, String numeroLot, int quantite,
            EtatRetour etat, String motif, String renduPar, String recuPar, OffsetDateTime date) {
    }

    /** Ce qu'a reçu chaque demandeur sur la période et le filtre choisis (écran « Sorties » de la centrale). */
    public record TotalDemandeurResponse(DemandeurType demandeurType, String demandeurNom, Long personnelId,
            int nombreSorties, long quantiteNette, java.math.BigDecimal valeurNette) {
    }
}
