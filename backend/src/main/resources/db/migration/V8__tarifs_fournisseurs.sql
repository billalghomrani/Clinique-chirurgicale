-- Délai de livraison habituel déclaré par le fournisseur, et prix indicatifs (par boîte) tirés de son
-- catalogue ou d'un devis. Les deux servent seulement quand il n'y a pas d'historique réel (bons, réceptions).

alter table fournisseur add column delai_habituel_jours integer check (delai_habituel_jours between 0 and 365);

create table tarif_indicatif (
    id             bigserial primary key,
    fournisseur_id bigint not null references fournisseur (id),
    produit_id     bigint not null references produit (id),
    prix_boite     numeric(14, 2) not null check (prix_boite >= 0),
    modifie_le     timestamptz not null,
    unique (fournisseur_id, produit_id)
);
