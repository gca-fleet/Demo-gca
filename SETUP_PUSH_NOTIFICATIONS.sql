-- Notifications Web Push (stockage ≥ 75 %) — à exécuter une fois dans Supabase SQL Editor
-- Stocke les abonnements iPhone/PWA pour les alertes en arrière-plan.

CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint text PRIMARY KEY,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_label text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS push_subscriptions_anon_all ON push_subscriptions;
CREATE POLICY push_subscriptions_anon_all
  ON push_subscriptions
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Dernier palier déjà notifié (évite le spam du cron)
INSERT INTO app_settings (key, value)
VALUES ('storage_push_bucket', '0')
ON CONFLICT (key) DO NOTHING;