-- Personnel de la clinique (médecins, infirmiers, sages-femmes : sans compte), sorties des pharmacies
-- satellites (cahier des charges §8) et retours du service vers la pharmacie satellite (§9).

create table personnel (
    id               bigserial primary key,
    nom              varchar(80) not null,
    prenom           varchar(80),
    categorie        varchar(20) not null check (categorie in ('MEDECIN', 'INFIRMIER', 'SAGE_FEMME')),
    service_id       bigint references service_hospitalier (id),
    numero_praticien varchar(40),
    actif            boolean not null default true
);
create index ix_personnel_nom on personnel (lower(nom), lower(prenom));

alter table mouvement drop constraint mouvement_type_check;
alter table mouvement add constraint mouvement_type_check check (type in ('STOCK_INITIAL', 'RECEPTION', 'ENVOI',
    'RETOUR_SERVICE', 'RETOUR_FOURNISSEUR', 'AJUSTEMENT_INVENTAIRE', 'DESTRUCTION', 'RECEPTION_ENVOI',
    'RETOUR_TRANSIT', 'PERTE_TRANSIT', 'SORTIE'));

create sequence sortie_numero_seq;

-- Le nom du demandeur est recopié : il reste lisible même si la fiche du personnel change (§15).
create table sortie (
    id              bigserial primary key,
    numero          varchar(20) not null unique,
    emplacement_id  bigint not null references emplacement (id),
    demandeur_type  varchar(20) not null check (demandeur_type in ('MEDECIN', 'INFIRMIER', 'SAGE_FEMME', 'PATIENT')),
    personnel_id    bigint references personnel (id),
    demandeur_nom   varchar(170) not null,
    patient_nom     varchar(170),
    numero_dossier  varchar(40),
    service_id      bigint references service_hospitalier (id),
    motif           varchar(300),
    note            varchar(1000),
    cree_par        bigint not null references app_user (id),
    cree_le         timestamptz not null,
    check ((demandeur_type = 'PATIENT') = (personnel_id is null)),
    check (patient_nom is not null or motif is not null)
);
create index ix_sortie_emplacement on sortie (emplacement_id, cree_le desc);
create index ix_sortie_date on sortie (cree_le desc);

create table ligne_sortie (
    id                bigserial primary key,
    sortie_id         bigint not null references sortie (id),
    produit_id        bigint not null references produit (id),
    quantite_demandee integer not null check (quantite_demandee > 0),
    unique (sortie_id, produit_id)
);

create table lot_sortie (
    id                 bigserial primary key,
    ligne_id           bigint not null references ligne_sortie (id),
    lot_id             bigint not null references lot (id),
    quantite           integer not null check (quantite > 0),
    quantite_retournee integer not null default 0 check (quantite_retournee >= 0 and quantite_retournee <= quantite),
    unique (ligne_id, lot_id)
);

-- Retour du service vers la pharmacie satellite : seul un produit intact rentre dans le stock (§9).
create table retour_service (
    id             bigserial primary key,
    lot_sortie_id  bigint not null references lot_sortie (id),
    quantite       integer not null check (quantite > 0),
    etat           varchar(20) not null check (etat in ('INTACT', 'OUVERT', 'ENDOMMAGE')),
    motif          varchar(300) not null,
    rendu_par      varchar(170) not null,
    recu_par       bigint not null references app_user (id),
    recu_le        timestamptz not null
);
create index ix_retour_service_lot on retour_service (lot_sortie_id);

-- Lot bloqué par le pharmacien (rappel, doute qualité) : il ne peut plus être envoyé ni remis (§9).
alter table lot add column bloque boolean not null default false;
alter table lot add column motif_blocage varchar(255);
alter table lot add column bloque_par bigint references app_user (id);
alter table lot add column bloque_le timestamptz;
