-- Identité de l'établissement (une seule ligne) : nom, coordonnées, informations légales et logo,
-- imprimés en tête des documents A4 et affichés dans le menu et à la connexion.

create table etablissement (
    id                smallint primary key check (id = 1),
    nom_fr            varchar(200) not null,
    nom_ar            varchar(200) not null,
    nom_court         varchar(60)  not null,
    activite          varchar(200),
    adresse           varchar(300),
    telephones        varchar(200),
    email             varchar(120),
    registre_commerce varchar(60),
    nif               varchar(40),
    nis               varchar(40),
    article           varchar(40),
    rib               varchar(60),
    logo              bytea,
    logo_version      integer not null default 0,
    modifie_le        timestamptz not null default now()
);

insert into etablissement (id, nom_fr, nom_ar, nom_court, activite, adresse, telephones, email,
                           registre_commerce, nif, nis, article, rib)
values (1, 'Etablissement Hospitalier Rose des Sables', 'المؤسسة الاستشفائية وردة الرمال', 'Rose des Sables',
        'Médico-Chirurgicale – Gynéco-Obstétrique', 'Cité El Wiam, Laghouat',
        '020 774 329 / 020 773 777 / 020 773 060 – Mob. 0697 69 79 38', 'cliniquerosedessables@gmail.com',
        '19/B/0923824-00/03', '001903092382429', '001903019002750', '03011261291', '00100301030000110903');
