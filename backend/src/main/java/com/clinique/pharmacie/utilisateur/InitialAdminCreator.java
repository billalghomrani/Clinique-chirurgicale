package com.clinique.pharmacie.utilisateur;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Au premier démarrage (aucun utilisateur), crée le compte « admin » avec le mot de passe
 * fourni par {@code app.admin.initial-password} (variable APP_ADMIN_INITIAL_PASSWORD).
 */
@Component
class InitialAdminCreator implements ApplicationRunner {

    private final AppUserRepository repository;
    private final PasswordEncoder encoder;
    private final String motDePasseInitial;

    InitialAdminCreator(AppUserRepository repository, PasswordEncoder encoder,
            @Value("${app.admin.initial-password:}") String motDePasseInitial) {
        this.repository = repository;
        this.encoder = encoder;
        this.motDePasseInitial = motDePasseInitial;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (repository.count() > 0) {
            return;
        }
        if (motDePasseInitial.isBlank()) {
            throw new IllegalStateException("Aucun utilisateur en base : définir APP_ADMIN_INITIAL_PASSWORD "
                    + "(propriété app.admin.initial-password) pour créer le compte admin.");
        }
        repository.save(new AppUser("admin", "Administrateur", encoder.encode(motDePasseInitial), Role.ADMIN));
    }
}
