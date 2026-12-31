-- Ajout du 30/12/2026 : colonnes « Paquet Foundry » et « Paquet présentiel » des cartes.
-- À coller dans Supabase › SQL Editor › New query, puis Run, AVANT d'importer le nouveau catalogue.json.
alter table public.cartes add column if not exists paquet_foundry boolean not null default false;
alter table public.cartes add column if not exists paquet_presentiel integer not null default 0;
alter table public.cartes add column if not exists paquet_detail text;
