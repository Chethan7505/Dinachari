-- Create restricted runtime role `app_user` for application queries.
-- Neon's default owner role belongs to `neon_superuser` (which has BYPASSRLS),
-- so it ignores RLS policies even with FORCE ROW LEVEL SECURITY.
-- Password is NOT stored in migrations; set it out-of-band in Neon SQL Editor:
--   ALTER ROLE app_user WITH PASSWORD 'your-strong-random-password';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
        CREATE ROLE "app_user" WITH LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
    ELSE
        ALTER ROLE "app_user" WITH LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
    END IF;
END
$$;

GRANT USAGE ON SCHEMA "public" TO "app_user";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "public" TO "app_user";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA "public" TO "app_user";

-- Ensure future tables and sequences created by the migration owner role are covered.
ALTER DEFAULT PRIVILEGES IN SCHEMA "public"
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "app_user";

ALTER DEFAULT PRIVILEGES IN SCHEMA "public"
    GRANT USAGE, SELECT ON SEQUENCES TO "app_user";
