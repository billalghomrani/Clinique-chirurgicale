package com.clinique.pharmacie.stock;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LotRepository extends JpaRepository<Lot, Long> {

    Optional<Lot> findByProduitIdAndNumero(Long produitId, String numero);

    @EntityGraph(attributePaths = "produit")
    Optional<Lot> findWithProduitById(Long id);

    @EntityGraph(attributePaths = "produit")
    List<Lot> findAllWithProduitByIdIn(Collection<Long> ids);
}
