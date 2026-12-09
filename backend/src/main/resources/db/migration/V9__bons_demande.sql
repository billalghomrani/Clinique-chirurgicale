-- Bons de demande (achats auprès des fournisseurs). Le numéro est saisi par l'utilisateur (ex. BC-046-2026),
-- jamais généré. Les quantités sont comparées en unités de base aux réceptions rattachées au bon.

create table bon_demande (
    id             bigserial primary key,
    numero         varchar(40) not null unique,
    date_bon       date not null,
    fournisseur_id bigint references fournisseur (id),
    note           varchar(2000),
    statut         varchar(20) not null check (statut in ('BROUILLON', 'ENVOYE', 'RECU_PARTIEL', 'RECU',
                                                          'CLOTURE', 'ANNULE')),
    date_envoi     date,
    cree_par       bigint not null references app_user (id),
    cree_le        timestamptz not null default now()
);
create index ix_bon_demande_date on bon_demande (date_bon desc, id desc);
create index ix_bon_demande_fournisseur on bon_demande (fournisseur_id, statut);

create table ligne_bon_demande (
    id              bigserial primary key,
    bon_demande_id  bigint not null references bon_demande (id) on delete cascade,
    produit_id      bigint not null references produit (id),
    mode            varchar(10) not null check (mode in ('BOITE', 'UNITE')),
    quantite        integer not null check (quantite > 0),
    quantite_unites integer not null check (quantite_unites > 0),
    unique (bon_demande_id, produit_id)
);

alter table reception add column bon_demande_id bigint references bon_demande (id);
create index ix_reception_bon on reception (bon_demande_id);
