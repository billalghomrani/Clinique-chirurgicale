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

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.demande.DemandeDtos.DemandeResponse;
import com.clinique.pharmacie.demande.DemandeDtos.EcartTraiteResponse;
import com.clinique.pharmacie.demande.DemandeDtos.TraiterEcartRequest;
import com.clinique.pharmacie.demande.DemandeDtos.ExpedierRequest;
import com.clinique.pharmacie.demande.DemandeDtos.LigneExpeditionRequest;
import com.clinique.pharmacie.demande.DemandeDtos.LigneReceptionEnvoiRequest;
import com.clinique.pharmacie.demande.DemandeDtos.ReceptionEnvoiRequest;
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
    private final AuditService audit;

    ExpeditionService(DemandeService demandes, DemandeRepository repository, LigneEnvoiRepository envois,
            LotRepository lots, StockService stock, EmplacementRepository emplacements,
            AppUserRepository utilisateurs, JdbcClient jdbc, Clock clock, AuditService audit) {
        this.demandes = demandes;
        this.repository = repository;
        this.envois = envois;
        this.lots = lots;
        this.stock = stock;
        this.emplacements = emplacements;
        this.utilisateurs = utilisateurs;
        this.jdbc = jdbc;
        this.clock = clock;
        this.audit = audit;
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
            if (lot.isBloque()) {
                throw new BusinessException(HttpStatus.CONFLICT, "LOT_BLOQUE",
                        "Le lot " + lot.getNumero() + " de " + ligne.getProduit().getNom() + " est bloqué");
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
        audit.journaliser(u.id(), "EXPEDITION_DEMANDE", DemandeService.DOCUMENT, id, d.getNumero(),
                req.lignes().stream()
                        .map(l -> lignes.get(l.ligneDemandeId()).getProduit().getNom() + " lot "
                                + lotsParId.get(l.lotId()).getNumero() + " × " + l.quantite())
                        .collect(Collectors.joining(" ; ")));
        return demandes.detail(id, u);
    }

    /**
     * Réception par la pharmacie satellite (conception §7.6) : chaque lot reçu passe de « En transit » à la
     * pharmacie ; ce qui manque reste « En transit » jusqu'au traitement de l'écart par le pharmacien.
     */
    @Transactional
    public DemandeResponse receptionner(long id, ReceptionEnvoiRequest req, AppUserDetails u) {
        Demande d = demandes.verrouillerVisible(id, u);
        DemandeService.exigerStatut(d, StatutDemande.EXPEDIEE);
        List<LigneEnvoi> lignes = envois.findDetailByDemandeId(id);
        Map<Long, LigneReceptionEnvoiRequest> parLigne = new HashMap<>();
        for (LigneReceptionEnvoiRequest l : req.lignes()) {
            if (parLigne.put(l.ligneEnvoiId(), l) != null) {
                throw lignesIncompletes();
            }
        }
        if (!parLigne.keySet().equals(lignes.stream().map(LigneEnvoi::getId).collect(Collectors.toSet()))) {
            throw lignesIncompletes();
        }

        // 1. Vérifications, sans rien écrire.
        for (LigneEnvoi e : lignes) {
            LigneReceptionEnvoiRequest l = parLigne.get(e.getId());
            String produit = e.getLigneDemande().getProduit().getNom();
            if (l.quantiteRecue() > e.getQuantiteEnvoyee()) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "QUANTITE_RECUE_TROP_GRANDE",
                        "Plus de " + produit + " (lot " + e.getLot().getNumero() + ") reçu que d'envoyé");
            }
            if (l.quantiteRecue() < e.getQuantiteEnvoyee()
                    && (l.motif() == null || (l.motif() == MotifReception.AUTRE && texte(l.motifTexte()) == null))) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "MOTIF_REQUIS",
                        "Indiquez pourquoi moins que l'envoyé est reçu pour " + produit);
            }
        }

        // 2. Écritures.
        long transit = emplacements.transit().getId();
        long pharmacie = d.getEmplacement().getId();
        boolean ecart = false;
        for (LigneEnvoi e : lignes) {
            LigneReceptionEnvoiRequest l = parLigne.get(e.getId());
            int recu = l.quantiteRecue();
            if (recu == e.getQuantiteEnvoyee()) {
                e.recevoir(recu, null, null);
            } else {
                e.recevoir(recu, l.motif(), texte(l.motifTexte()));
                ecart = true;
            }
            if (recu > 0) {
                stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION_ENVOI, e.getLot().getId(), recu,
                        transit, pharmacie, "DEMANDE", d.getId()), u.id());
            }
        }
        d.recevoir(utilisateurs.getReferenceById(u.id()), Instant.now(clock), ecart);
        repository.flush();
        audit.journaliser(u.id(), "RECEPTION_DEMANDE", DemandeService.DOCUMENT, id, d.getNumero(),
                lignes.stream()
                        .map(e -> e.getLigneDemande().getProduit().getNom() + " lot " + e.getLot().getNumero()
                                + " : envoyé " + e.getQuantiteEnvoyee() + ", reçu " + e.getQuantiteRecue()
                                + (e.getMotif() == null ? ""
                                        : " (" + e.getMotif() + (e.getMotifTexte() == null ? "" : " – "
                                                + e.getMotifTexte()) + ")"))
                        .collect(Collectors.joining(" ; ")));
        return demandes.detail(id, u);
    }

    /**
     * Règlement d'un écart par le pharmacien (conception §7.7) : la quantité manquante quitte « En transit »,
     * vers la pharmacie centrale ou en perte. La demande est clôturée quand plus aucun écart n'attend.
     */
    @Transactional
    public EcartTraiteResponse traiterEcart(long ligneEnvoiId, TraiterEcartRequest req, AppUserDetails u) {
        Long demandeId = jdbc.sql("select demande_id from ligne_envoi where id = ?").param(ligneEnvoiId)
                .query(Long.class).optional()
                .orElseThrow(() -> new NotFoundException("ECART_INEXISTANT", "Écart introuvable"));
        // La demande est verrouillée avant de lire la ligne : deux traitements simultanés passent l'un après l'autre.
        Demande d = demandes.verrouillerVisible(demandeId, u);
        LigneEnvoi e = envois.findById(ligneEnvoiId).orElseThrow();
        if (e.getQuantiteRecue() == null || e.getQuantiteRecue() >= e.getQuantiteEnvoyee()) {
            throw new BusinessException(HttpStatus.CONFLICT, "ECART_INEXISTANT", "Ce lot a été reçu sans écart");
        }
        if (e.getTraitement() != null) {
            throw new BusinessException(HttpStatus.CONFLICT, "ECART_DEJA_TRAITE", "Cet écart a déjà été traité");
        }
        String motif = texte(req.motif());
        if (req.traitement() == TraitementEcart.PERTE && motif == null) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "MOTIF_REQUIS", "Indiquez la raison de la perte");
        }
        int ecart = e.getQuantiteEnvoyee() - e.getQuantiteRecue();
        long transit = emplacements.transit().getId();
        MouvementCommand mouvement = req.traitement() == TraitementEcart.RETOUR_CENTRAL
                ? new MouvementCommand(MouvementType.RETOUR_TRANSIT, e.getLot().getId(), ecart, transit,
                        emplacements.central().getId(), "DEMANDE", d.getId())
                : new MouvementCommand(MouvementType.PERTE_TRANSIT, e.getLot().getId(), ecart, transit, null,
                        "DEMANDE", d.getId());
        stock.enregistrer(mouvement, u.id());
        Instant maintenant = Instant.now(clock);
        e.traiter(req.traitement(), motif, utilisateurs.getReferenceById(u.id()), maintenant);
        audit.journaliser(u.id(), "TRAITEMENT_ECART", DemandeService.DOCUMENT, d.getId(), d.getNumero(),
                e.getLigneDemande().getProduit().getNom() + " lot " + e.getLot().getNumero() + " : " + ecart
                        + " manquant(s), " + req.traitement() + (motif == null ? "" : " – " + motif));
        if (envois.findDetailByDemandeId(d.getId()).stream().noneMatch(LigneEnvoi::ecartATraiter)) {
            d.cloturer(maintenant);
        }
        repository.flush();
        return new EcartTraiteResponse(d.getId(), d.getStatut());
    }

    private static String texte(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }

    private static BusinessException lignesIncompletes() {
        return new BusinessException(HttpStatus.BAD_REQUEST, "LIGNES_INCOMPLETES",
                "Chaque lot envoyé doit recevoir une quantité reçue, une seule fois");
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
