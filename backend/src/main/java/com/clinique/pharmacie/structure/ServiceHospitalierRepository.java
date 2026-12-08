package com.clinique.pharmacie.structure;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface ServiceHospitalierRepository extends JpaRepository<ServiceHospitalier, Long> {

    List<ServiceHospitalier> findAllByOrderByNomAsc();

    boolean existsByNomIgnoreCase(String nom);

    boolean existsByNomIgnoreCaseAndIdNot(String nom, Long id);
}
