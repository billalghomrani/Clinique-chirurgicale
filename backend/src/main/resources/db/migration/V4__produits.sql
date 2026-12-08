-- Fiche produit et codes-barres du fabricant (un produit peut en avoir plusieurs).
-- Les prix sont par unité de base (unite_base).

create table produit (
    id               bigserial primary key,
    code             varchar(40) not null unique,
    nom              varchar(200) not null,
    categorie_id     bigint not null references categorie (id),
    forme_dosage     varchar(100),
    unite_base       varchar(30) not null,
    unites_par_boite integer not null check (unites_par_boite >= 1),
    seuil_min        integer not null default 0 check (seuil_min >= 0),
    prix_achat       numeric(12, 2) not null check (prix_achat >= 0),
    prix_usage       numeric(12, 2) not null check (prix_usage >= 0),
    actif            boolean not null default true,
    cree_le          timestamptz not null default now(),
    modifie_le       timestamptz not null default now()
);
create index ix_produit_nom on produit (lower(nom));

create table code_fabricant (
    id         bigserial primary key,
    produit_id bigint not null references produit (id),
    code       varchar(80) not null unique,
    type       varchar(10) not null check (type in ('GTIN', 'HIBC', 'AUTRE'))
);
create index ix_code_fabricant_produit on code_fabricant (produit_id);
