package com.clinique.pharmacie.etablissement;

import com.clinique.pharmacie.etablissement.EtablissementService.EtablissementRequest;
import com.clinique.pharmacie.etablissement.EtablissementService.EtablissementResponse;
import jakarta.validation.Valid;
import java.io.IOException;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Lecture publique (écran de connexion), modification réservée à l'administrateur. */
@RestController
@RequestMapping("/api/etablissement")
class EtablissementController {

    private final EtablissementService service;

    EtablissementController(EtablissementService service) {
        this.service = service;
    }

    @GetMapping
    EtablissementResponse lire() {
        return service.lire();
    }

    @PutMapping
    @PreAuthorize("hasRole('ADMIN')")
    EtablissementResponse modifier(@Valid @RequestBody EtablissementRequest req) {
        return service.modifier(req);
    }

    /** Le client ajoute {@code ?v=<logoVersion>} pour ne pas garder une ancienne image en cache. */
    @GetMapping("/logo")
    ResponseEntity<byte[]> logo() {
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_PNG)
                .cacheControl(CacheControl.noCache())
                .body(service.logo());
    }

    @PutMapping("/logo")
    @PreAuthorize("hasRole('ADMIN')")
    EtablissementResponse changerLogo(@RequestParam("fichier") MultipartFile fichier) throws IOException {
        return service.changerLogo(fichier.getBytes());
    }
}
