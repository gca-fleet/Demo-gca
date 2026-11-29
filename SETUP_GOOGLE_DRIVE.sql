-- Archives Google Drive (outbox) — à exécuter une fois dans Supabase SQL Editor
-- Les ZIP archivés depuis l’app sont listés ici ; GitHub Actions les dépose sur Drive.

CREATE TABLE IF NOT EXISTS drive_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  filename text,
  storage_path text,
  resa_count int DEFAULT 0,
  status text DEFAULT 'pending',
  error text,
  drive_file_id text,
  created_at timestamptz DEFAULT now(),
  processed_at timestamptz
);

CREATE INDEX IF NOT EXISTS drive_outbox_status_created_at_idx
  ON drive_outbox (status, created_at);

ALTER TABLE drive_outbox ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS drive_outbox_anon_all ON drive_outbox;
CREATE POLICY drive_outbox_anon_all
  ON drive_outbox
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

INSERT INTO app_settings (key, value)
VALUES ('google_drive_folder_url', '')
ON CONFLICT (key) DO NOTHING;