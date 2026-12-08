package com.clinique.pharmacie.utilisateur;

import java.net.URI;
import java.util.List;

import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.utilisateur.UtilisateurDtos.CreerUtilisateurRequest;
import com.clinique.pharmacie.utilisateur.UtilisateurDtos.ModifierUtilisateurRequest;
import com.clinique.pharmacie.utilisateur.UtilisateurDtos.MotDePasseRequest;
import com.clinique.pharmacie.utilisateur.UtilisateurDtos.UtilisateurResponse;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/utilisateurs")
@PreAuthorize("hasRole('ADMIN')")
class UtilisateurController {

    private final UtilisateurService service;

    UtilisateurController(UtilisateurService service) {
        this.service = service;
    }

    @GetMapping
    List<UtilisateurResponse> lister() {
        return service.lister();
    }

    @PostMapping
    ResponseEntity<UtilisateurResponse> creer(@Valid @RequestBody CreerUtilisateurRequest req) {
        UtilisateurResponse cree = service.creer(req);
        return ResponseEntity.created(URI.create("/api/utilisateurs/" + cree.id())).body(cree);
    }

    @PutMapping("/{id}")
    UtilisateurResponse modifier(@PathVariable long id, @Valid @RequestBody ModifierUtilisateurRequest req) {
        return service.modifier(id, req, CurrentUser.id());
    }

    @PutMapping("/{id}/mot-de-passe")
    ResponseEntity<Void> motDePasse(@PathVariable long id, @Valid @RequestBody MotDePasseRequest req) {
        service.changerMotDePasse(id, req.motDePasse());
        return ResponseEntity.noContent().build();
    }
}
