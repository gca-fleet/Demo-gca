-- Documents checklist prêts « Voitures de courtoisie »
-- À exécuter une fois dans Supabase SQL Editor

ALTER TABLE reservations ADD COLUMN IF NOT EXISTS docs_verifies jsonb DEFAULT '{}'::jsonb;
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS docs_extra jsonb DEFAULT '{}'::jsonb;
