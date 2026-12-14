-- Inventaires des pharmacies (cahier des charges §10) : le stock n'est jamais modifié directement ; les écarts
-- comptés sont régularisés par des mouvements AJUSTEMENT_INVENTAIRE au moment de la validation.

create sequence inventaire_numero_seq;

create table inventaire (
    id               bigserial primary key,
    numero           varchar(20) not null unique,
    emplacement_id   bigint not null references emplacement (id),
    statut           varchar(10) not null check (statut in ('EN_COURS', 'SOUMIS', 'VALIDE', 'ANNULE')),
    -- Inventaire partiel limité à une catégorie de produits (null : tout le stock).
    categorie_id     bigint references categorie (id),
    -- Comptage à l'aveugle : les quantités attendues sont cachées à ceux qui comptent.
    aveugle          boolean not null default false,
    note             varchar(1000),
    cree_par         bigint not null references app_user (id),
    cree_le          timestamptz not null,
    soumis_par       bigint references app_user (id),
    soumis_le        timestamptz,
    valide_par       bigint references app_user (id),
    valide_le        timestamptz,
    annule_par       bigint references app_user (id),
    annule_le        timestamptz,
    motif_annulation varchar(300),
    -- Dernière raison pour laquelle le valideur a renvoyé l'inventaire au comptage.
    motif_renvoi     varchar(300),
    check ((statut = 'VALIDE') = (valide_le is not null)),
    check ((statut = 'ANNULE') = (annule_le is not null and motif_annulation is not null))
);
-- Un seul inventaire ouvert à la fois par emplacement.
create unique index ux_inventaire_ouvert on inventaire (emplacement_id) where statut in ('EN_COURS', 'SOUMIS');
create index ix_inventaire_statut on inventaire (statut, cree_le);

create table ligne_inventaire (
    id                 bigserial primary key,
    inventaire_id      bigint not null references inventaire (id),
    lot_id             bigint not null references lot (id),
    -- Stock enregistré quand le lot est entré dans l'inventaire.
    quantite_theorique integer not null check (quantite_theorique >= 0),
    quantite_comptee   integer check (quantite_comptee >= 0),
    motif_ecart        varchar(300),
    compte_par         bigint references app_user (id),
    compte_le          timestamptz,
    -- Renseignés à la validation : stock avant et après la régularisation.
    quantite_avant     integer,
    quantite_apres     integer,
    unique (inventaire_id, lot_id)
);
