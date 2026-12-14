package com.clinique.pharmacie.structure;

import java.util.Comparator;
import java.util.List;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.structure.StructureDtos.EmplacementResponse;
import com.clinique.pharmacie.structure.StructureDtos.ModifierRequest;
import com.clinique.pharmacie.structure.StructureDtos.ServiceResponse;
import com.clinique.pharmacie.structure.StructureDtos.UniteResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Services et unités de la clinique. Chaque unité a automatiquement un emplacement
 * « satellite » (sa pharmacie), dont le nom et l'état suivent ceux de l'unité et du service.
 */
@Service
public class StructureService {

    private final ServiceHospitalierRepository services;
    private final UniteRepository unites;
    private final EmplacementRepository emplacements;
    private final AuditService audit;

    StructureService(ServiceHospitalierRepository services, UniteRepository unites,
            EmplacementRepository emplacements, AuditService audit) {
        this.services = services;
        this.unites = unites;
        this.emplacements = emplacements;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public List<ServiceResponse> listerServices() {
        return services.findAllByOrderByNomAsc().stream().map(this::versResponse).toList();
    }

    @Transactional
    public ServiceResponse creerService(String nom) {
        String n = nom.trim();
        if (services.existsByNomIgnoreCase(n)) {
            throw serviceExiste();
        }
        ServiceHospitalier cree = services.save(new ServiceHospitalier(n));
        audit.journaliserUtilisateurCourant("CREATION_SERVICE", "SERVICE", cree.getId(), n, null);
        return versResponse(cree);
    }

    @Transactional
    public ServiceResponse modifierService(long id, ModifierRequest req) {
        ServiceHospitalier s = trouverService(id);
        String n = req.nom().trim();
        if (services.existsByNomIgnoreCaseAndIdNot(n, id)) {
            throw serviceExiste();
        }
        String avant = s.getNom() + (s.isActif() ? "" : ", désactivé");
        s.setNom(n);
        s.setActif(req.actif());
        String apres = s.getNom() + (s.isActif() ? "" : ", désactivé");
        if (!apres.equals(avant)) {
            audit.journaliserUtilisateurCourant("MODIFICATION_SERVICE", "SERVICE", id, n,
                    "Avant : " + avant + "\nAprès : " + apres);
        }
        emplacements.findByUniteServiceId(id).forEach(Emplacement::synchroniser);
        return versResponse(s);
    }

    @Transactional
    public UniteResponse creerUnite(long serviceId, String nom) {
        ServiceHospitalier s = trouverService(serviceId);
        String n = nom.trim();
        if (unites.existsByServiceIdAndNomIgnoreCase(serviceId, n)) {
            throw uniteExiste();
        }
        Unite u = unites.save(new Unite(s, n));
        s.getUnites().add(u);
        Emplacement e = emplacements.save(Emplacement.satellite(u));
        audit.journaliserUtilisateurCourant("CREATION_UNITE", "UNITE", u.getId(), n, "Service " + s.getNom());
        return new UniteResponse(u.getId(), u.getNom(), u.isActif(), e.getId());
    }

    @Transactional
    public UniteResponse modifierUnite(long id, ModifierRequest req) {
        Unite u = unites.findById(id)
                .orElseThrow(() -> new NotFoundException("UNITE_INTROUVABLE", "Unité introuvable"));
        String n = req.nom().trim();
        if (unites.existsByServiceIdAndNomIgnoreCaseAndIdNot(u.getService().getId(), n, id)) {
            throw uniteExiste();
        }
        String avant = u.getNom() + (u.isActif() ? "" : ", désactivée");
        u.setNom(n);
        u.setActif(req.actif());
        String apres = u.getNom() + (u.isActif() ? "" : ", désactivée");
        if (!apres.equals(avant)) {
            audit.journaliserUtilisateurCourant("MODIFICATION_UNITE", "UNITE", id, n,
                    "Avant : " + avant + "\nAprès : " + apres);
        }
        Emplacement e = emplacementDe(u);
        e.synchroniser();
        return new UniteResponse(u.getId(), u.getNom(), u.isActif(), e.getId());
    }

    @Transactional(readOnly = true)
    public List<EmplacementResponse> listerEmplacements() {
        return emplacements.findAll().stream()
                .sorted(Comparator.comparing((Emplacement e) -> rang(e.getType()))
                        .thenComparing(Emplacement::getNom, String.CASE_INSENSITIVE_ORDER))
                .map(EmplacementResponse::of)
                .toList();
    }

    /** Ordre d'affichage : la pharmacie centrale, puis « En transit » et la quarantaine, puis les pharmacies satellites. */
    private static int rang(EmplacementType type) {
        return switch (type) {
            case CENTRAL -> 0;
            case TRANSIT -> 1;
            case QUARANTAINE -> 2;
            case SATELLITE -> 3;
        };
    }

    private ServiceResponse versResponse(ServiceHospitalier s) {
        List<UniteResponse> liste = s.getUnites().stream()
                .sorted(Comparator.comparing(Unite::getNom, String.CASE_INSENSITIVE_ORDER))
                .map(u -> new UniteResponse(u.getId(), u.getNom(), u.isActif(), emplacementDe(u).getId()))
                .toList();
        return new ServiceResponse(s.getId(), s.getNom(), s.isActif(), liste);
    }

    private Emplacement emplacementDe(Unite u) {
        return emplacements.findByUniteId(u.getId())
                .orElseThrow(() -> new IllegalStateException("Unité sans emplacement : " + u.getId()));
    }

    private ServiceHospitalier trouverService(long id) {
        return services.findById(id)
                .orElseThrow(() -> new NotFoundException("SERVICE_INTROUVABLE", "Service introuvable"));
    }

    private static BusinessException serviceExiste() {
        return new BusinessException(HttpStatus.CONFLICT, "SERVICE_EXISTE", "Un service porte déjà ce nom");
    }

    private static BusinessException uniteExiste() {
        return new BusinessException(HttpStatus.CONFLICT, "UNITE_EXISTE", "Ce service a déjà une unité de ce nom");
    }
}
