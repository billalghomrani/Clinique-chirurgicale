package com.clinique.pharmacie.reception;

import com.clinique.pharmacie.achat.BonDemande;
import java.util.Set;
import java.util.stream.Collectors;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class ReceptionDtos {

    private ReceptionDtos() {
    }

    public record CreerReceptionRequest(
            @NotNull Long fournisseurId,
            @Size(max = 60) String numeroBl,
            @NotNull LocalDate dateReception,
            @NotNull @Size(min = 1, max = 500) List<@Valid @NotNull LigneRequest> lignes,
            Long bonDemandeId) {
    }

    /** {@code prixUnitaire} : prix d'une boîte en mode BOITE, d'une unité de base en mode UNITE. */
    public record LigneRequest(
            @NotNull Long produitId,
            @NotBlank @Size(max = 40) String numeroLot,
            @NotNull LocalDate datePeremption,
            @NotNull ModeQuantite mode,
            @NotNull @Min(1) Integer quantite,
            @NotNull @DecimalMin("0") @Digits(integer = 10, fraction = 4) BigDecimal prixUnitaire,
            @NotNull CodeSource codeSource) {
    }

    public record LigneReceptionResponse(long id, long produitId, String produitCode, String produitNom, long lotId,
            String numeroLot, LocalDate datePeremption, int quantiteUnites, int nombreBoites,
            BigDecimal prixAchatUnitaire, CodeSource codeSource, boolean etiquettesRequises, boolean horsBon) {

        /** {@code produitsDuBon} : produits du bon rattaché, ou {@code null} sans bon (jamais « hors bon »). */
        static LigneReceptionResponse of(LigneReception l, Set<Long> produitsDuBon) {
            var p = l.getProduit();
            int nombreBoites = (l.getQuantiteUnites() + p.getUnitesParBoite() - 1) / p.getUnitesParBoite();
            return new LigneReceptionResponse(l.getId(), p.getId(), p.getCode(), p.getNom(), l.getLot().getId(),
                    l.getLot().getNumero(), l.getLot().getDatePeremption(), l.getQuantiteUnites(), nombreBoites,
                    l.getPrixAchatUnitaire(), l.getCodeSource(), l.isEtiquettesRequises(),
                    produitsDuBon != null && !produitsDuBon.contains(p.getId()));
        }
    }

    public record ReceptionResponse(long id, String numero, LocalDate dateReception, long fournisseurId,
            String fournisseurNom, String numeroBl, Long bonDemandeId, String bonDemandeNumero, String utilisateur,
            List<LigneReceptionResponse> lignes) {

        static ReceptionResponse of(Reception r) {
            BonDemande bon = r.getBonDemande();
            Set<Long> produitsDuBon = bon == null ? null
                    : bon.getLignes().stream().map(l -> l.getProduit().getId()).collect(Collectors.toSet());
            return new ReceptionResponse(r.getId(), r.getNumero(), r.getDateReception(), r.getFournisseur().getId(),
                    r.getFournisseur().getNom(), r.getNumeroBl(), bon == null ? null : bon.getId(),
                    bon == null ? null : bon.getNumero(), r.getUtilisateur().getNomComplet(),
                    r.getLignes().stream().map(l -> LigneReceptionResponse.of(l, produitsDuBon)).toList());
        }
    }

    public record ReceptionResumeResponse(long id, String numero, LocalDate dateReception, String fournisseurNom,
            String numeroBl, int nombreLignes, BigDecimal valeurTotale, String bonDemandeNumero) {
    }
}
