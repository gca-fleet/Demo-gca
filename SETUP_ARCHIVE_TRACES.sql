-- Archivage avec traces planning + confirmation Drive — à exécuter une fois dans Supabase SQL Editor

-- 1) Marqueur d'archivage sur les réservations (trace planning sans détail)
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS reservations_archived_idx ON reservations (archived);

-- 2) IDs des prêts liés à un ZIP Drive (pour confirmer l'archivage après vérif)
ALTER TABLE drive_outbox ADD COLUMN IF NOT EXISTS resa_ids jsonb;
ALTER TABLE drive_outbox ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;
