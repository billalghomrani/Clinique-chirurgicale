package com.clinique.pharmacie.stock;

import java.util.List;

import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.stock.StockDtos.LotEmplacementResponse;
import com.clinique.pharmacie.stock.StockDtos.MouvementResponse;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * « Ma pharmacie » d'un compte de pharmacie satellite : la pharmacie est toujours celle du compte
 * connecté, jamais un paramètre de la requête.
 */
@RestController
@RequestMapping("/api/ma-pharmacie")
@PreAuthorize("hasRole('SATELLITE')")
class MaPharmacieController {

    private final StockLectures lectures;

    MaPharmacieController(StockLectures lectures) {
        this.lectures = lectures;
    }

    @GetMapping("/stock")
    List<LotEmplacementResponse> stock() {
        return lectures.stockEmplacement(CurrentUser.details().emplacementId());
    }

    @GetMapping("/mouvements")
    PageResponse<MouvementResponse> mouvements(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return lectures.mouvements(null, null, CurrentUser.details().emplacementId(), page, size);
    }
}
