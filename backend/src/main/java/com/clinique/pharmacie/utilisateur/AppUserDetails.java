package com.clinique.pharmacie.utilisateur;

import java.util.Collection;
import java.util.List;

import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

/** Utilisateur connecté, conservé dans la session. */
public final class AppUserDetails implements UserDetails {

    private final long id;
    private final String username;
    private final String nomComplet;
    private final String password;
    private final Role role;
    private final boolean actif;
    private final Long emplacementId;
    private final String emplacementNom;

    public AppUserDetails(AppUser u) {
        this.id = u.getId();
        this.username = u.getUsername();
        this.nomComplet = u.getNomComplet();
        this.password = u.getPasswordHash();
        this.role = u.getRole();
        this.actif = u.isActif();
        this.emplacementId = u.getEmplacement() == null ? null : u.getEmplacement().getId();
        this.emplacementNom = u.getEmplacement() == null ? null : u.getEmplacement().getNom();
    }

    public long id() {
        return id;
    }

    public String nomComplet() {
        return nomComplet;
    }

    public Role role() {
        return role;
    }

    /** La pharmacie satellite du compte, ou null pour un compte de la pharmacie centrale. */
    public Long emplacementId() {
        return emplacementId;
    }

    public String emplacementNom() {
        return emplacementNom;
    }

    public boolean estSatellite() {
        return role == Role.SATELLITE;
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority("ROLE_" + role.name()));
    }

    @Override
    public String getPassword() {
        return password;
    }

    @Override
    public String getUsername() {
        return username;
    }

    @Override
    public boolean isEnabled() {
        return actif;
    }
}
