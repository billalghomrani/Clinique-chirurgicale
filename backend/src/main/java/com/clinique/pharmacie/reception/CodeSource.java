package com.clinique.pharmacie.reception;

/** Ce que porte la boîte reçue ; décide s'il faut imprimer des étiquettes internes. */
public enum CodeSource {
    GS1_AVEC_LOT,
    HIBC_AVEC_LOT,
    ETIQUETTE_INTERNE,
    CODE_FIXE,
    SANS_CODE;

    /** Le code de la boîte ne porte ni lot ni péremption : il faut une étiquette interne. */
    public boolean etiquettesRequises() {
        return this == CODE_FIXE || this == SANS_CODE;
    }
}
