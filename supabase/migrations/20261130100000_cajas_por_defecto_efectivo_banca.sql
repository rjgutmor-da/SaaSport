-- Migración Fase 3: Precargar automáticamente las cuentas 'Efectivo' y 'Banca'
-- EXCLUSIVAMENTE para escuelas nuevas al momento de su creación (todos los planes),
-- sin tocar ni modificar ninguna escuela existente.

CREATE OR REPLACE FUNCTION private.asegurar_cajas_por_defecto_escuela(p_escuela_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_escuela_id IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.cajas_bancos cb
    WHERE cb.escuela_id = p_escuela_id
  ) THEN
    INSERT INTO public.cajas_bancos (
      escuela_id, nombre, tipo, activo, saldo_actual, orden, es_predeterminada
    ) VALUES
      (p_escuela_id, 'Efectivo', 'caja_chica', true, 0, 1, true),
      (p_escuela_id, 'Banca', 'cuenta_bancaria', true, 0, 2, false);
  END IF;
END;
$$;

-- Mantener compatibilidad con la función previa usada por Fase 1 delegando a la nueva
CREATE OR REPLACE FUNCTION private.asegurar_cajas_por_defecto_lite(p_escuela_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
BEGIN
  PERFORM private.asegurar_cajas_por_defecto_escuela(p_escuela_id);
END;
$$;

-- Al crear una nueva escuela en public.escuelas, sembrar su plan inicial y sus 2 cajas ('Efectivo' y 'Banca')
CREATE OR REPLACE FUNCTION private.fn_seed_plan_nueva_escuela()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
BEGIN
  INSERT INTO public.escuelas_plan (
    escuela_id, plan_id, addon_perfil_medico, addon_ficha_deportiva
  ) VALUES (
    NEW.id,
    'combo_basico',
    COALESCE(NEW.ficha_medica_habilitada, false),
    COALESCE(NEW.ficha_tecnica_habilitada, false)
  )
  ON CONFLICT (escuela_id) DO NOTHING;

  PERFORM private.asegurar_cajas_por_defecto_escuela(NEW.id);

  RETURN NEW;
END;
$$;

-- En escuelas existentes: solo si en algún momento una escuela pasa a SaaSport Lite y jamás tuvo cajas creadas
CREATE OR REPLACE FUNCTION private.fn_after_upsert_escuelas_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_es_lite boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    UPDATE public.escuelas
    SET ficha_medica_habilitada = NEW.addon_perfil_medico,
        ficha_tecnica_habilitada = NEW.addon_ficha_deportiva
    WHERE id = NEW.escuela_id
      AND (
        ficha_medica_habilitada IS DISTINCT FROM NEW.addon_perfil_medico
        OR ficha_tecnica_habilitada IS DISTINCT FROM NEW.addon_ficha_deportiva
      );
  END IF;

  SELECT cp.incluye_saasport_lite
  INTO v_es_lite
  FROM public.catalogo_planes cp
  WHERE cp.id = NEW.plan_id;

  IF COALESCE(v_es_lite, false) THEN
    PERFORM private.asegurar_cajas_por_defecto_escuela(NEW.escuela_id);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.asegurar_cajas_por_defecto_escuela(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.asegurar_cajas_por_defecto_lite(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.fn_seed_plan_nueva_escuela() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.fn_after_upsert_escuelas_plan() FROM PUBLIC, anon, authenticated;
