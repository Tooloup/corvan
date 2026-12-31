-- Ajout du 29/12/2026 : colonne « Emplacement » des cartes (où elles se portent).
-- À coller dans Supabase › SQL Editor › New query, puis Run, AVANT d'importer le nouveau catalogue.json.
-- Sans risque si on le relance.
alter table public.cartes add column if not exists emplacement text;
