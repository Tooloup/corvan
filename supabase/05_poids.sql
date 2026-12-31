-- Ajout du 30/12/2026 : colonne « Poids » des cartes (Minuscule, Léger, Normal, Lourd, nombre…).
-- À coller dans Supabase › SQL Editor › New query, puis Run, AVANT d'importer le nouveau catalogue.json.
alter table public.cartes add column if not exists poids text;
