-- Journal d'audit (cahier des charges §12) : qui a changé quoi, et quand. Les lignes ne se modifient pas.

create table journal_audit (
    id             bigserial primary key,
    date_action    timestamptz not null,
    utilisateur_id bigint not null references app_user (id),
    action         varchar(40) not null,
    entite         varchar(30) not null,
    entite_id      bigint,
    reference      varchar(60),
    details        varchar(2000)
);
create index ix_journal_audit_date on journal_audit (date_action desc, id desc);
create index ix_journal_audit_entite on journal_audit (entite, entite_id);

create function interdire_modif_journal() returns trigger language plpgsql as $$
begin
    raise exception 'journal d''audit immuable';
end $$;

create trigger tr_journal_audit_immuable before update or delete on journal_audit
    for each row execute function interdire_modif_journal();
