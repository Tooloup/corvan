-- Ajout du 30/12/2026 : toutes les colonnes de l'Excel dans le site.
-- À coller dans Supabase › SQL Editor › New query, puis Run, AVANT d'importer le nouveau catalogue.json (sans risque si on le relance).

-- Toutes les autres colonnes de l'Excel (caractéristiques, prix, effets, textes…), rangées par nom de colonne
alter table public.cartes add column if not exists details jsonb;

-- « Texte MJ » des cartes : table à part, que seul le MJ peut lire
create table if not exists public.notes_mj (
  carte_id text primary key references public.cartes(id) on delete cascade,
  texte    text not null
);
alter table public.notes_mj enable row level security;
drop policy if exists notes_mj_mj on public.notes_mj;
create policy notes_mj_mj on public.notes_mj for all to authenticated
  using ((select public.est_mj())) with check ((select public.est_mj()));
revoke all on public.notes_mj from anon;
grant select, insert, update, delete on public.notes_mj to authenticated;
