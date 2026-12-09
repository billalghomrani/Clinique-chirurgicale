package com.clinique.pharmacie.fournisseur;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface TarifIndicatifRepository extends JpaRepository<TarifIndicatif, Long> {

    Optional<TarifIndicatif> findByFournisseurIdAndProduitId(long fournisseurId, long produitId);

    @Modifying
    @Query("delete from TarifIndicatif t where t.fournisseurId = :fournisseurId and t.produitId = :produitId")
    void supprimer(@Param("fournisseurId") long fournisseurId, @Param("produitId") long produitId);
}
