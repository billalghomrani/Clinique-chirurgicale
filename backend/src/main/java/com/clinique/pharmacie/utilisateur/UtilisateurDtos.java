package com.clinique.pharmacie.utilisateur;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Objets échangés par l'API des utilisateurs. */
public final class UtilisateurDtos {

    private UtilisateurDtos() {
    }

    public record UtilisateurResponse(long id, String username, String nomComplet, Role role, boolean actif,
            Long emplacementId, String emplacementNom) {
        static UtilisateurResponse of(AppUser u) {
            return new UtilisateurResponse(u.getId(), u.getUsername(), u.getNomComplet(), u.getRole(), u.isActif(),
                    u.getEmplacement() == null ? null : u.getEmplacement().getId(),
                    u.getEmplacement() == null ? null : u.getEmplacement().getNom());
        }
    }

    public record CreerUtilisateurRequest(
            @NotNull @Pattern(regexp = "^[a-z0-9._-]{3,50}$",
                    message = "3 à 50 caractères : lettres minuscules, chiffres, point, tiret, souligné") String username,
            @NotBlank @Size(max = 120) String nomComplet,
            @NotNull Role role,
            @NotBlank @Size(min = 8, max = 100, message = "8 caractères minimum") String motDePasse,
            Long emplacementId) {
    }

    /** {@code emplacementId} : la pharmacie satellite, requise pour le rôle SATELLITE et ignorée sinon. */
    public record ModifierUtilisateurRequest(
            @NotBlank @Size(max = 120) String nomComplet,
            @NotNull Role role,
            boolean actif,
            Long emplacementId) {
    }

    public record MotDePasseRequest(
            @NotBlank @Size(min = 8, max = 100, message = "8 caractères minimum") String motDePasse) {
    }
}
