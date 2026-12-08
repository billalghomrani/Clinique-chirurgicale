-- Fiche fournisseur. Les prix et délais par produit viendront avec les achats (plan 2).

create table fournisseur (
    id                bigserial primary key,
    nom               varchar(200) not null,
    telephone         varchar(50),
    adresse           varchar(300),
    registre_commerce varchar(60),
    notes             text,
    actif             boolean not null default true
);
create unique index ux_fournisseur_nom on fournisseur (lower(nom));
