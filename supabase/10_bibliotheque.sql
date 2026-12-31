-- =====================================================================
--  Ajout du 31/12/2026 : la bibliothèque (PDF des livres et des scénarios)
--  À coller dans Supabase › SQL Editor › New query, puis Run. Peut être relancé sans risque :
--  il ajoute les documents manquants et ne touche pas aux droits que tu as déjà changés dans le site.
-- =====================================================================

-- Les PDF restent dans le compartiment PRIVÉ corvan-prive ; « fichier » est leur nom là-bas.
create table if not exists public.documents (
  id       text primary key,
  titre    text not null,
  dossier  text not null,
  fichier  text not null,
  octets   bigint,
  acces    text not null default 'mj' check (acces in ('mj', 'joueurs')),
  ordre    integer not null default 0
);
alter table public.documents enable row level security;
drop policy if exists documents_lecture on public.documents;
create policy documents_lecture on public.documents for select to authenticated
  using (acces = 'joueurs' or (select public.est_mj()));
drop policy if exists documents_mj on public.documents;
create policy documents_mj on public.documents for all to authenticated
  using ((select public.est_mj())) with check ((select public.est_mj()));
revoke all on public.documents from anon;
grant select, insert, update, delete on public.documents to authenticated;

-- Signets : chacun les siens
create table if not exists public.signets (
  id        bigint generated always as identity primary key,
  joueur    uuid not null default auth.uid() references public.profils (id) on delete cascade,
  document  text not null references public.documents (id) on delete cascade,
  page      integer not null check (page > 0),
  titre     text,
  cree_le   timestamptz not null default now()
);
create index if not exists signets_joueur_idx on public.signets (joueur, document);
alter table public.signets enable row level security;
drop policy if exists signets_siens on public.signets;
create policy signets_siens on public.signets for all to authenticated
  using (joueur = (select auth.uid())) with check (joueur = (select auth.uid()));
revoke all on public.signets from anon;
grant select, insert, update, delete on public.signets to authenticated;

-- Les documents (Manuel du joueur ouvert aux joueurs, le reste au MJ seul)
insert into public.documents (id, titre, dossier, fichier, octets, acces, ordre) values
  ('manuel-joueur', 'Manuel du joueur', 'Livres officiels', 'pdf/1 - Livres officiels/FBL-01_Manuel du joueur.pdf', 19607921, 'joueurs', 0),
  ('guide-mj', 'Guide du maître de jeu', 'Livres officiels', 'pdf/1 - Livres officiels/FBL-01_Guide du maître de jeu.pdf', 25209957, 'mj', 1),
  ('legendes', 'Légendes & aventuriers', 'Livres officiels', 'pdf/1 - Livres officiels/FBL-01_Légendes & aventuriers.pdf', 8322429, 'mj', 2),
  ('carte', 'La carte des Contrées interdites', 'Livres officiels', 'pdf/1 - Livres officiels/FBL-01_Carte.pdf', 9887727, 'mj', 3),
  ('autocollants', 'Les autocollants de la carte', 'Livres officiels', 'pdf/1 - Livres officiels/FBL-01_Stickers.pdf', 2477089, 'mj', 4),
  ('livre-betes-vo', 'The Book of Beasts (VO)', 'Livres officiels', 'pdf/1 - Livres officiels/Forbidden Lands_ The Book of Beasts.pdf', 16997272, 'mj', 5),
  ('livre-betes-fr', 'Le Livre des Bêtes : aide de jeu (FR)', 'Livres officiels', 'pdf/1 - Livres officiels/Traduction Claude/Le Livre des Bêtes - aide de jeu (FR).pdf', 281442, 'mj', 6),
  ('carte-gratuite', 'Carte (téléchargement gratuit)', 'Téléchargements gratuits', 'pdf/1 - Livres officiels/Téléchargements gratuits/FBL-Carte.pdf', 2715171, 'mj', 7),
  ('meix', 'Site d''aventure : Meix', 'Téléchargements gratuits', 'pdf/1 - Livres officiels/Téléchargements gratuits/FBL_Site d''aventure-Meix.pdf', 7248657, 'mj', 8),
  ('feuille-forteresse', 'Feuille de forteresse', 'Téléchargements gratuits', 'pdf/1 - Livres officiels/Téléchargements gratuits/FBL_feuille_de_forteresse.pdf', 856755, 'mj', 9),
  ('chatiment', 'Le Châtiment du Corbeau', 'Scénarios', 'pdf/2 - Scénarios/5 - Le Châtiment du Corbeau/Scénario/FBL-05-Le Châtiment du Corbeau.pdf', 27934632, 'mj', 10),
  ('quetzel', 'La Flèche de Quetzel', 'Scénarios', 'pdf/2 - Scénarios/6 - La Flèche de Quetzel/Scénario/FBL-08_LaFlecheDeQuetzel.pdf', 9701657, 'mj', 11),
  ('crypte', 'La Crypte du Mage Mellifié', 'Scénarios', 'pdf/2 - Scénarios/7 - La Crypte du Mage Mellifié/Scénario/FBL-10_LaCryteDuMageMellifie.pdf', 9945219, 'mj', 12),
  ('rp-joueur-fr', 'Reforged Power : livret du joueur 3.3 (FR)', 'Reforged Power', 'pdf/4 - Reforged Power/Traduction Claude/Reforged Power - Livret du joueur 3.3 (FR).pdf', 1366052, 'mj', 13),
  ('rp-mj-fr', 'Reforged Power : livret du MJ 3.2 (FR)', 'Reforged Power', 'pdf/4 - Reforged Power/Traduction Claude/Reforged Power - Livret du MJ 3.2 (FR).pdf', 1019617, 'mj', 14),
  ('rp-bonus-fr', 'Reforged Power : contenu bonus 3.2 (FR)', 'Reforged Power', 'pdf/4 - Reforged Power/Traduction Claude/Reforged Power - Contenu bonus 3.2 (FR).pdf', 47595, 'mj', 15),
  ('rp-joueur-vo', 'Reforged Power : Player''s Booklet 3.3 (VO)', 'Reforged Power', 'pdf/4 - Reforged Power/498681-ReforgedPower_PlayersBooklet_3.3.REDUCEDSIZE.pdf', 3262026, 'mj', 16),
  ('rp-mj-vo', 'Reforged Power : Gamemaster''s Booklet 3.2 (VO)', 'Reforged Power', 'pdf/4 - Reforged Power/498681-ReforgedPower_GamemastersBooklet_3.2.REDUCEDSIZE.pdf', 2077990, 'mj', 17),
  ('rp-bonus-vo', 'Reforged Power : Bonus Content 3.2 (VO)', 'Reforged Power', 'pdf/4 - Reforged Power/498681-ReforgedPower_BonusContent_3.2.PDFA.REDUCEDSIZE.pdf', 227315, 'mj', 18),
  ('rp-fiches', 'Reforged Power : fiches (noir et blanc)', 'Reforged Power', 'pdf/4 - Reforged Power/498681-ReforgedPower_Sheets_BW_2.0.pdf.pdf', 5701676, 'mj', 19)
on conflict (id) do update set titre = excluded.titre, dossier = excluded.dossier, fichier = excluded.fichier,
  octets = excluded.octets, ordre = excluded.ordre;
