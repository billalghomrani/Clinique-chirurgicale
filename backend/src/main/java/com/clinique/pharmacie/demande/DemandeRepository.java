package com.clinique.pharmacie.demande;

import java.util.Optional;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DemandeRepository extends JpaRepository<Demande, Long> {

    /**
     * Verrouille la demande jusqu'à la fin de la transaction : deux changements de statut simultanés (double clic,
     * deux préparateurs) passent l'un après l'autre et le second voit le statut laissé par le premier.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select d from Demande d where d.id = :id")
    Optional<Demande> findVerrouilleById(@Param("id") long id);

    @Query("""
            select distinct d from Demande d
            join fetch d.emplacement
            join fetch d.creePar
            left join fetch d.lignes l
            left join fetch l.produit
            where d.id = :id""")
    Optional<Demande> findDetailById(@Param("id") long id);
}
