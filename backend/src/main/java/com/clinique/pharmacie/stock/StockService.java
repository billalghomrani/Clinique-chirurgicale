package com.clinique.pharmacie.stock;

import java.time.Clock;
import java.time.Instant;

import com.clinique.pharmacie.common.BusinessException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Seul point d'écriture du stock : chaque variation passe par un mouvement enregistré. */
@Service
public class StockService {

    private final StockRepository stock;
    private final MouvementRepository mouvements;
    private final Clock clock;

    StockService(StockRepository stock, MouvementRepository mouvements, Clock clock) {
        this.stock = stock;
        this.mouvements = mouvements;
        this.clock = clock;
    }

    @Transactional
    public Mouvement enregistrer(MouvementCommand cmd, long utilisateurId) {
        if (cmd.quantite() <= 0) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "QUANTITE_INVALIDE",
                    "La quantité doit être supérieure à zéro");
        }
        if (cmd.sourceId() != null && stock.decrementer(cmd.lotId(), cmd.sourceId(), cmd.quantite()) == 0) {
            throw new BusinessException(HttpStatus.CONFLICT, "STOCK_INSUFFISANT",
                    "Stock insuffisant pour ce lot dans l'emplacement d'origine");
        }
        if (cmd.destinationId() != null) {
            stock.incrementer(cmd.lotId(), cmd.destinationId(), cmd.quantite());
        }
        return mouvements.save(new Mouvement(cmd, utilisateurId, Instant.now(clock)));
    }
}
