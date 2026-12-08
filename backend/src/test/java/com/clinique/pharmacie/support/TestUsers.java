package com.clinique.pharmacie.support;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;

import com.clinique.pharmacie.utilisateur.AppUser;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import com.clinique.pharmacie.utilisateur.AppUserRepository;
import com.clinique.pharmacie.utilisateur.Role;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Utilisateurs réels (en base) pour les tests MockMvc, un par rôle. */
@TestComponent
public class TestUsers {

    public static final String MOT_DE_PASSE = "motdepasse";

    private final AppUserRepository repository;
    private final PasswordEncoder encoder;

    public TestUsers(AppUserRepository repository, PasswordEncoder encoder) {
        this.repository = repository;
        this.encoder = encoder;
    }

    public RequestPostProcessor admin() {
        return user(details("admin", Role.ADMIN));
    }

    public RequestPostProcessor pharmacien() {
        return user(details("pharmacien", Role.PHARMACIEN));
    }

    public RequestPostProcessor preparateur() {
        return user(details("preparateur", Role.PREPARATEUR));
    }

    public RequestPostProcessor consultation() {
        return user(details("consultation", Role.CONSULTATION));
    }

    public AppUserDetails details(String username, Role role) {
        AppUser u = repository.findByUsername(username).orElseGet(() -> repository.save(
                new AppUser(username, "Test " + username, encoder.encode(MOT_DE_PASSE), role)));
        return new AppUserDetails(u);
    }
}
