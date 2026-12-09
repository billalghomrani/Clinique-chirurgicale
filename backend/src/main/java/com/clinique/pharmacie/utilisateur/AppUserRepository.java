package com.clinique.pharmacie.utilisateur;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AppUserRepository extends JpaRepository<AppUser, Long> {

    Optional<AppUser> findByUsername(String username);

    /** Pour la connexion : la pharmacie du compte est lue d'emblée. */
    @EntityGraph(attributePaths = "emplacement")
    Optional<AppUser> findWithEmplacementByUsername(String username);

    boolean existsByUsername(String username);

    @EntityGraph(attributePaths = "emplacement")
    List<AppUser> findAllByOrderByUsernameAsc();
}
