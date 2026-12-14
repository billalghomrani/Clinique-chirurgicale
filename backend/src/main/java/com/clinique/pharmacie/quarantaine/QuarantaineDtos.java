package com.clinique.pharmacie.quarantaine;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Objets échangés par l'API de la quarantaine et des lots bloqués ; quantités en unités de base. */
public final class QuarantaineDtos {

    private QuarantaineDtos() {
    }

    /** Isoler, libérer ou détruire une quantité d'un lot ; le motif est toujours demandé. */
    public record OperationRequest(@NotNull Long lotId, @NotNull @Min(1) Integer quantite,
            @NotBlank @Size(max = 300) String motif) {
    }

    /** Bloquer un lot (rappel, doute qualité) ; on peut isoler en même temps tout son stock de la centrale. */
    public record BlocageRequest(@NotBlank @Size(max = 255) String motif, Boolean isolerStockCentral) {
    }

    public record LotQuarantaineResponse(long lotId, long produitId, String produitCode, String produitNom,
            String formeDosage, String uniteBase, String lotNumero, LocalDate datePeremption, boolean perime,
            boolean bloque, int quantite, BigDecimal valeur, OffsetDateTime depuis, String motif) {
    }

    public record OperationResponse(long id, TypeOperation type, OffsetDateTime date, long lotId, String produitNom,
            String lotNumero, int quantite, String motif, Long retourId, String retourNumero, String utilisateur) {
    }

    /** Un lot bloqué et où se trouve encore son stock. */
    public record LotBloqueResponse(long lotId, long produitId, String produitCode, String produitNom,
            String formeDosage, String uniteBase, String lotNumero, LocalDate datePeremption, boolean perime,
            String motif, String bloquePar, OffsetDateTime bloqueLe, int quantiteCentrale, int quantiteSatellites,
            int quantiteTransit, int quantiteQuarantaine) {
    }
}
