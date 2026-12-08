-- Permite crear y quitar grupos directamente dentro del borrador de una gestión
-- en planificación, materializándolos en public.grupos recién al activar.

CREATE OR REPLACE FUNCTION public.rpc_crear_grupo_planificacion(
  p_gestion_id uuid,
  p_nombre character varying,
  p_sucursal_id uuid DEFAULT NULL::uuid,
  p_horario_id uuid DEFAULT NULL::uuid,
  p_entrenador_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor public.usuarios%ROWTYPE;
  v_gestion public.gestiones_deportivas%ROWTYPE;
  v_nombre text := btrim(COALESCE(p_nombre, ''));
  v_hora_snapshot character varying := NULL;
  v_grupo_id uuid := NULL;
  v_nuevo public.grupos_gestion%ROWTYPE;
BEGIN
  SELECT * INTO v_actor
  FROM public.usuarios
  WHERE id = auth.uid() AND activo IS TRUE;

  IF NOT FOUND OR v_actor.rol <> 'SuperAdministrador' THEN
    RAISE EXCEPTION 'Solo un SuperAdministrador activo puede agregar grupos en la planificación.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_gestion
  FROM public.gestiones_deportivas
  WHERE id = p_gestion_id AND escuela_id = v_actor.escuela_id
  FOR UPDATE;

  IF NOT FOUND OR v_gestion.estado <> 'planificacion' THEN
    RAISE EXCEPTION 'La gestión no está disponible para planificación.' USING ERRCODE = '22023';
  END IF;

  IF v_nombre = '' THEN
    RAISE EXCEPTION 'El nombre del grupo es obligatorio.' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.grupos_gestion gg
    WHERE gg.gestion_id = v_gestion.id
      AND lower(btrim(gg.nombre_snapshot)) = lower(v_nombre)
  ) THEN
    RAISE EXCEPTION 'Ya existe un grupo con ese nombre en esta gestión.' USING ERRCODE = '23505';
  END IF;

  IF p_sucursal_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sucursales s
    WHERE s.id = p_sucursal_id AND s.escuela_id = v_actor.escuela_id
  ) THEN
    RAISE EXCEPTION 'La sucursal seleccionada no pertenece a tu escuela.' USING ERRCODE = '22023';
  END IF;

  IF p_horario_id IS NOT NULL THEN
    SELECT h.hora INTO v_hora_snapshot
    FROM public.horarios h
    WHERE h.id = p_horario_id AND h.escuela_id = v_actor.escuela_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'El horario seleccionado no pertenece a tu escuela.' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_entrenador_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.usuarios u
    WHERE u.id = p_entrenador_id
      AND u.escuela_id = v_actor.escuela_id
      AND u.activo IS TRUE
      AND (
        u.rol = 'Entrenador'
        OR (
          u.rol = 'Administrador'
          AND (u.sucursal_id IS NULL OR u.sucursal_id = p_sucursal_id)
        )
      )
  ) THEN
    RAISE EXCEPTION 'El profesor seleccionado no es válido para la sucursal del grupo.' USING ERRCODE = '22023';
  END IF;

  -- Reutilizar el grupo maestro solo si ya existía y no está ocupado en esta planificación.
  SELECT g.id INTO v_grupo_id
  FROM public.grupos g
  WHERE g.escuela_id = v_actor.escuela_id
    AND lower(btrim(g.nombre)) = lower(v_nombre)
    AND NOT EXISTS (
      SELECT 1 FROM public.grupos_gestion gg
      WHERE gg.gestion_id = v_gestion.id AND gg.grupo_id = g.id
    )
  LIMIT 1;

  INSERT INTO public.grupos_gestion (
    escuela_id,
    gestion_id,
    sucursal_id,
    grupo_id,
    horario_id,
    nombre_snapshot,
    hora_snapshot
  ) VALUES (
    v_actor.escuela_id,
    v_gestion.id,
    p_sucursal_id,
    v_grupo_id,
    p_horario_id,
    v_nombre,
    v_hora_snapshot
  )
  RETURNING * INTO v_nuevo;

  IF p_entrenador_id IS NOT NULL THEN
    INSERT INTO public.entrenadores_grupos (
      escuela_id,
      entrenador_id,
      grupo_gestion_id,
      gestion_id,
      estado,
      motivo,
      creado_por
    ) VALUES (
      v_actor.escuela_id,
      p_entrenador_id,
      v_nuevo.id,
      v_gestion.id,
      'planificada',
      'planificacion_manual',
      v_actor.id
    );
  END IF;

  RETURN jsonb_build_object(
    'id', v_nuevo.id,
    'escuela_id', v_nuevo.escuela_id,
    'gestion_id', v_nuevo.gestion_id,
    'nombre_snapshot', v_nuevo.nombre_snapshot,
    'hora_snapshot', v_nuevo.hora_snapshot,
    'sucursal_id', v_nuevo.sucursal_id,
    'horario_id', v_nuevo.horario_id,
    'grupo_id', v_nuevo.grupo_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.rpc_crear_grupo_planificacion(uuid, character varying, uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_crear_grupo_planificacion(uuid, character varying, uuid, uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_eliminar_grupo_planificacion(
  p_gestion_id uuid,
  p_grupo_gestion_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor public.usuarios%ROWTYPE;
  v_gestion public.gestiones_deportivas%ROWTYPE;
  v_otro_grupo_id uuid;
BEGIN
  SELECT * INTO v_actor
  FROM public.usuarios
  WHERE id = auth.uid() AND activo IS TRUE;

  IF NOT FOUND OR v_actor.rol <> 'SuperAdministrador' THEN
    RAISE EXCEPTION 'Solo un SuperAdministrador activo puede quitar grupos de la planificación.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_gestion
  FROM public.gestiones_deportivas
  WHERE id = p_gestion_id AND escuela_id = v_actor.escuela_id
  FOR UPDATE;

  IF NOT FOUND OR v_gestion.estado <> 'planificacion' THEN
    RAISE EXCEPTION 'La gestión no está disponible para planificación.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.grupos_gestion gg
    WHERE gg.id = p_grupo_gestion_id
      AND gg.gestion_id = v_gestion.id
      AND gg.escuela_id = v_actor.escuela_id
  ) THEN
    RAISE EXCEPTION 'El grupo no pertenece a esta planificación.' USING ERRCODE = '22023';
  END IF;

  SELECT gg.id INTO v_otro_grupo_id
  FROM public.grupos_gestion gg
  WHERE gg.gestion_id = v_gestion.id AND gg.id <> p_grupo_gestion_id
  LIMIT 1;

  IF v_otro_grupo_id IS NULL THEN
    RAISE EXCEPTION 'Debe quedar al menos un grupo en la gestión.' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.alumnos_grupos ag
    WHERE ag.gestion_id = v_gestion.id
      AND ag.grupo_gestion_id = p_grupo_gestion_id
      AND ag.decision <> 'no_continua'
  ) THEN
    RAISE EXCEPTION 'No se puede quitar el grupo porque tiene alumnos asignados. Reubicalos primero.' USING ERRCODE = '22023';
  END IF;

  -- Reasignar filas de alumnos que no continúan antes de eliminar el grupo destino.
  UPDATE public.alumnos_grupos
  SET grupo_gestion_id = v_otro_grupo_id, updated_at = now()
  WHERE gestion_id = v_gestion.id
    AND grupo_gestion_id = p_grupo_gestion_id
    AND decision = 'no_continua';

  DELETE FROM public.entrenadores_grupos
  WHERE grupo_gestion_id = p_grupo_gestion_id
    AND gestion_id = v_gestion.id
    AND estado = 'planificada';

  DELETE FROM public.grupos_gestion
  WHERE id = p_grupo_gestion_id
    AND gestion_id = v_gestion.id;
END;
$function$;

REVOKE ALL ON FUNCTION public.rpc_eliminar_grupo_planificacion(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_eliminar_grupo_planificacion(uuid, uuid) TO authenticated;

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
  SET activo = TRUE,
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
