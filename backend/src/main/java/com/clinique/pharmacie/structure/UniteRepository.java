package com.clinique.pharmacie.structure;

import org.springframework.data.jpa.repository.JpaRepository;

public interface UniteRepository extends JpaRepository<Unite, Long> {

    boolean existsByServiceIdAndNomIgnoreCase(Long serviceId, String nom);

    boolean existsByServiceIdAndNomIgnoreCaseAndIdNot(Long serviceId, String nom, Long id);
}
