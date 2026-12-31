-- =====================================================================
--  Ajout du 31/12/2026 : règles des suppléments, cachées aux joueurs tant que le MJ ne les a pas révélées
--  À coller dans Supabase › SQL Editor › New query, puis Run, AVANT d'importer le nouveau catalogue.json.
--  Peut être relancé sans risque.
-- =====================================================================

-- nouvel accès « supplement » : une aide de jeu que les joueurs ne voient qu'une fois révélée
alter table public.cartes drop constraint if exists cartes_acces_check;
alter table public.cartes add constraint cartes_acces_check check (acces in ('aide', 'joueur', 'mj', 'supplement'));

-- les cartes de supplément révélées à toute la table (les deux groupes)
create table if not exists public.revelations (
  carte_id   text primary key references public.cartes (id) on delete cascade,
  revele_le  timestamptz not null default now()
);
alter table public.revelations enable row level security;
drop policy if exists revelations_lecture on public.revelations;
create policy revelations_lecture on public.revelations for select to authenticated using (true);
drop policy if exists revelations_mj on public.revelations;
create policy revelations_mj on public.revelations for all to authenticated
  using ((select public.est_mj())) with check ((select public.est_mj()));
revoke all on public.revelations from anon;
grant select, insert, update, delete on public.revelations to authenticated;

create or replace function public.carte_visible(p_carte text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.est_mj()
      or exists (select 1 from public.cartes c where c.id = p_carte and c.acces = 'aide')
      or exists (select 1 from public.revelations r where r.carte_id = p_carte)
      or exists (select 1 from public.mains m where m.carte_id = p_carte and m.joueur = (select auth.uid()))
      or exists (select 1 from public.cartes_vues v where v.carte_id = p_carte and v.joueur = (select auth.uid()));
$$;

-- le MJ révèle (ou recache) une liste de cartes
create or replace function public.reveler_cartes(p_cartes text[], p_reveler boolean default true)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if not public.est_mj() then raise exception 'Réservé au MJ'; end if;
  if p_reveler then
    insert into public.revelations (carte_id)
    select id from public.cartes where id = any (p_cartes)
    on conflict (carte_id) do nothing;
  else
    delete from public.revelations where carte_id = any (p_cartes);
  end if;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.reveler_cartes(text[], boolean) from public, anon;
grant execute on function public.reveler_cartes(text[], boolean) to authenticated;

-- scan d'une puce d'aide de jeu : une règle de supplément non révélée reste cachée
create or replace function public.scanner_carte(p_carte text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_profil public.profils;
  v_carte  public.cartes;
  v_n      integer;
begin
  select * into v_profil from public.profils where id = (select auth.uid());
  if v_profil.id is null then return 'non_connecte'; end if;
  select * into v_carte from public.cartes where id = p_carte;
  if v_carte.id is null then return 'inconnue'; end if;
  if v_profil.role = 'mj' then return 'mj'; end if;
  if v_carte.acces = 'aide' then return 'aide'; end if;
  if v_carte.acces = 'supplement' then
    return case when exists (select 1 from public.revelations where carte_id = p_carte) then 'aide' else 'cachee' end;
  end if;
  if v_profil.groupe <> 'presentiel' then return 'groupe_foundry'; end if;
  if v_carte.au_scan = 'voir' then
    if exists (select 1 from public.mains where joueur = v_profil.id and carte_id = p_carte) then return 'deja'; end if;
    insert into public.cartes_vues (joueur, carte_id, source) values (v_profil.id, p_carte, 'nfc')
    on conflict (joueur, carte_id) do nothing;
    get diagnostics v_n = row_count;
    return case when v_n > 0 then 'vue' else 'deja_vue' end;
  end if;
  insert into public.mains (joueur, carte_id, source)
  values (v_profil.id, p_carte, 'nfc')
  on conflict (joueur, carte_id) do nothing;
  get diagnostics v_n = row_count;
  return case when v_n > 0 then 'ajoutee' else 'deja' end;
end $$;

-- temps réel : les joueurs voient la règle apparaître dès qu'elle est révélée
do $$ begin
  alter publication supabase_realtime add table public.revelations;
exception when duplicate_object then null; end $$;
alter table public.revelations replica identity full;
