package com.clinique.pharmacie.categorie;

import java.net.URI;
import java.util.List;

import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Catégories de produits : lecture pour tous, modification par l'administrateur. */
@RestController
@RequestMapping("/api/categories")
class CategorieController {

    record CategorieRequest(@NotBlank @Size(max = 100) String nom, Boolean actif) {
    }

    record CategorieResponse(long id, String nom, boolean actif) {
        static CategorieResponse of(Categorie c) {
            return new CategorieResponse(c.getId(), c.getNom(), c.isActif());
        }
    }

    private final CategorieRepository repository;

    CategorieController(CategorieRepository repository) {
        this.repository = repository;
    }

    @GetMapping
    @Transactional(readOnly = true)
    List<CategorieResponse> lister() {
        return repository.findAllByOrderByNomAsc().stream().map(CategorieResponse::of).toList();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional
    ResponseEntity<CategorieResponse> creer(@Valid @RequestBody CategorieRequest req) {
        String nom = req.nom().trim();
        if (repository.existsByNomIgnoreCase(nom)) {
            throw categorieExiste();
        }
        Categorie c = repository.save(new Categorie(nom));
        return ResponseEntity.created(URI.create("/api/categories/" + c.getId())).body(CategorieResponse.of(c));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional
    CategorieResponse modifier(@PathVariable long id, @Valid @RequestBody CategorieRequest req) {
        Categorie c = repository.findById(id)
                .orElseThrow(() -> new NotFoundException("CATEGORIE_INTROUVABLE", "Catégorie introuvable"));
        String nom = req.nom().trim();
        if (repository.existsByNomIgnoreCaseAndIdNot(nom, id)) {
            throw categorieExiste();
        }
        c.setNom(nom);
        if (req.actif() != null) {
            c.setActif(req.actif());
        }
        return CategorieResponse.of(c);
    }

    private static BusinessException categorieExiste() {
        return new BusinessException(HttpStatus.CONFLICT, "CATEGORIE_EXISTE", "Une catégorie porte déjà ce nom");
    }
}
