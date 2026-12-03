-- Documents checklist prêts « Voitures de courtoisie »
-- À exécuter une fois dans Supabase SQL Editor

-- Cases cochées par l'agent au départ du prêt (présence dans la voiture)
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS docs_verifies jsonb DEFAULT '{}'::jsonb;

-- Justificatifs déposés sur la fiche véhicule (hors colonnes doc_* historiques)
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS veh_docs_extra jsonb DEFAULT '{}'::jsonb;