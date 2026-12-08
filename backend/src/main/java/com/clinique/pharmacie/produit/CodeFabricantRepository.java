package com.clinique.pharmacie.produit;

import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CodeFabricantRepository extends JpaRepository<CodeFabricant, Long> {

    @EntityGraph(attributePaths = "produit")
    Optional<CodeFabricant> findByCode(String code);

    boolean existsByCode(String code);
}
