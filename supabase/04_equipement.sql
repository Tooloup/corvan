-- Ajout du 29/12/2026 : équipement porté par les joueurs.
-- À coller dans Supabase › SQL Editor › New query, puis Run (sans risque si on le relance).

-- Équipement porté : chaque carte de la main peut occuper une ou plusieurs cases (« main_d », « main_d+main_g+armure »…).
alter table public.mains add column if not exists porte text;

create or replace function public.equiper_cartes(p_cartes text[], p_portes text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Non connecté'; end if;
  if exists (select 1 from public.profils where id = (select auth.uid()) and groupe = 'foundry') then
    raise exception 'L''équipement d''un joueur Foundry suit son personnage dans Foundry';
  end if;
  if coalesce(array_length(p_cartes, 1), 0) <> coalesce(array_length(p_portes, 1), 0) then raise exception 'Listes de tailles différentes'; end if;
  for i in 1 .. coalesce(array_length(p_cartes, 1), 0) loop
    update public.mains set porte = nullif(left(p_portes[i], 80), '')
     where joueur = (select auth.uid()) and carte_id = p_cartes[i];
  end loop;
end $$;
revoke execute on function public.equiper_cartes(text[], text[]) from public, anon;
grant execute on function public.equiper_cartes(text[], text[]) to authenticated;
