package com.clinique.pharmacie.tableau;

import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import org.springframework.http.HttpStatus;

/** Périmètre des lectures : une pharmacie satellite ne voit que la sienne, la centrale voit tout ou filtre. */
final class Perimetre {

    private Perimetre() {
    }

    /** L'emplacement à lire : celui du compte satellite, ou le filtre choisi (null = toutes les pharmacies). */
    static Long emplacement(Long filtre, AppUserDetails u) {
        if (u.estSatellite()) {
            if (filtre != null && !filtre.equals(u.emplacementId())) {
                throw new BusinessException(HttpStatus.FORBIDDEN, "ACCES_REFUSE", "Accès refusé");
            }
            return u.emplacementId();
        }
        return filtre;
    }
}
