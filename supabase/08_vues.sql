-- =====================================================================
--  Ajout du 31/12/2026 : cartes « vues » (grisées) et cartes « obtenues » (la main)
--  À coller dans Supabase › SQL Editor › New query, puis Run, AVANT d'importer le nouveau catalogue.json.
--  Peut être relancé sans risque.
-- =====================================================================

-- Que fait le scan d'une puce par un joueur : « obtenir » (la carte rejoint sa main) ou « voir » (elle apparaît grisée)
alter table public.cartes add column if not exists au_scan text not null default 'obtenir';
alter table public.cartes drop constraint if exists cartes_au_scan_check;
alter table public.cartes add constraint cartes_au_scan_check check (au_scan in ('obtenir', 'voir'));

-- Les cartes qu'un joueur a vues (une carte obtenue est forcément vue : elle n'a pas besoin de ligne ici)
create table if not exists public.cartes_vues (
  joueur    uuid not null references public.profils (id) on delete cascade,
  carte_id  text not null references public.cartes (id) on delete cascade,
  source    text not null default 'mj' check (source in ('nfc', 'mj', 'lecteur', 'foundry', 'rendue')),
  vu_le     timestamptz not null default now(),
  primary key (joueur, carte_id)
);
create index if not exists cartes_vues_carte_idx on public.cartes_vues (carte_id);
alter table public.cartes_vues enable row level security;
drop policy if exists vues_lecture on public.cartes_vues;
create policy vues_lecture on public.cartes_vues for select to authenticated
  using (joueur = (select auth.uid()) or (select public.est_mj()));
drop policy if exists vues_mj on public.cartes_vues;
create policy vues_mj on public.cartes_vues for all to authenticated
  using ((select public.est_mj())) with check ((select public.est_mj()));
revoke all on public.cartes_vues from anon;
grant select, insert, update, delete on public.cartes_vues to authenticated;

-- Un joueur peut lire une carte qu'il a vue, comme une carte de sa main
create or replace function public.carte_visible(p_carte text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.est_mj()
      or exists (select 1 from public.cartes c where c.id = p_carte and c.acces = 'aide')
      or exists (select 1 from public.mains m where m.carte_id = p_carte and m.joueur = (select auth.uid()))
      or exists (select 1 from public.cartes_vues v where v.carte_id = p_carte and v.joueur = (select auth.uid()));
$$;

-- Une carte qui quitte la main (rendue, reprise, retirée) reste vue
create or replace function public.garder_vue()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.cartes_vues (joueur, carte_id, source)
  values (old.joueur, old.carte_id, 'rendue')
  on conflict (joueur, carte_id) do nothing;
  return old;
end $$;
drop trigger if exists mains_garder_vue on public.mains;
create trigger mains_garder_vue after delete on public.mains
  for each row execute function public.garder_vue();

-- Scan d'une puce par un joueur présentiel : selon la carte, il l'obtient ou la voit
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
  if v_carte.acces = 'aide' then return 'aide'; end if;
  if v_profil.role = 'mj' then return 'mj'; end if;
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

-- Le MJ montre une carte : à quelques joueurs, ou à toute la table présentielle si p_joueurs est vide
create or replace function public.montrer_carte(p_carte text, p_joueurs uuid[] default null, p_source text default 'mj')
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if not public.est_mj() then raise exception 'Réservé au MJ'; end if;
  if not exists (select 1 from public.cartes where id = p_carte) then raise exception 'Carte inconnue'; end if;
  insert into public.cartes_vues (joueur, carte_id, source)
  select p.id, p_carte, case when p_source in ('mj', 'lecteur', 'foundry') then p_source else 'mj' end
    from public.profils p
   where p.role = 'joueur'
     and (case when coalesce(array_length(p_joueurs, 1), 0) = 0 then p.groupe = 'presentiel' else p.id = any (p_joueurs) end)
     and not exists (select 1 from public.mains m where m.joueur = p.id and m.carte_id = p_carte)
  on conflict (joueur, carte_id) do update set vu_le = now(), source = excluded.source;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke execute on function public.montrer_carte(text, uuid[], text), public.garder_vue() from public, anon;
grant execute on function public.montrer_carte(text, uuid[], text) to authenticated;

-- Temps réel : le téléphone du joueur est prévenu quand le MJ lui montre une carte
do $$ begin
  alter publication supabase_realtime add table public.cartes_vues;
exception when duplicate_object then null; end $$;
alter table public.cartes_vues replica identity full;
