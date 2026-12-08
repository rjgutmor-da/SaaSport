-- Permite registrar como "no_continua" en la planificación a alumnos activos
-- que aún no tenían fila en alumnos_grupos para la gestión destino.
CREATE OR REPLACE FUNCTION public.rpc_guardar_planificacion_gestion(p_gestion_id uuid, p_plan jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor public.usuarios%ROWTYPE;
  v_gestion public.gestiones_deportivas%ROWTYPE;
  v_row record;
  v_grupos integer := 0;
  v_alumnos integer := 0;
  v_entrenadores integer := 0;
BEGIN
  SELECT * INTO v_actor FROM public.usuarios
  WHERE id = auth.uid() AND activo IS TRUE;
  IF NOT FOUND OR v_actor.rol <> 'SuperAdministrador' THEN
    RAISE EXCEPTION 'Solo un SuperAdministrador activo puede editar una planificación.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_gestion FROM public.gestiones_deportivas
  WHERE id = p_gestion_id AND escuela_id = v_actor.escuela_id
  FOR UPDATE;
  IF NOT FOUND OR v_gestion.estado <> 'planificacion' THEN
    RAISE EXCEPTION 'La gestión no está disponible para planificación.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(COALESCE(p_plan, '{}'::jsonb)) <> 'object' THEN
    RAISE EXCEPTION 'La planificación debe enviarse como un objeto JSON.' USING ERRCODE = '22023';
  END IF;

  FOR v_row IN SELECT * FROM jsonb_to_recordset(COALESCE(p_plan->'grupos', p_plan->'canchas', '[]'::jsonb)) AS x(
    id uuid, nombre_snapshot varchar, hora_snapshot varchar,
    sucursal_id uuid, grupo_id uuid, cancha_id uuid, horario_id uuid
  ) LOOP
    IF v_row.id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.grupos_gestion
      WHERE id = v_row.id AND escuela_id = v_actor.escuela_id AND gestion_id = v_gestion.id
    ) THEN
      RAISE EXCEPTION 'El grupo de la planificación no pertenece a la gestión.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.grupos_gestion
    SET nombre_snapshot = COALESCE(v_row.nombre_snapshot, nombre_snapshot),
        hora_snapshot = COALESCE(v_row.hora_snapshot, hora_snapshot),
        sucursal_id = COALESCE(v_row.sucursal_id, sucursal_id),
        grupo_id = COALESCE(v_row.grupo_id, v_row.cancha_id, grupo_id),
        horario_id = COALESCE(v_row.horario_id, horario_id),
        updated_at = now()
    WHERE id = v_row.id AND gestion_id = v_gestion.id;
    v_grupos := v_grupos + 1;
  END LOOP;

  FOR v_row IN SELECT * FROM jsonb_to_recordset(COALESCE(p_plan->'alumnos', '[]'::jsonb)) AS x(
    alumno_id uuid, grupo_gestion_id uuid, decision varchar
  ) LOOP
    IF v_row.decision NOT IN ('migrara', 'no_continua', 'pendiente') THEN
      RAISE EXCEPTION 'Decisión de migración inválida.' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.alumnos
      WHERE id = v_row.alumno_id AND escuela_id = v_actor.escuela_id
    ) THEN
      RAISE EXCEPTION 'El alumno de la planificación no pertenece a la escuela.' USING ERRCODE = '42501';
    END IF;
    IF v_row.decision <> 'no_continua' AND v_row.grupo_gestion_id IS NULL THEN
      RAISE EXCEPTION 'Cada alumno que continúa debe tener un grupo destino.' USING ERRCODE = '22023';
    END IF;
    IF v_row.grupo_gestion_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.grupos_gestion
      WHERE id = v_row.grupo_gestion_id AND escuela_id = v_actor.escuela_id AND gestion_id = v_gestion.id
    ) THEN
      RAISE EXCEPTION 'El grupo destino del alumno no pertenece a la gestión.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.alumnos_grupos
    SET grupo_gestion_id = COALESCE(v_row.grupo_gestion_id, grupo_gestion_id),
        decision = v_row.decision,
        updated_at = now()
    WHERE alumno_id = v_row.alumno_id
      AND gestion_id = v_gestion.id;
    IF NOT FOUND AND v_row.grupo_gestion_id IS NOT NULL THEN
      INSERT INTO public.alumnos_grupos (
        escuela_id, alumno_id, grupo_gestion_id, gestion_id, estado,
        decision, motivo, creado_por
      ) VALUES (
        v_actor.escuela_id, v_row.alumno_id, v_row.grupo_gestion_id,
        v_gestion.id, 'planificada', v_row.decision,
        'planificacion_manual', v_actor.id
      );
    END IF;
    v_alumnos := v_alumnos + 1;
  END LOOP;

  FOR v_row IN SELECT * FROM jsonb_to_recordset(COALESCE(p_plan->'entrenadores', '[]'::jsonb)) AS x(
    grupo_gestion_id uuid, entrenador_id uuid
  ) LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.grupos_gestion
      WHERE id = v_row.grupo_gestion_id AND escuela_id = v_actor.escuela_id AND gestion_id = v_gestion.id
    ) THEN
      RAISE EXCEPTION 'El grupo del entrenador no pertenece a la gestión.' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.usuarios u
      JOIN public.grupos_gestion gg ON gg.id = v_row.grupo_gestion_id
      WHERE u.id = v_row.entrenador_id AND u.escuela_id = v_actor.escuela_id
        AND u.activo IS TRUE
        AND (u.rol = 'Entrenador' OR (u.rol = 'Administrador'
          AND (u.sucursal_id IS NULL OR u.sucursal_id = gg.sucursal_id)))
    ) THEN
      RAISE EXCEPTION 'El entrenador de la planificación no es válido.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.entrenadores_grupos
               WHERE grupo_gestion_id = v_row.grupo_gestion_id
                 AND estado = 'planificada') THEN
      UPDATE public.entrenadores_grupos
      SET entrenador_id = v_row.entrenador_id, updated_at = now()
      WHERE grupo_gestion_id = v_row.grupo_gestion_id AND estado = 'planificada';
    ELSE
      INSERT INTO public.entrenadores_grupos (
        escuela_id, entrenador_id, grupo_gestion_id, gestion_id,
        estado, motivo, creado_por
      ) VALUES (
        v_actor.escuela_id, v_row.entrenador_id, v_row.grupo_gestion_id,
        v_gestion.id, 'planificada', 'planificacion_manual', v_actor.id
      );
    END IF;
    v_entrenadores := v_entrenadores + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'gestion_id', v_gestion.id,
    'grupos_actualizados', v_grupos,
    'alumnos_actualizados', v_alumnos,
    'entrenadores_actualizados', v_entrenadores
  );
END;
$function$;
