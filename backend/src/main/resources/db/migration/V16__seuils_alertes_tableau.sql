-- Seuils par pharmacie, délais d'alerte et disposition du tableau de bord (conception §11).

-- Seuil minimal et maximal d'un produit dans une pharmacie. Sans ligne ici, la pharmacie centrale
-- garde le seuil du produit (produit.seuil_min) et une pharmacie satellite n'a pas de seuil.
create table seuil_emplacement (
    produit_id     bigint not null references produit (id),
    emplacement_id bigint not null references emplacement (id),
    seuil_min      integer not null check (seuil_min >= 0),
    seuil_max      integer check (seuil_max >= 1),
    modifie_par    bigint not null references app_user (id),
    modifie_le     timestamptz not null,
    primary key (produit_id, emplacement_id),
    constraint seuil_max_superieur check (seuil_max is null or seuil_max >= seuil_min)
);

create index ix_seuil_emplacement on seuil_emplacement (emplacement_id);

-- Délais d'alerte réglables par l'administrateur.
create table parametre_alerte (
    cle    varchar(40) primary key,
    valeur integer not null check (valeur >= 0)
);

insert into parametre_alerte (cle, valeur) values
    ('PEREMPTION_JOURS', 90),
    ('TRANSFERT_JOURS', 2),
    ('ECART_INVENTAIRE_JOURS', 30),
    ('COUVERTURE_JOURS', 14);

-- Blocs affichés sur le tableau de bord de chaque utilisateur, dans l'ordre.
create table disposition_tableau (
    utilisateur_id bigint primary key references app_user (id),
    blocs          varchar(500) not null,
    modifie_le     timestamptz not null
);

create index ix_mouvement_type_date on mouvement (type, date_mouvement);
