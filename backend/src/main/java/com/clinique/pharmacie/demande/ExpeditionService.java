package com.clinique.pharmacie.demande;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.demande.DemandeDtos.DemandeResponse;
import com.clinique.pharmacie.demande.DemandeDtos.ExpedierRequest;
import com.clinique.pharmacie.demande.DemandeDtos.LigneExpeditionRequest;
import com.clinique.pharmacie.stock.Lot;
import com.clinique.pharmacie.stock.LotRepository;
import com.clinique.pharmacie.stock.MouvementCommand;
import com.clinique.pharmacie.stock.MouvementType;
import com.clinique.pharmacie.stock.StockService;
import com.clinique.pharmacie.structure.EmplacementRepository;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import com.clinique.pharmacie.utilisateur.AppUserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * « Confirmer l'envoi » (conception §7.4–7.5) : les lots préparés quittent la pharmacie centrale pour
 * « En transit ». Tout est vérifié avant la première écriture : une demande refusée ne laisse aucune trace.
 */
@Service
public class ExpeditionService {

    private final DemandeService demandes;
    private final DemandeRepository repository;
    private final LigneEnvoiRepository envois;
    private final LotRepository lots;
    private final StockService stock;
    private final EmplacementRepository emplacements;
    private final AppUserRepository utilisateurs;
    private final JdbcClient jdbc;
    private final Clock clock;

    ExpeditionService(DemandeService demandes, DemandeRepository repository, LigneEnvoiRepository envois,
            LotRepository lots, StockService stock, EmplacementRepository emplacements,
            AppUserRepository utilisateurs, JdbcClient jdbc, Clock clock) {
        this.demandes = demandes;
        this.repository = repository;
        this.envois = envois;
        this.lots = lots;
        this.stock = stock;
        this.emplacements = emplacements;
        this.utilisateurs = utilisateurs;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Transactional
    public DemandeResponse expedier(long id, ExpedierRequest req, AppUserDetails u) {
        Demande d = demandes.verrouillerVisible(id, u);
        DemandeService.exigerStatut(d, StatutDemande.VALIDEE);
        long central = emplacements.central().getId();
        long transit = emplacements.transit().getId();

        // 1. Vérifications, sans rien écrire.
        Map<Long, LigneDemande> lignes = d.getLignes().stream()
                .collect(Collectors.toMap(LigneDemande::getId, Function.identity()));
        Map<Long, Lot> lotsParId = lots.findAllWithProduitByIdIn(
                        req.lignes().stream().map(LigneExpeditionRequest::lotId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(Lot::getId, Function.identity()));
        LocalDate aujourdhui = LocalDate.now(clock);
        Set<List<Long>> paires = new HashSet<>();
        Map<Long, Long> parLigne = new HashMap<>();
        Map<Long, Long> parLot = new HashMap<>();
        for (LigneExpeditionRequest l : req.lignes()) {
            LigneDemande ligne = lignes.get(l.ligneDemandeId());
            if (ligne == null) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "LIGNE_INCONNUE",
                        "Cette ligne ne fait pas partie de la demande " + d.getNumero());
            }
            Lot lot = lotsParId.get(l.lotId());
            if (lot == null) {
                throw new NotFoundException("LOT_INTROUVABLE", "Lot introuvable");
            }
            if (!lot.getProduit().getId().equals(ligne.getProduit().getId())) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "LOT_AUTRE_PRODUIT",
                        "Le lot " + lot.getNumero() + " n'est pas un lot de " + ligne.getProduit().getNom());
            }
            if (lot.getDatePeremption().isBefore(aujourdhui)) {
                throw new BusinessException(HttpStatus.CONFLICT, "LOT_PERIME",
                        "Le lot " + lot.getNumero() + " de " + ligne.getProduit().getNom() + " est périmé");
            }
            if (!paires.add(List.of(ligne.getId(), lot.getId()))) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "LIGNES_EN_DOUBLE",
                        "Le lot " + lot.getNumero() + " apparaît plusieurs fois");
            }
            parLigne.merge(ligne.getId(), (long) l.quantite(), Long::sum);
            parLot.merge(lot.getId(), (long) l.quantite(), Long::sum);
        }
        for (LigneDemande ligne : d.getLignes()) {
            long prepare = parLigne.getOrDefault(ligne.getId(), 0L);
            if (prepare > ligne.getQuantiteAccordee()) {
                throw new BusinessException(HttpStatus.CONFLICT, "PREPARATION_DEPASSE_ACCORDE",
                        "La préparation de " + ligne.getProduit().getNom() + " dépasse la quantité accordée");
            }
        }
        Map<Long, Integer> enCentrale = stockCentral(parLot.keySet(), central);
        parLot.forEach((lotId, quantite) -> {
            if (quantite > enCentrale.getOrDefault(lotId, 0)) {
                throw new BusinessException(HttpStatus.CONFLICT, "STOCK_INSUFFISANT",
                        "Stock insuffisant à la pharmacie centrale pour le lot " + lotsParId.get(lotId).getNumero());
            }
        });

        // 2. Écritures.
        for (LigneDemande ligne : d.getLignes()) {
            int prepare = parLigne.getOrDefault(ligne.getId(), 0L).intValue();
            if (prepare < ligne.getQuantiteAccordee()) {
                ligne.ajusterAuPrepare(prepare);
            }
        }
        for (LigneExpeditionRequest l : req.lignes()) {
            Lot lot = lotsParId.get(l.lotId());
            envois.save(new LigneEnvoi(d, lignes.get(l.ligneDemandeId()), lot, l.quantite()));
            stock.enregistrer(new MouvementCommand(MouvementType.ENVOI, lot.getId(), l.quantite(), central, transit,
                    "DEMANDE", d.getId()), u.id());
        }
        d.expedier(utilisateurs.getReferenceById(u.id()), Instant.now(clock));
        repository.flush();
        return demandes.detail(id, u);
    }

    private Map<Long, Integer> stockCentral(Set<Long> lotIds, long central) {
        Map<Long, Integer> resultat = new HashMap<>();
        jdbc.sql("select lot_id, quantite from stock where emplacement_id = :central and lot_id in (:lots)")
                .param("central", central)
                .param("lots", lotIds)
                .query(rs -> {
                    resultat.put(rs.getLong("lot_id"), rs.getInt("quantite"));
                });
        return resultat;
    }
}
