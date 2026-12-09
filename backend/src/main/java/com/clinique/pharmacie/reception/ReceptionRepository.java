package com.clinique.pharmacie.reception;

import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

interface ReceptionRepository extends JpaRepository<Reception, Long> {

    @EntityGraph(attributePaths = {"fournisseur", "utilisateur", "bonDemande", "lignes", "lignes.produit", "lignes.lot"})
    Optional<Reception> findDetailById(Long id);
}
