package com.clinique.pharmacie.tableau;

import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.tableau.AlerteDtos.AlertesResponse;
import com.clinique.pharmacie.tableau.AlerteDtos.TypeAlerte;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AlerteController {

    private final AlerteLectures lectures;
    private final ParametresAlerte parametres;

    AlerteController(AlerteLectures lectures, ParametresAlerte parametres) {
        this.lectures = lectures;
        this.parametres = parametres;
    }

    @GetMapping("/api/alertes")
    AlertesResponse lister(@RequestParam(required = false) Long emplacementId,
            @RequestParam(required = false) TypeAlerte type) {
        return lectures.lister(emplacementId, type, CurrentUser.details());
    }

    @GetMapping("/api/parametres/alertes")
    ParametresAlerte.Valeurs parametres() {
        return parametres.lire();
    }

    @PutMapping("/api/parametres/alertes")
    @PreAuthorize("hasRole('ADMIN')")
    ParametresAlerte.Valeurs modifier(@Valid @RequestBody ParametresAlerte.Valeurs valeurs) {
        return parametres.modifier(valeurs, CurrentUser.id());
    }
}
