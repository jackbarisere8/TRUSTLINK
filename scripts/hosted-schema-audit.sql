-- Read-only schema/privilege evidence. Never selects account or transaction data.
SELECT jsonb_build_object(
  'migration_versions', (SELECT jsonb_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations),
  'rls_missing', (SELECT coalesce(jsonb_agg(c.relname), '[]'::jsonb) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity)),
  'browser_table_grants', (SELECT coalesce(jsonb_agg(jsonb_build_object('role',grantee,'table',table_name,'privilege',privilege_type)), '[]'::jsonb) FROM information_schema.role_table_grants WHERE table_schema='public' AND grantee IN ('anon','authenticated')),
  'browser_function_grants', (SELECT coalesce(jsonb_agg(jsonb_build_object('role',r.rolname,'function',p.proname)), '[]'::jsonb) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN pg_roles r WHERE n.nspname='public' AND r.rolname IN ('anon','authenticated') AND p.proname LIKE 'tl_%' AND has_function_privilege(r.oid,p.oid,'EXECUTE')),
  'unvalidated_constraints', (SELECT coalesce(jsonb_agg(jsonb_build_object('table',c.conrelid::regclass::text,'constraint',c.conname)), '[]'::jsonb) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='public' AND NOT c.convalidated),
  'uuid_compatibility_function', pg_get_functiondef('public.uuid_generate_v4()'::regprocedure),
  'participant_validation_triggers', (SELECT jsonb_agg(jsonb_build_object('name',p.proname,'security_definer',p.prosecdef,'settings',p.proconfig)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('tl_check_job_participants_from_job','tl_check_job_participants_from_participant'))
) AS audit;
