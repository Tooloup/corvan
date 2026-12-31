-- (fichier 12 : le 11 est 11_fiches.sql)
-- Ajout du 31/12/2026 : scanner une carte déjà en main ajoute un exemplaire.
-- À coller dans Supabase › SQL Editor › New query, puis Run (sans risque si on le relance).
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
  -- déjà en main : un exemplaire de plus
  update public.mains set quantite = quantite + 1, recu_le = now()
   where joueur = v_profil.id and carte_id = p_carte;
  get diagnostics v_n = row_count;
  if v_n > 0 then return 'exemplaire'; end if;
  insert into public.mains (joueur, carte_id, source) values (v_profil.id, p_carte, 'nfc');
  return 'ajoutee';
end $$;

-- Synchronisation Foundry → site : le module Foundry, connecté avec le compte MJ, recopie la main Foundry
-- d'un joueur du groupe Foundry (carte et nombre d'exemplaires). La main Foundry fait foi.
create or replace function public.regler_main_foundry(p_joueur uuid, p_cartes text[], p_quantites integer[])
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer := 0;
begin
  if not public.est_mj() then raise exception 'Réservé au MJ'; end if;
  if not exists (select 1 from public.profils where id = p_joueur and groupe = 'foundry') then
    raise exception 'Ce joueur n''est pas dans le groupe Foundry';
  end if;
  if coalesce(array_length(p_cartes, 1), 0) <> coalesce(array_length(p_quantites, 1), 0) then raise exception 'Listes de tailles différentes'; end if;
  delete from public.mains m where m.joueur = p_joueur and not (m.carte_id = any (coalesce(p_cartes, '{}')));
  insert into public.mains (joueur, carte_id, quantite, source)
  select p_joueur, c.id, greatest(q.n, 1), 'foundry'
    from unnest(coalesce(p_cartes, '{}'), coalesce(p_quantites, '{}')) as q(id, n)
    join public.cartes c on c.id = q.id
   where q.n > 0
  on conflict (joueur, carte_id) do update
    set quantite = excluded.quantite,
        recu_le  = case when excluded.quantite > public.mains.quantite then now() else public.mains.recu_le end
    where public.mains.quantite <> excluded.quantite;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.regler_main_foundry(uuid, text[], integer[]) from public, anon;
grant execute on function public.regler_main_foundry(uuid, text[], integer[]) to authenticated;
