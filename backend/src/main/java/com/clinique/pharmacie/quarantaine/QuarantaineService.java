package com.clinique.pharmacie.quarantaine;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.quarantaine.QuarantaineDtos.BlocageRequest;
import com.clinique.pharmacie.quarantaine.QuarantaineDtos.OperationRequest;
import com.clinique.pharmacie.stock.Lot;
import com.clinique.pharmacie.stock.LotRepository;
import com.clinique.pharmacie.stock.MouvementCommand;
import com.clinique.pharmacie.stock.MouvementType;
import com.clinique.pharmacie.stock.StockService;
import com.clinique.pharmacie.structure.EmplacementRepository;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Quarantaine et lots bloqués (cahier des charges §9, §12) : un produit isolé ou un lot bloqué n'est ni envoyé
 * aux pharmacies ni remis. Chaque isolement, libération, destruction, blocage ou déblocage est tracé (qui, quoi,
 * pourquoi) dans l'historique de la quarantaine et dans le journal d'audit.
 */
@Service
public class QuarantaineService {

    static final String DOCUMENT = "QUARANTAINE";

    private final JdbcClient jdbc;
    private final StockService stock;
    private final LotRepository lots;
    private final EmplacementRepository emplacements;
    private final AuditService audit;
    private final Clock clock;

    QuarantaineService(JdbcClient jdbc, StockService stock, LotRepository lots, EmplacementRepository emplacements,
            AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.stock = stock;
        this.lots = lots;
        this.emplacements = emplacements;
        this.audit = audit;
        this.clock = clock;
    }

    /** Trace une opération faite ailleurs (décision sur un retour) ; renvoie son identifiant. */
    @Transactional(propagation = Propagation.MANDATORY)
    public long journaliser(TypeOperation type, long lotId, int quantite, String motif, Long retourId,
            long utilisateurId) {
        return jdbc.sql("""
                        insert into operation_quarantaine (type, lot_id, quantite, motif, retour_id, utilisateur_id,
                                                           date_operation)
                        values (?, ?, ?, ?, ?, ?, ?) returning id""")
                .params(type.name(), lotId, quantite, motif, retourId, utilisateurId,
                        Timestamp.from(Instant.now(clock)))
                .query(Long.class).single();
    }

    /** Pharmacie centrale → quarantaine. */
    @Transactional
    public void isoler(OperationRequest req, long utilisateurId) {
        Lot lot = lot(req.lotId());
        operation(TypeOperation.ISOLEMENT, MouvementType.ISOLEMENT, lot, req, emplacements.central().getId(),
                emplacements.quarantaine().getId(), utilisateurId);
    }

    /** Quarantaine → pharmacie centrale, si le lot est utilisable (ni périmé, ni bloqué). */
    @Transactional
    public void liberer(OperationRequest req, long utilisateurId) {
        Lot lot = lot(req.lotId());
        if (lot.getDatePeremption().isBefore(LocalDate.now(clock))) {
            throw new BusinessException(HttpStatus.CONFLICT, "LOT_PERIME",
                    "Le lot " + lot.getNumero() + " est périmé : il ne peut qu'être détruit");
        }
        if (lot.isBloque()) {
            throw new BusinessException(HttpStatus.CONFLICT, "LOT_BLOQUE",
                    "Le lot " + lot.getNumero() + " est bloqué : débloquez-le avant de le libérer");
        }
        operation(TypeOperation.LIBERATION, MouvementType.LIBERATION, lot, req, emplacements.quarantaine().getId(),
                emplacements.central().getId(), utilisateurId);
    }

    /** Sortie définitive d'une quantité en quarantaine. */
    @Transactional
    public void detruire(OperationRequest req, long utilisateurId) {
        Lot lot = lot(req.lotId());
        operation(TypeOperation.DESTRUCTION, MouvementType.DESTRUCTION, lot, req, emplacements.quarantaine().getId(),
                null, utilisateurId);
    }

    @Transactional
    public void bloquer(long lotId, BlocageRequest req, long utilisateurId) {
        Lot lot = lot(lotId);
        if (lot.isBloque()) {
            throw new BusinessException(HttpStatus.CONFLICT, "LOT_DEJA_BLOQUE", "Ce lot est déjà bloqué");
        }
        String motif = req.motif().strip();
        lot.bloquer(motif, utilisateurId, Instant.now(clock));
        lots.saveAndFlush(lot);
        StringBuilder details = new StringBuilder(motif);
        if (Boolean.TRUE.equals(req.isolerStockCentral())) {
            long central = emplacements.central().getId();
            int quantite = jdbc.sql("select coalesce(sum(quantite), 0) from stock where lot_id = ? and emplacement_id = ?")
                    .params(lotId, central).query(Integer.class).single();
            if (quantite > 0) {
                operation(TypeOperation.ISOLEMENT, MouvementType.ISOLEMENT, lot,
                        new OperationRequest(lotId, quantite, "Lot bloqué : " + motif), central,
                        emplacements.quarantaine().getId(), utilisateurId);
                details.append(" ; ").append(quantite).append(" isolés en quarantaine");
            }
        }
        audit.journaliser(utilisateurId, "BLOCAGE_LOT", "LOT", lotId, reference(lot), details.toString());
    }

    @Transactional
    public void debloquer(long lotId, long utilisateurId) {
        Lot lot = lot(lotId);
        if (!lot.isBloque()) {
            throw new BusinessException(HttpStatus.CONFLICT, "LOT_NON_BLOQUE", "Ce lot n'est pas bloqué");
        }
        String ancien = lot.getMotifBlocage();
        lot.debloquer();
        lots.saveAndFlush(lot);
        audit.journaliser(utilisateurId, "DEBLOCAGE_LOT", "LOT", lotId, reference(lot),
                "Motif du blocage levé : " + ancien);
    }

    private void operation(TypeOperation type, MouvementType mouvement, Lot lot, OperationRequest req, Long source,
            Long destination, long utilisateurId) {
        String motif = req.motif().strip();
        long id = journaliser(type, lot.getId(), req.quantite(), motif, null, utilisateurId);
        stock.enregistrer(new MouvementCommand(mouvement, lot.getId(), req.quantite(), source, destination, DOCUMENT,
                id), utilisateurId);
        audit.journaliser(utilisateurId, type.name() + "_LOT", "LOT", lot.getId(), reference(lot),
                req.quantite() + " : " + motif);
    }

    private Lot lot(long id) {
        return lots.findWithProduitById(id).orElseThrow(() -> new NotFoundException("LOT_INTROUVABLE", "Lot introuvable"));
    }

    private static String reference(Lot lot) {
        String r = lot.getProduit().getNom() + " lot " + lot.getNumero();
        return r.length() > 60 ? r.substring(0, 60) : r;
    }
}
