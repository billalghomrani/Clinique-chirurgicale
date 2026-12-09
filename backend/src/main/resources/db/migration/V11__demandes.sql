-- Demandes des pharmacies satellites à la pharmacie centrale, et lots envoyés pour chacune.
create sequence demande_numero_seq;

create table demande (
    id             bigserial primary key,
    numero         varchar(20) not null unique,
    emplacement_id bigint not null references emplacement (id),
    urgent         boolean not null default false,
    note           varchar(1000),
    statut         varchar(20) not null check (statut in ('BROUILLON', 'ENVOYEE', 'VALIDEE', 'EXPEDIEE', 'RECUE',
                                                          'RECUE_ECART', 'CLOTUREE', 'REFUSEE', 'ANNULEE')),
    motif_refus    varchar(500),
    cree_par       bigint not null references app_user (id),
    cree_le        timestamptz not null,
    envoyee_le     timestamptz,
    validee_par    bigint references app_user (id),
    validee_le     timestamptz,
    expediee_par   bigint references app_user (id),
    expediee_le    timestamptz,
    recue_par      bigint references app_user (id),
    recue_le       timestamptz,
    cloturee_le    timestamptz
);
create index ix_demande_emplacement on demande (emplacement_id, cree_le desc);
create index ix_demande_statut on demande (statut);

create table ligne_demande (
    id                bigserial primary key,
    demande_id        bigint not null references demande (id) on delete cascade,
    produit_id        bigint not null references produit (id),
    quantite_demandee integer not null check (quantite_demandee > 0),
    quantite_accordee integer check (quantite_accordee >= 0 and quantite_accordee <= quantite_demandee),
    motif             varchar(20) check (motif in ('STOCK_INSUFFISANT', 'RUPTURE', 'AUTRE')),
    motif_texte       varchar(300),
    unique (demande_id, produit_id)
);

create table ligne_envoi (
    id                bigserial primary key,
    demande_id        bigint not null references demande (id),
    ligne_demande_id  bigint not null references ligne_demande (id),
    lot_id            bigint not null references lot (id),
    quantite_envoyee  integer not null check (quantite_envoyee > 0),
    quantite_recue    integer check (quantite_recue >= 0 and quantite_recue <= quantite_envoyee),
    motif             varchar(20) check (motif in ('MANQUANT', 'ENDOMMAGE', 'AUTRE')),
    motif_texte       varchar(300),
    traitement        varchar(20) check (traitement in ('RETOUR_CENTRAL', 'PERTE')),
    traitement_motif  varchar(300),
    traite_par        bigint references app_user (id),
    traite_le         timestamptz,
    unique (demande_id, lot_id)
);
create index ix_ligne_envoi_ecart on ligne_envoi (demande_id) where traitement is null;
