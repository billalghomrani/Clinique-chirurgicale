package com.clinique.pharmacie.structure;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface EmplacementRepository extends JpaRepository<Emplacement, Long> {

    Optional<Emplacement> findFirstByType(EmplacementType type);

    Optional<Emplacement> findByUniteId(Long uniteId);

    List<Emplacement> findByUniteServiceId(Long serviceId);

    /** La pharmacie centrale (créée par la migration V1, toujours présente). */
    default Emplacement central() {
        return findFirstByType(EmplacementType.CENTRAL)
                .orElseThrow(() -> new IllegalStateException("Emplacement central absent"));
    }

    /** L'emplacement « En transit » (créé par la migration V10, toujours présent). */
    default Emplacement transit() {
        return findFirstByType(EmplacementType.TRANSIT)
                .orElseThrow(() -> new IllegalStateException("Emplacement En transit absent"));
    }

    /** L'emplacement « Quarantaine » (créé par la migration V14, toujours présent). */
    default Emplacement quarantaine() {
        return findFirstByType(EmplacementType.QUARANTAINE)
                .orElseThrow(() -> new IllegalStateException("Emplacement Quarantaine absent"));
    }
}
