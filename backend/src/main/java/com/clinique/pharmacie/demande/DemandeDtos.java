package com.clinique.pharmacie.demande;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Objets échangés par l'API des demandes des pharmacies satellites ; quantités en unités de base. */
public final class DemandeDtos {

    private DemandeDtos() {
    }

    public record DemandeRequest(
            boolean urgent,
            @Size(max = 1000) String note,
            @NotNull @Size(max = 500) List<@Valid @NotNull LigneDemandeRequest> lignes) {
    }

    public record LigneDemandeRequest(@NotNull Long produitId, @NotNull @Min(1) Integer quantite) {
    }

    public record DemandeResponse(long id, String numero, long emplacementId, String emplacementNom,
            StatutDemande statut, boolean urgent, String note, String motifRefus, String creePar,
            OffsetDateTime creeLe, OffsetDateTime envoyeeLe, String valideePar, OffsetDateTime valideeLe,
            String expedieePar, OffsetDateTime expedieeLe, String recuePar, OffsetDateTime recueLe,
            OffsetDateTime clotureeLe, List<LigneDemandeResponse> lignes, List<LigneEnvoiResponse> envois) {
    }

    /**
     * {@code quantiteEnvoyee} : somme des lots envoyés pour cette ligne ; {@code stockCentral} : quantité actuelle
     * à la pharmacie centrale (la même que sur l'écran du stock).
     */
    public record LigneDemandeResponse(long id, long produitId, String produitCode, String produitNom,
            String formeDosage, String uniteBase, int unitesParBoite, int quantiteDemandee, Integer quantiteAccordee,
            MotifAccord motif, String motifTexte, int quantiteEnvoyee, long stockCentral) {
    }

    /** {@code codeLot} : le code interne du lot, imprimé sur le bon de transfert et scanné à la réception. */
    public record LigneEnvoiResponse(long id, long ligneDemandeId, long produitId, String produitNom,
            String uniteBase, int unitesParBoite, long lotId, String numeroLot, LocalDate datePeremption,
            String codeLot, int quantiteEnvoyee, Integer quantiteRecue, MotifReception motif, String motifTexte,
            TraitementEcart traitement, String traitementMotif, String traitePar, OffsetDateTime traiteLe) {
    }

    public record DemandeResumeResponse(long id, String numero, String emplacementNom, StatutDemande statut,
            boolean urgent, OffsetDateTime creeLe, OffsetDateTime envoyeeLe, OffsetDateTime expedieeLe,
            int nombreLignes) {
    }

    public record ProduitDemandableResponse(long produitId, String code, String nom, String formeDosage,
            String uniteBase, int unitesParBoite, long quantiteCentrale) {
    }

    /** Pastilles du menu : à traiter et écarts (centrale), à réceptionner (pharmacie satellite). */
    public record CompteursResponse(long aTraiter, long aReceptionner, long ecarts) {
    }
}
