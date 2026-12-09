package com.clinique.pharmacie.auth;

import com.clinique.pharmacie.utilisateur.AppUserDetails;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

/** Accès à l'utilisateur connecté (pour tracer qui a fait chaque opération). */
public final class CurrentUser {

    private CurrentUser() {
    }

    public static long id() {
        return details().id();
    }

    /** L'utilisateur connecté, avec son rôle et sa pharmacie satellite éventuelle. */
    public static AppUserDetails details() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AppUserDetails details) {
            return details;
        }
        throw new IllegalStateException("Aucun utilisateur connecté");
    }
}
