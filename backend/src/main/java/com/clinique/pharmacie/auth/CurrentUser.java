package com.clinique.pharmacie.auth;

import com.clinique.pharmacie.utilisateur.AppUserDetails;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

/** Accès à l'utilisateur connecté (pour tracer qui a fait chaque opération). */
public final class CurrentUser {

    private CurrentUser() {
    }

    public static long id() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AppUserDetails details) {
            return details.id();
        }
        throw new IllegalStateException("Aucun utilisateur connecté");
    }
}
