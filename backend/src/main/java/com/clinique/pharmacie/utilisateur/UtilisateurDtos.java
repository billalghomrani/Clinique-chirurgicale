package com.clinique.pharmacie.utilisateur;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Objets échangés par l'API des utilisateurs. */
public final class UtilisateurDtos {

    private UtilisateurDtos() {
    }

    public record UtilisateurResponse(long id, String username, String nomComplet, Role role, boolean actif) {
        static UtilisateurResponse of(AppUser u) {
            return new UtilisateurResponse(u.getId(), u.getUsername(), u.getNomComplet(), u.getRole(), u.isActif());
        }
    }

    public record CreerUtilisateurRequest(
            @NotNull @Pattern(regexp = "^[a-z0-9._-]{3,50}$",
                    message = "3 à 50 caractères : lettres minuscules, chiffres, point, tiret, souligné") String username,
            @NotBlank @Size(max = 120) String nomComplet,
            @NotNull Role role,
            @NotBlank @Size(min = 8, max = 100, message = "8 caractères minimum") String motDePasse) {
    }

    public record ModifierUtilisateurRequest(
            @NotBlank @Size(max = 120) String nomComplet,
            @NotNull Role role,
            boolean actif) {
    }

    public record MotDePasseRequest(
            @NotBlank @Size(min = 8, max = 100, message = "8 caractères minimum") String motDePasse) {
    }
}
