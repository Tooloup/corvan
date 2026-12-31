-- Ajout du 29/12/2026 : un joueur peut rendre des cartes de sa main.
-- À coller dans Supabase › SQL Editor › New query, puis Run (sans risque si on le relance).

-- Un joueur du groupe présentiel rend une ou plusieurs cartes de sa main (le site demande confirmation).
create or replace function public.rendre_cartes(p_cartes text[])
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if (select auth.uid()) is null then raise exception 'Non connecté'; end if;
  if exists (select 1 from public.profils where id = (select auth.uid()) and groupe = 'foundry') then
    raise exception 'La main d''un joueur Foundry suit son personnage dans Foundry';
  end if;
  delete from public.mains where joueur = (select auth.uid()) and carte_id = any (p_cartes);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke execute on function public.rendre_cartes(text[]) from public, anon;
grant execute on function public.rendre_cartes(text[]) to authenticated;
