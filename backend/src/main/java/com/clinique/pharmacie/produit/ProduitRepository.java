package com.clinique.pharmacie.produit;

import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ProduitRepository extends JpaRepository<Produit, Long> {

    boolean existsByCode(String code);

    boolean existsByCodeAndIdNot(String code, Long id);

    /**
     * {@code q} vide = tous ; sinon code ou nom contenant {@code q}, ou code fabricant exactement égal
     * à {@code cleFabricant} (forme normalisée de {@code q}).
     */
    @EntityGraph(attributePaths = "categorie")
    @Query(value = """
            select p from Produit p
            where (:q = '' or lower(p.code) like lower(concat('%', :q, '%'))
                   or lower(p.nom) like lower(concat('%', :q, '%'))
                   or exists (select 1 from CodeFabricant c where c.produit = p and c.code = :cleFabricant))
              and (:categorieId is null or p.categorie.id = :categorieId)
              and (:actif is null or p.actif = :actif)
            order by lower(p.nom), p.id""",
            countQuery = """
            select count(p) from Produit p
            where (:q = '' or lower(p.code) like lower(concat('%', :q, '%'))
                   or lower(p.nom) like lower(concat('%', :q, '%'))
                   or exists (select 1 from CodeFabricant c where c.produit = p and c.code = :cleFabricant))
              and (:categorieId is null or p.categorie.id = :categorieId)
              and (:actif is null or p.actif = :actif)""")
    Page<Produit> rechercher(@Param("q") String q, @Param("cleFabricant") String cleFabricant,
            @Param("categorieId") Long categorieId, @Param("actif") Boolean actif, Pageable pageable);

    /** Plus grand numéro des codes de la forme P + 5 chiffres, ou null. */
    @Query(value = "select max(cast(substring(code from 2) as integer)) from produit where code ~ '^P[0-9]{5}$'",
            nativeQuery = true)
    Integer maxNumeroCodeAuto();

    @EntityGraph(attributePaths = {"categorie", "codesFabricant"})
    Optional<Produit> findWithDetailsById(Long id);
}
