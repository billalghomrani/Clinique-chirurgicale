package com.clinique.pharmacie.structure;

import java.util.List;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Objets échangés par l'API de la structure (services, unités, emplacements). */
public final class StructureDtos {

    private StructureDtos() {
    }

    public record NomRequest(@NotBlank @Size(max = 100) String nom) {
    }

    public record ModifierRequest(@NotBlank @Size(max = 100) String nom, boolean actif) {
    }

    public record UniteResponse(long id, String nom, boolean actif, long emplacementId) {
    }

    public record ServiceResponse(long id, String nom, boolean actif, List<UniteResponse> unites) {
    }

    public record EmplacementResponse(long id, EmplacementType type, String nom, boolean actif) {
        static EmplacementResponse of(Emplacement e) {
            return new EmplacementResponse(e.getId(), e.getType(), e.getNom(), e.isActif());
        }
    }
}
