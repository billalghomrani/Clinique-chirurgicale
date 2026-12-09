package com.clinique.pharmacie.stock;

import java.util.List;

import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.stock.StockDtos.MouvementResponse;
import com.clinique.pharmacie.stock.StockDtos.StockLotResponse;
import com.clinique.pharmacie.stock.StockDtos.StockProduitResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Consultation du stock et des mouvements : ouverte à tout utilisateur connecté. */
@RestController
class StockController {

    private final StockLectures lectures;

    StockController(StockLectures lectures) {
        this.lectures = lectures;
    }

    @GetMapping("/api/stock")
    PageResponse<StockProduitResponse> situation(@RequestParam(required = false) String q,
            @RequestParam(required = false) Long categorieId, @RequestParam(required = false) Boolean sousSeuil,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return lectures.situation(q, categorieId, sousSeuil, page, size);
    }

    @GetMapping("/api/stock/produits/{produitId}")
    List<StockLotResponse> detail(@PathVariable long produitId) {
        return lectures.detailProduit(produitId);
    }

    @GetMapping("/api/mouvements")
    PageResponse<MouvementResponse> mouvements(@RequestParam(required = false) Long produitId,
            @RequestParam(required = false) Long lotId, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return lectures.mouvements(produitId, lotId, null, page, size);
    }
}
