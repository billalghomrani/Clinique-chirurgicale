package com.clinique.pharmacie.tableau;

import java.time.LocalDate;

import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.tableau.TableauDtos.DispositionRequest;
import com.clinique.pharmacie.tableau.TableauDtos.DispositionResponse;
import com.clinique.pharmacie.tableau.TableauDtos.TableauResponse;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/tableau-de-bord")
class TableauController {

    private final TableauLectures lectures;
    private final DispositionService disposition;

    TableauController(TableauLectures lectures, DispositionService disposition) {
        this.lectures = lectures;
        this.disposition = disposition;
    }

    @GetMapping
    TableauResponse lire(@RequestParam(required = false) LocalDate du, @RequestParam(required = false) LocalDate au,
            @RequestParam(required = false) Long emplacementId) {
        return lectures.lire(du, au, emplacementId, CurrentUser.details());
    }

    @GetMapping("/disposition")
    DispositionResponse disposition() {
        return disposition.lire(CurrentUser.details());
    }

    @PutMapping("/disposition")
    DispositionResponse enregistrer(@Valid @RequestBody DispositionRequest req) {
        return disposition.enregistrer(req.blocs(), CurrentUser.details());
    }

    @DeleteMapping("/disposition")
    DispositionResponse reinitialiser() {
        return disposition.reinitialiser(CurrentUser.details());
    }
}
