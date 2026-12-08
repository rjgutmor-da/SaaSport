-- Permite editar horario y nombre de grupos en planificación anual con validaciones
-- contra colisiones y sincroniza el nombre maestro al activar la gestión.

CREATE OR REPLACE FUNCTION public.rpc_guardar_planificacion_gestion(p_gestion_id uuid, p_plan jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor public.usuarios%ROWTYPE;
  v_gestion public.gestiones_deportivas%ROWTYPE;
  v_elem jsonb;
  v_gg public.grupos_gestion%ROWTYPE;
  v_grupo_gestion_id uuid;
  v_nuevo_nombre varchar;
  v_nuevo_horario_id uuid;
  v_nueva_hora varchar;
  v_nueva_sucursal_id uuid;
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

  FOR v_elem IN
    SELECT value FROM jsonb_array_elements(COALESCE(p_plan->'grupos', p_plan->'canchas', '[]'::jsonb)) AS t(value)
  LOOP
    v_grupo_gestion_id := NULLIF(btrim(COALESCE(v_elem->>'id', '')), '')::uuid;
    IF v_grupo_gestion_id IS NULL THEN
      RAISE EXCEPTION 'El grupo de la planificación no pertenece a la gestión.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_gg
    FROM public.grupos_gestion
    WHERE id = v_grupo_gestion_id
      AND escuela_id = v_actor.escuela_id
      AND gestion_id = v_gestion.id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'El grupo de la planificación no pertenece a la gestión.' USING ERRCODE = '22023';
    END IF;

    IF v_elem ? 'nombre_snapshot' THEN
      v_nuevo_nombre := btrim(COALESCE(v_elem->>'nombre_snapshot', ''));
      IF v_nuevo_nombre = '' THEN
        RAISE EXCEPTION 'El nombre del grupo es obligatorio.' USING ERRCODE = '22023';
      END IF;
      IF EXISTS (
        SELECT 1 FROM public.grupos g
        WHERE g.escuela_id = v_actor.escuela_id
          AND lower(btrim(g.nombre)) = lower(v_nuevo_nombre)
          AND g.id IS DISTINCT FROM v_gg.grupo_id
      ) THEN
        RAISE EXCEPTION 'Ya existe otro grupo en el historial de la escuela con ese nombre. Usá "+ Nuevo grupo" o elegí un nombre distinto.' USING ERRCODE = '23505';
      END IF;
    ELSE
      v_nuevo_nombre := v_gg.nombre_snapshot;
    END IF;

    IF v_elem ? 'horario_id' THEN
      v_nuevo_horario_id := NULLIF(btrim(COALESCE(v_elem->>'horario_id', '')), '')::uuid;
      IF v_nuevo_horario_id IS NULL THEN
        v_nueva_hora := NULL;
      ELSE
        SELECT h.hora INTO v_nueva_hora
        FROM public.horarios h
        WHERE h.id = v_nuevo_horario_id AND h.escuela_id = v_actor.escuela_id;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'El horario seleccionado no pertenece a tu escuela.' USING ERRCODE = '22023';
        END IF;
      END IF;
    ELSE
      v_nuevo_horario_id := v_gg.horario_id;
      v_nueva_hora := v_gg.hora_snapshot;
    END IF;

    v_nueva_sucursal_id := COALESCE(NULLIF(btrim(COALESCE(v_elem->>'sucursal_id', '')), '')::uuid, v_gg.sucursal_id);
    IF v_nueva_sucursal_id IS DISTINCT FROM v_gg.sucursal_id AND v_nueva_sucursal_id IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.sucursales s
        WHERE s.id = v_nueva_sucursal_id AND s.escuela_id = v_actor.escuela_id
      ) THEN
        RAISE EXCEPTION 'La sucursal seleccionada no pertenece a tu escuela.' USING ERRCODE = '22023';
      END IF;
    END IF;

    UPDATE public.grupos_gestion
    SET nombre_snapshot = v_nuevo_nombre,
        hora_snapshot = v_nueva_hora,
        sucursal_id = v_nueva_sucursal_id,
        horario_id = v_nuevo_horario_id,
        updated_at = now()
    WHERE id = v_gg.id AND gestion_id = v_gestion.id;
    v_grupos := v_grupos + 1;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM public.grupos_gestion gg
    WHERE gg.gestion_id = v_gestion.id
    GROUP BY lower(btrim(gg.nombre_snapshot))
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'No puede haber dos grupos con el mismo nombre en la misma gestión.' USING ERRCODE = '23505';
  END IF;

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

