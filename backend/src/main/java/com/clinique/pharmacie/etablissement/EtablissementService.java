package com.clinique.pharmacie.etablissement;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.common.BusinessException;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.time.Instant;
import javax.imageio.ImageIO;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class EtablissementService {

    /** Côté le plus long du logo enregistré, en pixels : assez pour un en-tête A4 imprimé. */
    static final int LOGO_COTE_MAX = 600;
    private static final String LOGO_DEFAUT = "/etablissement/logo-defaut.png";

    public record EtablissementRequest(
            @NotBlank @Size(max = 200) String nomFr,
            @NotBlank @Size(max = 200) String nomAr,
            @NotBlank @Size(max = 60) String nomCourt,
            @Size(max = 200) String activite,
            @Size(max = 300) String adresse,
            @Size(max = 200) String telephones,
            @Email @Size(max = 120) String email,
            @Size(max = 60) String registreCommerce,
            @Size(max = 40) String nif,
            @Size(max = 40) String nis,
            @Size(max = 40) String article,
            @Size(max = 60) String rib) {
    }

    public record EtablissementResponse(String nomFr, String nomAr, String nomCourt, String activite, String adresse,
            String telephones, String email, String registreCommerce, String nif, String nis, String article,
            String rib, int logoVersion) {

        static EtablissementResponse of(Etablissement e) {
            return new EtablissementResponse(e.getNomFr(), e.getNomAr(), e.getNomCourt(), e.getActivite(),
                    e.getAdresse(), e.getTelephones(), e.getEmail(), e.getRegistreCommerce(), e.getNif(), e.getNis(),
                    e.getArticle(), e.getRib(), e.getLogoVersion());
        }
    }

    private final EtablissementRepository repository;
    private final Clock clock;
    private final AuditService audit;

    EtablissementService(EtablissementRepository repository, Clock clock, AuditService audit) {
        this.repository = repository;
        this.clock = clock;
        this.audit = audit;
    }

    private Etablissement charger() {
        return repository.findById(Etablissement.ID)
                .orElseThrow(() -> new IllegalStateException("Ligne etablissement absente (migration V7)"));
    }

    @Transactional(readOnly = true)
    public EtablissementResponse lire() {
        return EtablissementResponse.of(charger());
    }

    @Transactional(readOnly = true)
    public Identite identite() {
        Etablissement e = charger();
        return new Identite(e.getNomFr(), e.getNomAr(), e.getNomCourt(), e.getActivite(), e.getAdresse(),
                e.getTelephones(), e.getEmail(), e.getRegistreCommerce(), e.getNif(), e.getNis(), e.getArticle(),
                e.getRib(), logoOuDefaut(e));
    }

    @Transactional(readOnly = true)
    public byte[] logo() {
        return logoOuDefaut(charger());
    }

    @Transactional
    public EtablissementResponse modifier(EtablissementRequest req) {
        Etablissement e = charger();
        e.modifier(req.nomFr().strip(), req.nomAr().strip(), req.nomCourt().strip(), vide(req.activite()),
                vide(req.adresse()), vide(req.telephones()), vide(req.email()), vide(req.registreCommerce()),
                vide(req.nif()), vide(req.nis()), vide(req.article()), vide(req.rib()), Instant.now(clock));
        audit.journaliserUtilisateurCourant("MODIFICATION_ETABLISSEMENT", "ETABLISSEMENT", null, e.getNomCourt(),
                "Identité de l'établissement modifiée (en-têtes des documents)");
        return EtablissementResponse.of(e);
    }

    /** Accepte toute image lisible (PNG, JPEG…), la réduit si besoin et l'enregistre en PNG. */
    @Transactional
    public EtablissementResponse changerLogo(byte[] contenu) {
        BufferedImage image = lireImage(contenu);
        Etablissement e = charger();
        e.changerLogo(enPng(reduire(image)), Instant.now(clock));
        audit.journaliserUtilisateurCourant("CHANGEMENT_LOGO", "ETABLISSEMENT", null, e.getNomCourt(), null);
        return EtablissementResponse.of(e);
    }

    private static BufferedImage lireImage(byte[] contenu) {
        try {
            BufferedImage image = contenu == null ? null : ImageIO.read(new ByteArrayInputStream(contenu));
            if (image != null && image.getWidth() > 0 && image.getHeight() > 0) {
                return image;
            }
        } catch (IOException | RuntimeException e) {
            // fichier corrompu ou format inconnu : même réponse qu'une image absente
        }
        throw new BusinessException(HttpStatus.BAD_REQUEST, "LOGO_INVALIDE",
                "Le fichier envoyé n'est pas une image PNG ou JPEG lisible");
    }

    private static BufferedImage reduire(BufferedImage source) {
        int largeur = source.getWidth();
        int hauteur = source.getHeight();
        double echelle = Math.min(1.0, (double) LOGO_COTE_MAX / Math.max(largeur, hauteur));
        int l = Math.max(1, (int) Math.round(largeur * echelle));
        int h = Math.max(1, (int) Math.round(hauteur * echelle));
        BufferedImage cible = new BufferedImage(l, h, BufferedImage.TYPE_INT_ARGB);
        var g = cible.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.drawImage(source, 0, 0, l, h, null);
        } finally {
            g.dispose();
        }
        return cible;
    }

    private static byte[] enPng(BufferedImage image) {
        try {
            var sortie = new ByteArrayOutputStream();
            ImageIO.write(image, "png", sortie);
            return sortie.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static byte[] logoOuDefaut(Etablissement e) {
        if (e.getLogo() != null) {
            return e.getLogo();
        }
        try (InputStream in = EtablissementService.class.getResourceAsStream(LOGO_DEFAUT)) {
            if (in == null) {
                throw new IllegalStateException("Logo par défaut absent : " + LOGO_DEFAUT);
            }
            return in.readAllBytes();
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    private static String vide(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
