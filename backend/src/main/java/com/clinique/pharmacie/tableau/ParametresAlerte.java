package com.clinique.pharmacie.tableau;

import java.util.HashMap;
import java.util.Map;

import com.clinique.pharmacie.audit.AuditService;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Délais d'alerte réglables par l'administrateur (cahier des charges §11 et §17). */
@Service
public class ParametresAlerte {

    /**
     * @param peremptionJours un lot périme dans ce délai : alerte « Péremption proche »
     * @param transfertJours un envoi expédié depuis plus longtemps : alerte « Transfert non réceptionné »
     * @param ecartInventaireJours durée pendant laquelle un écart d'inventaire validé reste signalé
     * @param couvertureJours nombre de jours de consommation visés par la quantité suggérée
     */
    public record Valeurs(@Min(1) @Max(730) int peremptionJours, @Min(1) @Max(60) int transfertJours,
            @Min(1) @Max(365) int ecartInventaireJours, @Min(1) @Max(120) int couvertureJours) {
    }

    private final JdbcClient jdbc;
    private final AuditService audit;

    ParametresAlerte(JdbcClient jdbc, AuditService audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public Valeurs lire() {
        Map<String, Integer> v = new HashMap<>();
        jdbc.sql("select cle, valeur from parametre_alerte").query((rs, i) -> v.put(rs.getString(1), rs.getInt(2)))
                .list();
        return new Valeurs(v.getOrDefault("PEREMPTION_JOURS", 90), v.getOrDefault("TRANSFERT_JOURS", 2),
                v.getOrDefault("ECART_INVENTAIRE_JOURS", 30), v.getOrDefault("COUVERTURE_JOURS", 14));
    }

    @Transactional
    public Valeurs modifier(Valeurs n, long utilisateurId) {
        Valeurs avant = lire();
        enregistrer("PEREMPTION_JOURS", n.peremptionJours());
        enregistrer("TRANSFERT_JOURS", n.transfertJours());
        enregistrer("ECART_INVENTAIRE_JOURS", n.ecartInventaireJours());
        enregistrer("COUVERTURE_JOURS", n.couvertureJours());
        audit.journaliser(utilisateurId, "MODIFICATION_PARAMETRES", "PARAMETRE", null, "Alertes",
                "Péremption " + avant.peremptionJours() + " → " + n.peremptionJours() + " j ; transfert "
                        + avant.transfertJours() + " → " + n.transfertJours() + " j ; écart d'inventaire "
                        + avant.ecartInventaireJours() + " → " + n.ecartInventaireJours() + " j ; couverture "
                        + avant.couvertureJours() + " → " + n.couvertureJours() + " j");
        return lire();
    }

    private void enregistrer(String cle, int valeur) {
        jdbc.sql("""
                        insert into parametre_alerte (cle, valeur) values (?, ?)
                        on conflict (cle) do update set valeur = excluded.valeur""")
                .params(cle, valeur).update();
    }
}
