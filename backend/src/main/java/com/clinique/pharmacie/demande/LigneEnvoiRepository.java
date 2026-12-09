package com.clinique.pharmacie.demande;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface LigneEnvoiRepository extends JpaRepository<LigneEnvoi, Long> {

    /**
     * Les lots envoyés d'une demande, relus en base (et non par la collection de la demande, qui peut être
     * déjà chargée, donc périmée, dans la transaction qui vient d'en ajouter).
     */
    @Query("""
            select e from LigneEnvoi e
            join fetch e.lot
            join fetch e.ligneDemande ld
            join fetch ld.produit
            left join fetch e.traitePar
            where e.demande.id = :demande
            order by e.id""")
    List<LigneEnvoi> findDetailByDemandeId(@Param("demande") long demandeId);
}
