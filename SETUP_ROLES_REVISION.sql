ALTER TABLE vendors ADD COLUMN IF NOT EXISTS role text;
UPDATE vendors SET role = 'vendeur' WHERE role IS NULL OR trim(role) = '';
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS revision_km integer;
