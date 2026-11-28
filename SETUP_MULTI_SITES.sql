-- Multi-sites GCA Trucks — à exécuter une fois dans Supabase SQL Editor
-- Colonnes site + seed Marseille + comptes admin (Administrateur GCA + Mohamed FETTAH)

-- 1) Colonnes site (idempotent)
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS site text;
ALTER TABLE vendors ADD COLUMN IF NOT EXISTS site text;
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS site text;
ALTER TABLE reprises ADD COLUMN IF NOT EXISTS site text;

-- 2) Données existantes → site par défaut Marseille
UPDATE vehicles SET site = 'GCA Trucks MARSEILLE' WHERE site IS NULL OR trim(site) = '';
UPDATE vendors SET site = 'GCA Trucks MARSEILLE' WHERE site IS NULL OR trim(site) = '';
UPDATE reservations SET site = 'GCA Trucks MARSEILLE' WHERE site IS NULL OR trim(site) = '';
UPDATE reprises SET site = 'GCA Trucks MARSEILLE' WHERE site IS NULL OR trim(site) = '';

-- 3) Liste des concessions
INSERT INTO app_settings (key, value)
VALUES ('sites', '["GCA Trucks MARSEILLE"]')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

-- 4) Comptes administrateurs
--    - Administrateur GCA : PIN 123456 (ou celui déjà dans admin_pin)
--    - Mohamed FETTAH Directeur : PIN 474747
INSERT INTO app_settings (key, value)
VALUES (
  'admins',
  '[{"id":"admin-default","prenom":"Administrateur","nom":"GCA","pin":"123456","role":"admin"},{"id":"admin-mohamed","prenom":"Mohamed","nom":"FETTAH","pin":"474747","role":"directeur"}]'
)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

-- Optionnel : aligner le PIN admin historique
INSERT INTO app_settings (key, value)
VALUES ('admin_pin', '123456')
ON CONFLICT (key) DO NOTHING;
