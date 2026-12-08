-- Utilisateurs de l'application et leur rôle.

create table app_user (
    id            bigserial primary key,
    username      varchar(50) not null unique,
    nom_complet   varchar(120) not null,
    password_hash varchar(100) not null,
    role          varchar(20) not null check (role in ('ADMIN', 'PHARMACIEN', 'PREPARATEUR', 'CONSULTATION')),
    actif         boolean not null default true,
    cree_le       timestamptz not null default now()
);
