-- Hosted Phase 1 audit: newer application RPCs inherited PUBLIC EXECUTE.
-- Preserve existing effective service-role access; remove browser-role access.
BEGIN;

DO $migration$
DECLARE
  routine record;
  signature text;
BEGIN
  FOR routine IN
    SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS arguments
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prokind='f' AND left(p.proname,3)='tl_'
  LOOP
    signature := format('public.%I(%s)', routine.proname, routine.arguments);
    -- Some older RPCs granted only PUBLIC; don't break server calls when
    -- removing that inherited privilege, or broaden a previously denied RPC.
    IF has_function_privilege('service_role', routine.oid, 'EXECUTE') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', signature);
    END IF;
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', signature);
  END LOOP;
END
$migration$;

-- Future functions created by this migration role require explicit grants.
-- A schema-local revoke cannot remove PostgreSQL's global PUBLIC default.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

COMMIT;
