-- Cœur du stock : lots, mouvements (immuables) et stock par lot et emplacement.

create table lot (
    id                  bigserial primary key,
    produit_id          bigint not null references produit (id),
    numero              varchar(40) not null,
    date_peremption     date not null,
    prix_achat_unitaire numeric(14, 4) not null check (prix_achat_unitaire >= 0),
    cree_le             timestamptz not null default now(),
    unique (produit_id, numero)
);

create table mouvement (
    id             bigserial primary key,
    type           varchar(30) not null check (type in ('STOCK_INITIAL', 'RECEPTION', 'ENVOI', 'RETOUR_SERVICE',
                                                        'RETOUR_FOURNISSEUR', 'AJUSTEMENT_INVENTAIRE', 'DESTRUCTION')),
    lot_id         bigint not null references lot (id),
    quantite       integer not null check (quantite > 0),
    source_id      bigint references emplacement (id),
    destination_id bigint references emplacement (id),
    document_type  varchar(30),
    document_id    bigint,
    utilisateur_id bigint not null references app_user (id),
    date_mouvement timestamptz not null default now(),
    check (source_id is not null or destination_id is not null),
    check (source_id is distinct from destination_id)
);
create index ix_mouvement_lot on mouvement (lot_id);
create index ix_mouvement_date on mouvement (date_mouvement desc, id desc);

create table stock (
    lot_id         bigint not null references lot (id),
    emplacement_id bigint not null references emplacement (id),
    quantite       integer not null check (quantite >= 0),
    primary key (lot_id, emplacement_id)
);

create function interdire_modif_mouvement() returns trigger language plpgsql as $$
begin
    raise exception 'mouvement immuable';
end $$;

create trigger tr_mouvement_immuable before update or delete on mouvement
    for each row execute function interdire_modif_mouvement();
