package com.clinique.pharmacie.utilisateur;

import java.util.List;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.structure.Emplacement;
import com.clinique.pharmacie.structure.EmplacementRepository;
import com.clinique.pharmacie.structure.EmplacementType;
import com.clinique.pharmacie.utilisateur.UtilisateurDtos.CreerUtilisateurRequest;
import com.clinique.pharmacie.utilisateur.UtilisateurDtos.ModifierUtilisateurRequest;
import com.clinique.pharmacie.utilisateur.UtilisateurDtos.UtilisateurResponse;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UtilisateurService {

    private final AppUserRepository repository;
    private final PasswordEncoder encoder;
    private final EmplacementRepository emplacements;
    private final AuditService audit;

    UtilisateurService(AppUserRepository repository, PasswordEncoder encoder, EmplacementRepository emplacements,
            AuditService audit) {
        this.repository = repository;
        this.encoder = encoder;
        this.emplacements = emplacements;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public List<UtilisateurResponse> lister() {
        return repository.findAllByOrderByUsernameAsc().stream().map(UtilisateurResponse::of).toList();
    }

    @Transactional
    public UtilisateurResponse creer(CreerUtilisateurRequest req) {
        if (repository.existsByUsername(req.username())) {
            throw new BusinessException(HttpStatus.CONFLICT, "NOM_UTILISATEUR_EXISTE",
                    "Ce nom d'utilisateur existe déjà");
        }
        Emplacement pharmacie = pharmacieDuRole(req.role(), req.emplacementId());
        AppUser u = new AppUser(req.username(), req.nomComplet().trim(), encoder.encode(req.motDePasse()), req.role());
        u.setEmplacement(pharmacie);
        AppUser cree = repository.save(u);
        audit.journaliserUtilisateurCourant("CREATION_UTILISATEUR", DOCUMENT_AUDIT, cree.getId(), cree.getUsername(),
                decrire(cree));
        return UtilisateurResponse.of(cree);
    }

    @Transactional
    public UtilisateurResponse modifier(long id, ModifierUtilisateurRequest req, long utilisateurConnecte) {
        AppUser u = trouver(id);
        if (id == utilisateurConnecte && (!req.actif() || req.role() != Role.ADMIN)) {
            throw new BusinessException(HttpStatus.CONFLICT, "AUTO_MODIFICATION_INTERDITE",
                    "Vous ne pouvez pas désactiver votre compte ni retirer votre rôle administrateur");
        }
        Emplacement pharmacie = pharmacieDuRole(req.role(), req.emplacementId());
        String avant = decrire(u);
        u.setNomComplet(req.nomComplet().trim());
        u.setRole(req.role());
        u.setEmplacement(pharmacie);
        u.setActif(req.actif());
        String apres = decrire(u);
        if (!apres.equals(avant)) {
            audit.journaliser(utilisateurConnecte, "MODIFICATION_UTILISATEUR", DOCUMENT_AUDIT, id, u.getUsername(),
                    "Avant : " + avant + "\nAprès : " + apres);
        }
        return UtilisateurResponse.of(u);
    }

    @Transactional
    public void changerMotDePasse(long id, String motDePasse) {
        AppUser u = trouver(id);
        u.setPasswordHash(encoder.encode(motDePasse));
        // Jamais le mot de passe lui-même : seulement le fait qu'il a changé.
        audit.journaliserUtilisateurCourant("CHANGEMENT_MOT_DE_PASSE", DOCUMENT_AUDIT, id, u.getUsername(),
                "Mot de passe défini par un administrateur");
    }

    /** Type d'objet des lignes du journal d'audit écrites pour un compte. */
    static final String DOCUMENT_AUDIT = "UTILISATEUR";

    /** Les champs d'un compte qui comptent pour le journal d'audit (jamais le mot de passe). */
    private static String decrire(AppUser u) {
        return u.getNomComplet() + ", " + u.getRole()
                + (u.getEmplacement() == null ? "" : ", " + u.getEmplacement().getNom())
                + (u.isActif() ? "" : ", désactivé");
    }

    /**
     * Un compte SATELLITE est rattaché à une pharmacie satellite ; pour les autres rôles la pharmacie
     * envoyée est ignorée (aucune).
     */
    private Emplacement pharmacieDuRole(Role role, Long emplacementId) {
        if (role != Role.SATELLITE) {
            return null;
        }
        if (emplacementId == null) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "EMPLACEMENT_REQUIS",
                    "Choisissez la pharmacie de ce compte");
        }
        Emplacement e = emplacements.findById(emplacementId)
                .orElseThrow(() -> new NotFoundException("EMPLACEMENT_INTROUVABLE", "Pharmacie introuvable"));
        if (e.getType() != EmplacementType.SATELLITE) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "EMPLACEMENT_INVALIDE",
                    "Un compte de pharmacie satellite doit être rattaché à la pharmacie d'une unité");
        }
        return e;
    }

    private AppUser trouver(long id) {
        return repository.findById(id)
                .orElseThrow(() -> new NotFoundException("UTILISATEUR_INTROUVABLE", "Utilisateur introuvable"));
    }
}
