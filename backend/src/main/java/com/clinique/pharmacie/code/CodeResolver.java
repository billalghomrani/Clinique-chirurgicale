package com.clinique.pharmacie.code;

import com.clinique.pharmacie.produit.CodeFabricant;
import com.clinique.pharmacie.produit.CodeFabricantRepository;
import com.clinique.pharmacie.produit.Produit;
import com.clinique.pharmacie.produit.ProduitDtos.ProduitResume;
import com.clinique.pharmacie.stock.Lot;
import com.clinique.pharmacie.stock.LotRepository;
import com.clinique.pharmacie.stock.LotService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Décode un code-barres puis retrouve le produit et, si possible, le lot correspondants. */
@Service
public class CodeResolver {

    private final CodeFabricantRepository codes;
    private final LotRepository lots;

    CodeResolver(CodeFabricantRepository codes, LotRepository lots) {
        this.codes = codes;
        this.lots = lots;
    }

    @Transactional(readOnly = true)
    public DecodageResponse resoudre(String valeur) {
        DecodedBarcode d = BarcodeDecoder.decode(valeur);
        if (d.type() == BarcodeType.INTERNE) {
            return lots.findWithProduitById(d.lotIdInterne())
                    .map(lot -> new DecodageResponse(d.type(), d.valeurBrute(), null,
                            ProduitResume.of(lot.getProduit()), lot.getNumero(), lot.getDatePeremption(), null,
                            lot.getId(), true))
                    .orElseGet(() -> new DecodageResponse(BarcodeType.INVALIDE, d.valeurBrute(), null, null, null,
                            null, null, null, false));
        }
        Produit produit = d.cleProduit() == null ? null
                : codes.findByCode(d.cleProduit()).map(CodeFabricant::getProduit).orElse(null);
        String numeroLot = LotService.normaliserNumero(d.numeroLot());
        Lot lot = produit == null || numeroLot == null || numeroLot.isEmpty() ? null
                : lots.findByProduitIdAndNumero(produit.getId(), numeroLot).orElse(null);
        return new DecodageResponse(d.type(), d.valeurBrute(), d.cleProduit(),
                produit == null ? null : ProduitResume.of(produit), numeroLot,
                d.datePeremption() != null || lot == null ? d.datePeremption() : lot.getDatePeremption(),
                d.numeroSerie(), lot == null ? null : lot.getId(), d.complet());
    }
}
