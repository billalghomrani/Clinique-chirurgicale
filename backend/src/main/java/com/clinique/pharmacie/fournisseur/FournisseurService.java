package com.clinique.pharmacie.fournisseur;

import java.util.List;

import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class FournisseurService {

    public record FournisseurRequest(
            @NotBlank @Size(max = 200) String nom,
            @Size(max = 50) String telephone,
            @Size(max = 300) String adresse,
            @Size(max = 60) String registreCommerce,
            @Size(max = 2000) String notes,
            Boolean actif,
            @Min(0) @Max(365) Integer delaiHabituelJours) {
    }

    public record FournisseurResponse(long id, String nom, String telephone, String adresse,
            String registreCommerce, String notes, boolean actif, Integer delaiHabituelJours) {
        static FournisseurResponse of(Fournisseur f) {
            return new FournisseurResponse(f.getId(), f.getNom(), f.getTelephone(), f.getAdresse(),
                    f.getRegistreCommerce(), f.getNotes(), f.isActif(), f.getDelaiHabituelJours());
        }
    }

    private final FournisseurRepository repository;

    FournisseurService(FournisseurRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public List<FournisseurResponse> rechercher(String q, Boolean actif) {
        return repository.rechercher(q == null ? "" : q.trim()).stream()
                .filter(f -> actif == null || f.isActif() == actif)
                .map(FournisseurResponse::of)
                .toList();
    }

    @Transactional(readOnly = true)
    public FournisseurResponse detail(long id) {
        return repository.findById(id).map(FournisseurResponse::of)
                .orElseThrow(() -> new NotFoundException("FOURNISSEUR_INTROUVABLE", "Fournisseur introuvable"));
    }

    @Transactional
    public FournisseurResponse creer(FournisseurRequest req) {
        String nom = req.nom().trim();
        if (repository.existsByNomIgnoreCase(nom)) {
            throw fournisseurExiste();
        }
        Fournisseur f = new Fournisseur(nom);
        appliquer(f, nom, req);
        return FournisseurResponse.of(repository.save(f));
    }

    @Transactional
    public FournisseurResponse modifier(long id, FournisseurRequest req) {
        Fournisseur f = repository.findById(id)
                .orElseThrow(() -> new NotFoundException("FOURNISSEUR_INTROUVABLE", "Fournisseur introuvable"));
        String nom = req.nom().trim();
        if (repository.existsByNomIgnoreCaseAndIdNot(nom, id)) {
            throw fournisseurExiste();
        }
        appliquer(f, nom, req);
        return FournisseurResponse.of(f);
    }

    private static void appliquer(Fournisseur f, String nom, FournisseurRequest req) {
        f.modifier(nom, vide(req.telephone()), vide(req.adresse()), vide(req.registreCommerce()), vide(req.notes()));
        if (req.actif() != null) {
            f.setActif(req.actif());
        }
        f.setDelaiHabituelJours(req.delaiHabituelJours());
    }

    private static String vide(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static BusinessException fournisseurExiste() {
        return new BusinessException(HttpStatus.CONFLICT, "FOURNISSEUR_EXISTE", "Un fournisseur porte déjà ce nom");
    }
}
