-- Restringir a `authenticated` todas las políticas RLS en `public` que invocan
-- `current_user_escuela_id()` y seguían declaradas `TO public` (incluyendo `anon`).
-- Dado que `public.current_user_escuela_id()` solo permite ejecución a `authenticated`
-- y `service_role`, evaluar estas políticas como `anon` arrojaba:
-- `permission denied for function current_user_escuela_id`.
DO $$
DECLARE
  v_pol record;
BEGIN
  FOR v_pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND roles = ARRAY['public']::name[]
      AND (
        COALESCE(qual, '') ILIKE '%current_user_escuela_id%'
        OR COALESCE(with_check, '') ILIKE '%current_user_escuela_id%'
      )
  LOOP
    EXECUTE format(
      'ALTER POLICY %I ON %I.%I TO authenticated;',
      v_pol.policyname,
      v_pol.schemaname,
      v_pol.tablename
    );
  END LOOP;
END $$;
