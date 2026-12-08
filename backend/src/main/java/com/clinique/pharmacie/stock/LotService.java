package com.clinique.pharmacie.stock;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.Locale;

import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.produit.Produit;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class LotService {

    public static final int NUMERO_MAX = 40;

    private final LotRepository lots;
    private final StockRepository stock;

    LotService(LotRepository lots, StockRepository stock) {
        this.lots = lots;
        this.stock = stock;
    }

    /** Numéro de lot tel qu'enregistré : sans espaces autour, en majuscules. */
    public static String normaliserNumero(String numero) {
        return numero == null ? null : numero.strip().toUpperCase(Locale.ROOT);
    }

    /**
     * Lot existant (même produit, même numéro) ou nouveau lot. Pour un lot existant, la date doit
     * concorder et le prix devient la moyenne pondérée du stock restant et de la quantité reçue.
     */
    @Transactional
    public Lot trouverOuCreer(Produit produit, String numero, LocalDate peremption, BigDecimal prixUnitaire,
            int quantiteRecue) {
        String n = normaliserNumero(numero);
        if (n == null || n.isEmpty() || n.length() > NUMERO_MAX) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "LOT_NUMERO_INVALIDE",
                    "Numéro de lot vide ou trop long");
        }
        BigDecimal prix = prixUnitaire.setScale(4, RoundingMode.HALF_UP);
        var existant = lots.findByProduitIdAndNumero(produit.getId(), n);
        if (existant.isEmpty()) {
            return lots.save(new Lot(produit, n, peremption, prix));
        }
        Lot lot = existant.get();
        if (!lot.getDatePeremption().equals(peremption)) {
            throw new BusinessException(HttpStatus.CONFLICT, "LOT_PEREMPTION_INCOHERENTE",
                    "Le lot " + n + " existe déjà avec la péremption " + lot.getDatePeremption());
        }
        int enStock = stock.quantiteTotaleLot(lot.getId());
        if (enStock == 0) {
            lot.setPrixAchatUnitaire(prix);
        } else {
            BigDecimal total = lot.getPrixAchatUnitaire().multiply(BigDecimal.valueOf(enStock))
                    .add(prix.multiply(BigDecimal.valueOf(quantiteRecue)));
            lot.setPrixAchatUnitaire(total.divide(BigDecimal.valueOf((long) enStock + quantiteRecue), 4,
                    RoundingMode.HALF_UP));
        }
        return lot;
    }
}
