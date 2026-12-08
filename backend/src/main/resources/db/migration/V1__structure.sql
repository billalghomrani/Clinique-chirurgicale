-- Structure de la clinique : services, unités (blocs…), emplacements de stock et catégories de produits.

create table service_hospitalier (
    id    bigserial primary key,
    nom   varchar(100) not null,
    actif boolean not null default true
);
create unique index ux_service_nom on service_hospitalier (lower(nom));

create table unite (
    id         bigserial primary key,
    service_id bigint not null references service_hospitalier (id),
    nom        varchar(100) not null,
    actif      boolean not null default true
);
create unique index ux_unite_nom on unite (service_id, lower(nom));

create table emplacement (
    id       bigserial primary key,
    type     varchar(20) not null check (type in ('CENTRAL', 'SATELLITE')),
    unite_id bigint unique references unite (id),
    nom      varchar(220) not null,
    actif    boolean not null default true,
    check ((type = 'CENTRAL') = (unite_id is null))
);
create unique index ux_emplacement_central on emplacement (type) where type = 'CENTRAL';
insert into emplacement (type, nom) values ('CENTRAL', 'Pharmacie Centrale');

create table categorie (
    id    bigserial primary key,
    nom   varchar(100) not null,
    actif boolean not null default true
);
create unique index ux_categorie_nom on categorie (lower(nom));
insert into categorie (nom) values ('Médicament'), ('Consommable'), ('Soluté'), ('Dispositif médical implantable');
