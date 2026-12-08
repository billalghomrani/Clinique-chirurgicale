package com.clinique.pharmacie.produit;

import java.net.URI;

import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.produit.ProduitDtos.CodeFabricantResponse;
import com.clinique.pharmacie.produit.ProduitDtos.CodeRequest;
import com.clinique.pharmacie.produit.ProduitDtos.CodeSuivantResponse;
import com.clinique.pharmacie.produit.ProduitDtos.ProduitRequest;
import com.clinique.pharmacie.produit.ProduitDtos.ProduitResponse;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/produits")
class ProduitController {

    private static final String ECRITURE = "hasAnyRole('PHARMACIEN', 'PREPARATEUR')";

    private final ProduitService service;

    ProduitController(ProduitService service) {
        this.service = service;
    }

    @GetMapping
    PageResponse<ProduitResponse> rechercher(@RequestParam(required = false) String q,
            @RequestParam(required = false) Long categorieId, @RequestParam(required = false) Boolean actif,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return service.rechercher(q, categorieId, actif, page, size);
    }

    @GetMapping("/code-suivant")
    CodeSuivantResponse codeSuivant() {
        return new CodeSuivantResponse(service.codeSuivant());
    }

    @GetMapping("/{id}")
    ProduitResponse obtenir(@PathVariable long id) {
        return service.obtenir(id);
    }

    @PostMapping
    @PreAuthorize(ECRITURE)
    ResponseEntity<ProduitResponse> creer(@Valid @RequestBody ProduitRequest req) {
        ProduitResponse cree = service.creer(req);
        return ResponseEntity.created(URI.create("/api/produits/" + cree.id())).body(cree);
    }

    @PutMapping("/{id}")
    @PreAuthorize(ECRITURE)
    ProduitResponse modifier(@PathVariable long id, @Valid @RequestBody ProduitRequest req) {
        return service.modifier(id, req);
    }

    @PostMapping("/{id}/codes-fabricant")
    @PreAuthorize(ECRITURE)
    ResponseEntity<CodeFabricantResponse> ajouterCode(@PathVariable long id, @Valid @RequestBody CodeRequest req) {
        CodeFabricantResponse cree = service.ajouterCodeFabricant(id, req.code());
        return ResponseEntity.created(URI.create("/api/produits/" + id)).body(cree);
    }

    @DeleteMapping("/{id}/codes-fabricant/{codeId}")
    @PreAuthorize(ECRITURE)
    ResponseEntity<Void> supprimerCode(@PathVariable long id, @PathVariable long codeId) {
        service.supprimerCodeFabricant(id, codeId);
        return ResponseEntity.noContent().build();
    }
}
