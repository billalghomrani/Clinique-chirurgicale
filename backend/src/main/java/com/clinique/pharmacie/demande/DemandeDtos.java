package com.clinique.pharmacie.demande;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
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

    /** Décision du pharmacien : une quantité accordée pour chaque ligne de la demande. */
    public record ValiderRequest(@NotNull @Size(min = 1, max = 500) List<@Valid @NotNull AccordRequest> lignes) {
    }

    /** {@code motif} requis si la quantité accordée est inférieure à la demande ; {@code AUTRE} exige un texte. */
    public record AccordRequest(@NotNull Long ligneId, @NotNull @Min(0) Integer quantiteAccordee, MotifAccord motif,
            @Size(max = 300) String motifTexte) {
    }

    public record RefuserRequest(@NotBlank @Size(max = 500) String motif) {
    }

    /** Lots préparés (scannés) pour chaque ligne ; quantités en unités de base. */
    public record ExpedierRequest(
            @NotNull @Size(min = 1, max = 500) List<@Valid @NotNull LigneExpeditionRequest> lignes) {
    }

    public record LigneExpeditionRequest(@NotNull Long ligneDemandeId, @NotNull Long lotId,
            @NotNull @Min(1) Integer quantite) {
    }

    /** Ce que la pharmacie satellite a reçu pour chaque lot envoyé. */
    public record ReceptionEnvoiRequest(
            @NotNull @Size(min = 1, max = 500) List<@Valid @NotNull LigneReceptionEnvoiRequest> lignes) {
    }

    /** {@code motif} requis si moins que l'envoyé est reçu ; {@code AUTRE} exige un texte. */
    public record LigneReceptionEnvoiRequest(@NotNull Long ligneEnvoiId, @NotNull @Min(0) Integer quantiteRecue,
            MotifReception motif, @Size(max = 300) String motifTexte) {
    }

    /** Règlement d'un écart : {@code motif} requis pour une perte. */
    public record TraiterEcartRequest(@NotNull TraitementEcart traitement, @Size(max = 300) String motif) {
    }

    public record EcartTraiteResponse(long demandeId, StatutDemande statut) {
    }

    /** Un lot reçu en quantité inférieure à l'envoyé, pas encore traité ; {@code ecart} = envoyé − reçu. */
    public record EcartResponse(long ligneEnvoiId, long demandeId, String demandeNumero, String emplacementNom,
            String produitNom, String uniteBase, int unitesParBoite, String numeroLot, LocalDate datePeremption,
            int quantiteEnvoyee, int quantiteRecue, int ecart, MotifReception motif, String motifTexte,
            OffsetDateTime recueLe) {
    }

    /** Une demande expédiée que la pharmacie satellite n'a pas encore réceptionnée. */
    public record EnvoiEnTransitResponse(long demandeId, String numero, String emplacementNom,
            OffsetDateTime expedieeLe, long joursDepuisEnvoi, int nombreLignes) {
    }

    /** Un lot disponible à la pharmacie centrale pour un produit de la demande (ordre FEFO). */
    public record LotCentralResponse(long produitId, long lotId, String numeroLot, LocalDate datePeremption,
            int quantite) {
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

    /**
     * Produit à demander. Pour une pharmacie satellite : son disponible, ses seuils et la quantité suggérée pour
     * revenir au seuil maximal (cahier des charges §6, étape 17) ; null pour la centrale.
     */
    public record ProduitDemandableResponse(long produitId, String code, String nom, String formeDosage,
            String uniteBase, int unitesParBoite, long quantiteCentrale, Long quantitePharmacie, Integer seuilMin,
            Integer seuilMax, Long quantiteSuggeree) {
    }

    /** Pastilles du menu : à traiter et écarts (centrale), à réceptionner (pharmacie satellite). */
    public record CompteursResponse(long aTraiter, long aReceptionner, long ecarts, long retours, long inventaires,
            long alertes) {
    }
}
