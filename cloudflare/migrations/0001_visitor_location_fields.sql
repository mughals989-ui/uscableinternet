-- Add approximate, IP-derived U.S. visitor location to anonymous analytics sessions.
-- No raw IP address, GPS coordinates, or street address is stored.
ALTER TABLE visitor_sessions ADD COLUMN city TEXT;
ALTER TABLE visitor_sessions ADD COLUMN region TEXT;
ALTER TABLE visitor_sessions ADD COLUMN postal_code TEXT;
