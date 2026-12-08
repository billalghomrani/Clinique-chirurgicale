-- Réceptions de marchandise (bon de livraison fournisseur), une ligne par lot reçu.

create sequence reception_numero_seq;

create table reception (
    id             bigserial primary key,
    numero         varchar(20) not null unique,
    fournisseur_id bigint not null references fournisseur (id),
    numero_bl      varchar(60),
    date_reception date not null,
    utilisateur_id bigint not null references app_user (id),
    cree_le        timestamptz not null default now()
);
create index ix_reception_date on reception (date_reception desc, id desc);

create table ligne_reception (
    id                  bigserial primary key,
    reception_id        bigint not null references reception (id),
    produit_id          bigint not null references produit (id),
    lot_id              bigint not null references lot (id),
    quantite_unites     integer not null check (quantite_unites > 0),
    prix_achat_unitaire numeric(14, 4) not null check (prix_achat_unitaire >= 0),
    code_source         varchar(20) not null check (code_source in ('GS1_AVEC_LOT', 'HIBC_AVEC_LOT',
                                                                     'ETIQUETTE_INTERNE', 'CODE_FIXE', 'SANS_CODE')),
    etiquettes_requises boolean not null
);
create index ix_ligne_reception_reception on ligne_reception (reception_id);
