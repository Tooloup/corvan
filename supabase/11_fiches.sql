-- =====================================================================
--  Ajout du 31/12/2026 : fiche du personnage de campagne (utilisée par les Escarmouches)
--  À coller dans Supabase › SQL Editor › New query, puis Run. Peut être relancé sans risque.
--  Le joueur présentiel remplit sa fiche ; le MJ peut corriger toutes les fiches.
--  La fiche d'un joueur Foundry viendra de son personnage Foundry : lui ne peut pas la modifier ici.
-- =====================================================================

-- Le nom du personnage reste dans profils.personnage : il n'est pas recopié ici.
create table if not exists public.fiches (
  joueur      uuid primary key references public.profils (id) on delete cascade,
  accord      text not null default '' check (accord in ('', 'e')),
  peuple      text not null check (peuple in ('Humain', 'Elfe', 'Demi-elfe', 'Nain', 'Halfelin', 'Lycan', 'Orque', 'Gobelin')),
  profession  text not null check (profession in ('cavalier', 'chasseur', 'colporteur', 'druide', 'guerrier', 'menestrel', 'sorcier', 'voleur')),
  seconde     text not null default '' check (seconde in ('', 'cavalier', 'chasseur', 'colporteur', 'druide', 'guerrier', 'menestrel', 'sorcier', 'voleur')),
  force       integer not null check (force between 1 and 6),
  agilite     integer not null check (agilite between 1 and 6),
  esprit      integer not null check (esprit between 1 and 6),
  empathie    integer not null check (empathie between 1 and 6),
  melee       integer not null check (melee between 0 and 5),
  tir         integer not null check (tir between 0 and 5),
  armure      integer not null check (armure between 0 and 2),
  ligne       text not null check (ligne in ('contact', 'distance')),
  modifie_le  timestamptz not null default now()
);
alter table public.fiches enable row level security;

-- Lecture : sa propre fiche, ou toutes pour le MJ. Aucune écriture directe : tout passe par la fonction ci-dessous.
drop policy if exists fiches_lecture on public.fiches;
create policy fiches_lecture on public.fiches for select to authenticated
  using (joueur = (select auth.uid()) or (select public.est_mj()));
revoke all on public.fiches from anon, authenticated;
grant select on public.fiches to authenticated;

create or replace function public.enregistrer_fiche(p_joueur uuid, p_fiche jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_moi    uuid := (select auth.uid());
  v_mj     boolean := coalesce(public.est_mj(), false);
  v_groupe text;
  v_nom    text := left(btrim(regexp_replace(coalesce(p_fiche ->> 'nom', ''), '[<>&"]', '', 'g')), 28);
begin
  if v_moi is null then raise exception 'Non connecté'; end if;
  if p_joueur is distinct from v_moi and not v_mj then raise exception 'Réservé au MJ'; end if;
  select groupe into v_groupe from public.profils where id = p_joueur;
  if not found then raise exception 'Joueur inconnu'; end if;
  if v_groupe = 'foundry' and not v_mj then
    raise exception 'La fiche d''un joueur Foundry suit son personnage dans Foundry';
  end if;
  if v_nom = '' then raise exception 'Il manque le nom du personnage'; end if;

  insert into public.fiches (joueur, accord, peuple, profession, seconde, force, agilite, esprit, empathie, melee, tir, armure, ligne)
  values (p_joueur, coalesce(p_fiche ->> 'accord', ''), p_fiche ->> 'peuple', p_fiche ->> 'profession', coalesce(p_fiche ->> 'seconde', ''),
          (p_fiche ->> 'force')::integer, (p_fiche ->> 'agilite')::integer, (p_fiche ->> 'esprit')::integer, (p_fiche ->> 'empathie')::integer,
          (p_fiche ->> 'melee')::integer, (p_fiche ->> 'tir')::integer, (p_fiche ->> 'armure')::integer, p_fiche ->> 'ligne')
  on conflict (joueur) do update set
    accord = excluded.accord, peuple = excluded.peuple, profession = excluded.profession, seconde = excluded.seconde,
    force = excluded.force, agilite = excluded.agilite, esprit = excluded.esprit, empathie = excluded.empathie,
    melee = excluded.melee, tir = excluded.tir, armure = excluded.armure, ligne = excluded.ligne, modifie_le = now();
  update public.profils set personnage = v_nom where id = p_joueur and personnage is distinct from v_nom;
end $$;
revoke execute on function public.enregistrer_fiche(uuid, jsonb) from public, anon;
grant execute on function public.enregistrer_fiche(uuid, jsonb) to authenticated;
