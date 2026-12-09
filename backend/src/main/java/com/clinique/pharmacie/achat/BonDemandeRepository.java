package com.clinique.pharmacie.achat;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface BonDemandeRepository extends JpaRepository<BonDemande, Long> {

    boolean existsByNumero(String numero);

    boolean existsByNumeroAndIdNot(String numero, Long id);

    /** Verrouille le bon jusqu'à la fin de la transaction : deux réceptions sur le même bon passent l'une après l'autre. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from BonDemande b where b.id = :id")
    Optional<BonDemande> findVerrouilleById(@Param("id") long id);

    @Query("""
            select distinct b from BonDemande b
            left join fetch b.fournisseur
            left join fetch b.creePar
            left join fetch b.lignes l
            left join fetch l.produit
            where b.id = :id""")
    Optional<BonDemande> findDetailById(@Param("id") long id);
}