CREATE OR REPLACE FUNCTION public.rpc_activar_gestion(p_gestion_id uuid)
 RETURNS TABLE(alumnos_migrados integer, alumnos_no_continuan integer, grupos_activados integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor public.usuarios%ROWTYPE;
  v_target public.gestiones_deportivas%ROWTYPE;
  v_actual public.gestiones_deportivas%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_pendientes integer;
  v_gg record;
  v_grupo_id uuid;
BEGIN
  SELECT * INTO v_actor FROM public.usuarios
  WHERE id = auth.uid() AND activo IS TRUE;
  IF NOT FOUND OR v_actor.rol <> 'SuperAdministrador' THEN
    RAISE EXCEPTION 'Solo un SuperAdministrador activo puede activar una gestión.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_target FROM public.gestiones_deportivas
  WHERE id = p_gestion_id AND escuela_id = v_actor.escuela_id
  FOR UPDATE;
  IF NOT FOUND OR v_target.estado <> 'planificacion' THEN
    RAISE EXCEPTION 'La gestión no está en planificación.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_actual FROM public.gestiones_deportivas
  WHERE escuela_id = v_actor.escuela_id AND estado = 'activa'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La escuela no tiene una gestión activa para cerrar.' USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*) INTO v_pendientes
  FROM public.alumnos a
  WHERE a.escuela_id = v_actor.escuela_id
    AND a.archivado IS NOT TRUE
    AND NOT EXISTS (
      SELECT 1 FROM public.alumnos_grupos ag
      WHERE ag.alumno_id = a.id AND ag.gestion_id = v_target.id
        AND ag.estado = 'planificada' AND ag.decision IN ('migrara', 'no_continua')
    );
  IF v_pendientes > 0 THEN
    RAISE EXCEPTION 'Hay % alumno(s) sin decisión de migración.', v_pendientes USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.grupos g WHERE g.escuela_id=v_actor.escuela_id ORDER BY g.id FOR UPDATE;

  -- Materializar en public.grupos los grupos creados únicamente en la planificación.
  FOR v_gg IN
    SELECT * FROM public.grupos_gestion
    WHERE gestion_id = v_target.id AND grupo_id IS NULL
    ORDER BY nombre_snapshot
  LOOP
    SELECT g.id INTO v_grupo_id
    FROM public.grupos g
    WHERE g.escuela_id = v_actor.escuela_id
      AND lower(btrim(g.nombre)) = lower(btrim(v_gg.nombre_snapshot))
    LIMIT 1;

    IF FOUND THEN
      UPDATE public.grupos
      SET activo = TRUE,
          sucursal_id = COALESCE(v_gg.sucursal_id, sucursal_id),
          updated_at = v_now
      WHERE id = v_grupo_id;
    ELSE
      INSERT INTO public.grupos (nombre, escuela_id, sucursal_id, activo)
      VALUES (btrim(v_gg.nombre_snapshot), v_actor.escuela_id, v_gg.sucursal_id, TRUE)
      RETURNING id INTO v_grupo_id;
    END IF;

    UPDATE public.grupos_gestion
    SET grupo_id = v_grupo_id, updated_at = v_now
    WHERE id = v_gg.id;
  END LOOP;

  IF EXISTS (SELECT 1 FROM public.grupos_gestion gg WHERE gg.gestion_id=v_target.id
    AND gg.grupo_id IS NOT NULL GROUP BY gg.grupo_id HAVING count(*)>1) THEN
    RAISE EXCEPTION 'Cada grupo debe tener una sola configuración vigente.' USING ERRCODE='22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.grupos_gestion gg
    JOIN public.grupos otro
      ON otro.escuela_id = v_actor.escuela_id
     AND lower(btrim(otro.nombre)) = lower(btrim(gg.nombre_snapshot))
     AND otro.id IS DISTINCT FROM gg.grupo_id
    WHERE gg.gestion_id = v_target.id
      AND gg.grupo_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Uno de los grupos renombrados coincide con otro grupo existente en la escuela. Revisá los nombres antes de activar.' USING ERRCODE = '23505';
  END IF;

  UPDATE public.gestiones_deportivas
  SET estado = 'cerrada', updated_at = v_now
  WHERE id = v_actual.id;
  UPDATE public.alumnos_grupos
  SET estado = 'cerrada', vigente_hasta = v_now, updated_at = v_now
  WHERE gestion_id = v_actual.id AND estado = 'activa';
  UPDATE public.entrenadores_grupos
  SET estado = 'cerrada', vigente_hasta = v_now, updated_at = v_now
  WHERE gestion_id = v_actual.id AND estado = 'activa';

  UPDATE public.alumnos_grupos
  SET estado = CASE WHEN decision = 'migrara' THEN 'activa' ELSE 'cerrada' END,
      vigente_desde = CASE WHEN decision = 'migrara' THEN v_now ELSE vigente_desde END,
      vigente_hasta = CASE WHEN decision = 'migrara' THEN NULL ELSE v_now END,
      updated_at = v_now
  WHERE gestion_id = v_target.id AND estado = 'planificada';

  UPDATE public.entrenadores_grupos
  SET estado = 'activa', vigente_desde = v_now, updated_at = v_now
  WHERE gestion_id = v_target.id AND estado = 'planificada';

  UPDATE public.gestiones_deportivas
  SET estado = 'activa', activada_por = v_actor.id,
      activada_en = v_now, updated_at = v_now
  WHERE id = v_target.id;

  DELETE FROM public.grupos_horarios gh USING public.grupos_gestion gg
  WHERE gg.gestion_id=v_target.id AND gg.grupo_id=gh.grupo_id AND gg.escuela_id=v_actor.escuela_id;
  INSERT INTO public.grupos_horarios(grupo_id,horario_id)
  SELECT gg.grupo_id,gg.horario_id FROM public.grupos_gestion gg
  WHERE gg.gestion_id=v_target.id AND gg.escuela_id=v_actor.escuela_id AND gg.grupo_id IS NOT NULL AND gg.horario_id IS NOT NULL;

  UPDATE public.grupos g
  SET nombre = btrim(gg.nombre_snapshot),
      activo = TRUE,
      sucursal_id = COALESCE(gg.sucursal_id, g.sucursal_id),
      updated_at = v_now
  FROM public.grupos_gestion gg
  WHERE gg.gestion_id = v_target.id
    AND gg.grupo_id = g.id
    AND g.escuela_id = v_actor.escuela_id;

  UPDATE public.grupos g
  SET activo = FALSE, updated_at = v_now
  WHERE g.escuela_id = v_actor.escuela_id
    AND g.activo IS TRUE
    AND NOT EXISTS (
      SELECT 1 FROM public.grupos_gestion gg
      WHERE gg.gestion_id = v_target.id AND gg.grupo_id = g.id
    );

  UPDATE public.alumnos a
  SET archivado = TRUE, archivado_at = v_now,
      updated_at = v_now
  WHERE a.escuela_id = v_actor.escuela_id
    AND a.archivado IS NOT TRUE
    AND EXISTS (
      SELECT 1 FROM public.alumnos_grupos ag
      WHERE ag.alumno_id = a.id AND ag.gestion_id = v_target.id
        AND ag.estado = 'cerrada' AND ag.decision = 'no_continua'
    );

  UPDATE public.alumnos a
  SET grupo_gestion_id = ag.grupo_gestion_id,
      grupo_id = gg.grupo_id,
      horario_id = gg.horario_id,
      profesor_asignado_id = eg.entrenador_id,
      updated_at = v_now
  FROM public.alumnos_grupos ag
  JOIN public.grupos_gestion gg ON gg.id = ag.grupo_gestion_id
  LEFT JOIN public.entrenadores_grupos eg
    ON eg.grupo_gestion_id = gg.id AND eg.estado = 'activa'
  WHERE a.id = ag.alumno_id AND ag.gestion_id = v_target.id
    AND ag.estado = 'activa';
  SELECT COUNT(*) INTO alumnos_migrados
  FROM public.alumnos_grupos WHERE gestion_id = v_target.id AND estado = 'activa';
  SELECT COUNT(*) INTO alumnos_no_continuan
  FROM public.alumnos_grupos WHERE gestion_id = v_target.id AND decision = 'no_continua';
  SELECT COUNT(*) INTO grupos_activados
  FROM public.grupos_gestion WHERE gestion_id = v_target.id;

  INSERT INTO public.audit_log (
    escuela_id, usuario_id, usuario_nombre, accion, modulo, entidad_id, detalle
  ) VALUES (
    v_actor.escuela_id, v_actor.id,
    trim(concat_ws(' ', v_actor.nombres, v_actor.apellidos)),
    'ACTIVAR_GESTION_DEPORTIVA', 'gestiones_deportivas', v_target.id::text,
    jsonb_build_object(
      'anio', v_target.anio,
      'alumnos_migrados', alumnos_migrados,
      'alumnos_no_continuan', alumnos_no_continuan,
      'grupos_activados', grupos_activados
    )
  );
  RETURN QUERY SELECT alumnos_migrados, alumnos_no_continuan, grupos_activados;
END;
$function$;
