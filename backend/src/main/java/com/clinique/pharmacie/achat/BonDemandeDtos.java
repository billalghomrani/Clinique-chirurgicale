package com.clinique.pharmacie.achat;

import com.clinique.pharmacie.reception.ModeQuantite;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;

public final class BonDemandeDtos {

    private BonDemandeDtos() {
    }

    /** Un brouillon peut n'avoir ni fournisseur ni ligne ; les deux sont exigés à l'envoi. */
    public record BonRequest(
            @NotBlank @Size(max = 40) String numero,
            @NotNull LocalDate dateBon,
            Long fournisseurId,
            @Size(max = 2000) String note,
            @NotNull @Size(max = 500) List<@Valid @NotNull LigneBonRequest> lignes) {
    }

    public record LigneBonRequest(
            @NotNull Long produitId,
            @NotNull ModeQuantite mode,
            @NotNull @Min(1) Integer quantite) {
    }

    public record ChoixFournisseurRequest(@NotNull Long fournisseurId) {
    }

    public record LigneBonResponse(long id, long produitId, String produitCode, String produitNom, String formeDosage,
            String uniteBase, int unitesParBoite, ModeQuantite mode, int quantite, int quantiteUnites, int recuUnites,
            int resteUnites) {
    }

    public record ReceptionLieeResponse(long id, String numero, LocalDate dateReception) {
    }

    public record BonResponse(long id, String numero, LocalDate dateBon, LocalDate dateEnvoi, StatutBon statut,
            Long fournisseurId, String fournisseurNom, String note, String creePar, List<LigneBonResponse> lignes,
            List<ReceptionLieeResponse> receptions) {
    }

    public record BonResumeResponse(long id, String numero, LocalDate dateBon, LocalDate dateEnvoi, StatutBon statut,
            String fournisseurNom, int nombreLignes) {
    }
}
