package com.clinique.pharmacie.utilisateur;

import java.util.List;

import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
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

    UtilisateurService(AppUserRepository repository, PasswordEncoder encoder) {
        this.repository = repository;
        this.encoder = encoder;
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
        AppUser u = repository.save(new AppUser(req.username(), req.nomComplet().trim(),
                encoder.encode(req.motDePasse()), req.role()));
        return UtilisateurResponse.of(u);
    }

    @Transactional
    public UtilisateurResponse modifier(long id, ModifierUtilisateurRequest req, long utilisateurConnecte) {
        AppUser u = trouver(id);
        if (id == utilisateurConnecte && (!req.actif() || req.role() != Role.ADMIN)) {
            throw new BusinessException(HttpStatus.CONFLICT, "AUTO_MODIFICATION_INTERDITE",
                    "Vous ne pouvez pas désactiver votre compte ni retirer votre rôle administrateur");
        }
        u.setNomComplet(req.nomComplet().trim());
        u.setRole(req.role());
        u.setActif(req.actif());
        return UtilisateurResponse.of(u);
    }

    @Transactional
    public void changerMotDePasse(long id, String motDePasse) {
        trouver(id).setPasswordHash(encoder.encode(motDePasse));
    }

    private AppUser trouver(long id) {
        return repository.findById(id)
                .orElseThrow(() -> new NotFoundException("UTILISATEUR_INTROUVABLE", "Utilisateur introuvable"));
    }
}
