-- Retours des pharmacies satellites vers la centrale, quarantaine et lots bloqués (cahier des charges §9, §12).

alter table emplacement drop constraint emplacement_type_check;
alter table emplacement add constraint emplacement_type_check
    check (type in ('CENTRAL', 'SATELLITE', 'TRANSIT', 'QUARANTAINE'));
create unique index ux_emplacement_quarantaine on emplacement (type) where type = 'QUARANTAINE';
insert into emplacement (type, nom) values ('QUARANTAINE', 'Quarantaine');

alter table mouvement drop constraint mouvement_type_check;
alter table mouvement add constraint mouvement_type_check check (type in ('STOCK_INITIAL', 'RECEPTION', 'ENVOI',
    'RETOUR_SERVICE', 'RETOUR_FOURNISSEUR', 'AJUSTEMENT_INVENTAIRE', 'DESTRUCTION', 'RECEPTION_ENVOI',
    'RETOUR_TRANSIT', 'PERTE_TRANSIT', 'SORTIE', 'RETOUR_PHARMACIE', 'RETOUR_ACCEPTE', 'RETOUR_REFUSE',
    'ISOLEMENT', 'LIBERATION'));

create sequence retour_numero_seq;

create table retour (
    id             bigserial primary key,
    numero         varchar(20) not null unique,
    emplacement_id bigint not null references emplacement (id),
    statut         varchar(10) not null check (statut in ('ENVOYE', 'TRAITE')),
    note           varchar(1000),
    cree_par       bigint not null references app_user (id),
    cree_le        timestamptz not null,
    traite_par     bigint references app_user (id),
    traite_le      timestamptz,
    check ((statut = 'TRAITE') = (traite_le is not null))
);
create index ix_retour_statut on retour (statut, cree_le);

create table ligne_retour (
    id             bigserial primary key,
    retour_id      bigint not null references retour (id),
    lot_id         bigint not null references lot (id),
    quantite       integer not null check (quantite > 0),
    etat           varchar(10) not null check (etat in ('INTACT', 'OUVERT', 'ENDOMMAGE')),
    motif          varchar(300) not null,
    decision       varchar(12) check (decision in ('ACCEPTE', 'QUARANTAINE', 'DETRUIT', 'REFUSE')),
    decision_motif varchar(300),
    unique (retour_id, lot_id)
);

-- Isolement, libération et destruction en quarantaine : qui, quoi, pourquoi.
create table operation_quarantaine (
    id             bigserial primary key,
    type           varchar(12) not null check (type in ('ISOLEMENT', 'LIBERATION', 'DESTRUCTION')),
    lot_id         bigint not null references lot (id),
    quantite       integer not null check (quantite > 0),
    motif          varchar(300) not null,
    retour_id      bigint references retour (id),
    utilisateur_id bigint not null references app_user (id),
    date_operation timestamptz not null
);
create index ix_operation_quarantaine_lot on operation_quarantaine (lot_id);
