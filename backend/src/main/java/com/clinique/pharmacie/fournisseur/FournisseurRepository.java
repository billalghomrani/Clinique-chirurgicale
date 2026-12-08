package com.clinique.pharmacie.fournisseur;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FournisseurRepository extends JpaRepository<Fournisseur, Long> {

    /** {@code q} vide = tous ; sinon le nom contient {@code q} (sans tenir compte de la casse). */
    @Query("select f from Fournisseur f where lower(f.nom) like lower(concat('%', :q, '%')) order by lower(f.nom)")
    List<Fournisseur> rechercher(@Param("q") String q);

    boolean existsByNomIgnoreCase(String nom);

    boolean existsByNomIgnoreCaseAndIdNot(String nom, Long id);
}
