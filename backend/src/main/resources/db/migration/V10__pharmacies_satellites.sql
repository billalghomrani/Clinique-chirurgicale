-- Pharmacies satellites : comptes rattachés à une pharmacie d'unité, emplacement « En transit »
-- et mouvements du circuit demande → envoi → réception.

alter table app_user drop constraint app_user_role_check;
alter table app_user add constraint app_user_role_check
    check (role in ('ADMIN', 'PHARMACIEN', 'PREPARATEUR', 'CONSULTATION', 'SATELLITE'));
alter table app_user add column emplacement_id bigint references emplacement (id);
alter table app_user add constraint app_user_satellite_check check ((role = 'SATELLITE') = (emplacement_id is not null));

alter table emplacement drop constraint emplacement_type_check;
alter table emplacement add constraint emplacement_type_check check (type in ('CENTRAL', 'SATELLITE', 'TRANSIT'));
alter table emplacement drop constraint emplacement_check;
alter table emplacement add constraint emplacement_unite_check check ((type = 'SATELLITE') = (unite_id is not null));
create unique index ux_emplacement_transit on emplacement (type) where type = 'TRANSIT';
insert into emplacement (type, nom) values ('TRANSIT', 'En transit');

alter table mouvement drop constraint mouvement_type_check;
alter table mouvement add constraint mouvement_type_check check (type in ('STOCK_INITIAL', 'RECEPTION', 'ENVOI',
    'RETOUR_SERVICE', 'RETOUR_FOURNISSEUR', 'AJUSTEMENT_INVENTAIRE', 'DESTRUCTION', 'RECEPTION_ENVOI',
    'RETOUR_TRANSIT', 'PERTE_TRANSIT'));
