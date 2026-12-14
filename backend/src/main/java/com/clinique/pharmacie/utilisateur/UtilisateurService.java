package com.clinique.pharmacie.utilisateur;

import java.util.List;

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

    UtilisateurService(AppUserRepository repository, PasswordEncoder encoder, EmplacementRepository emplacements) {
        this.repository = repository;
        this.encoder = encoder;
        this.emplacements = emplacements;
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
        return UtilisateurResponse.of(repository.save(u));
    }

    @Transactional
    public UtilisateurResponse modifier(long id, ModifierUtilisateurRequest req, long utilisateurConnecte) {
        AppUser u = trouver(id);
        if (id == utilisateurConnecte && (!req.actif() || req.role() != Role.ADMIN)) {
            throw new BusinessException(HttpStatus.CONFLICT, "AUTO_MODIFICATION_INTERDITE",
                    "Vous ne pouvez pas désactiver votre compte ni retirer votre rôle administrateur");
        }
        Emplacement pharmacie = pharmacieDuRole(req.role(), req.emplacementId());
        u.setNomComplet(req.nomComplet().trim());
        u.setRole(req.role());
        u.setEmplacement(pharmacie);
        u.setActif(req.actif());
        return UtilisateurResponse.of(u);
    }

    @Transactional
    public void changerMotDePasse(long id, String motDePasse) {
        trouver(id).setPasswordHash(encoder.encode(motDePasse));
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
