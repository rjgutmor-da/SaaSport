CREATE OR REPLACE FUNCTION public.rpc_crear_gestion_siguiente()
 RETURNS TABLE(gestion_id uuid, anio smallint, grupos_copiados integer, alumnos_planificados integer, entrenadores_planificados integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor public.usuarios%ROWTYPE;
  v_escuela public.escuelas%ROWTYPE;
  v_actual public.gestiones_deportivas%ROWTYPE;
  v_nueva public.gestiones_deportivas%ROWTYPE;
  v_fecha_local date;
BEGIN
  SELECT * INTO v_actor FROM public.usuarios
  WHERE id = auth.uid() AND activo IS TRUE;
  IF NOT FOUND OR v_actor.rol <> 'SuperAdministrador' THEN
    RAISE EXCEPTION 'Solo un SuperAdministrador activo puede preparar una gestión.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_escuela FROM public.escuelas WHERE id = v_actor.escuela_id;
  v_fecha_local := timezone(COALESCE(v_escuela.zona_horaria, 'America/La_Paz'), now())::date;
  IF EXTRACT(MONTH FROM v_fecha_local) < 12 THEN
    RAISE EXCEPTION 'La próxima gestión puede prepararse desde el 1 de diciembre.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_actual FROM public.gestiones_deportivas
  WHERE escuela_id = v_actor.escuela_id AND estado = 'activa' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La escuela no tiene una gestión activa.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.gestiones_deportivas (escuela_id, anio, estado, creada_por)
  VALUES (v_actor.escuela_id, v_actual.anio + 1, 'planificacion', v_actor.id)
  RETURNING * INTO v_nueva;

  INSERT INTO public.grupos_gestion (
    escuela_id, gestion_id, sucursal_id, grupo_id, horario_id,
    nombre_snapshot, hora_snapshot
  )
  SELECT origen.escuela_id, v_nueva.id, origen.sucursal_id, origen.grupo_id, origen.horario_id,
         origen.nombre_snapshot, origen.hora_snapshot
  FROM public.grupos_gestion AS origen
  WHERE origen.gestion_id = v_actual.id;
  GET DIAGNOSTICS grupos_copiados = ROW_COUNT;

  INSERT INTO public.alumnos_grupos (
    escuela_id, alumno_id, grupo_gestion_id, gestion_id, estado,
    decision, motivo, creado_por
  )
  SELECT a.escuela_id, a.id, nuevo.id, v_nueva.id, 'planificada',
         'migrara', 'migracion_anual', v_actor.id
  FROM public.alumnos_grupos viejo
  JOIN public.alumnos a ON a.id = viejo.alumno_id AND a.archivado IS NOT TRUE
  JOIN public.grupos_gestion antiguo ON antiguo.id = viejo.grupo_gestion_id
  JOIN public.grupos_gestion nuevo
    ON nuevo.gestion_id = v_nueva.id
   AND nuevo.grupo_id IS NOT DISTINCT FROM antiguo.grupo_id
   AND nuevo.horario_id IS NOT DISTINCT FROM antiguo.horario_id
  WHERE viejo.gestion_id = v_actual.id AND viejo.estado = 'activa'
  ON CONFLICT (alumno_id, grupo_gestion_id) WHERE estado IN ('planificada', 'activa') DO NOTHING;
  GET DIAGNOSTICS alumnos_planificados = ROW_COUNT;

  INSERT INTO public.entrenadores_grupos (
    escuela_id, entrenador_id, grupo_gestion_id, gestion_id, estado,
    motivo, creado_por
  )
  SELECT e.escuela_id, e.entrenador_id, nuevo.id, v_nueva.id,
         'planificada', 'copia_gestion_anual', v_actor.id
  FROM public.entrenadores_grupos e
  JOIN public.grupos_gestion antiguo ON antiguo.id = e.grupo_gestion_id
  JOIN public.grupos_gestion nuevo
    ON nuevo.gestion_id = v_nueva.id
   AND nuevo.grupo_id IS NOT DISTINCT FROM antiguo.grupo_id
   AND nuevo.horario_id IS NOT DISTINCT FROM antiguo.horario_id
  WHERE e.gestion_id = v_actual.id AND e.estado = 'activa'
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS entrenadores_planificados = ROW_COUNT;

  RETURN QUERY SELECT v_nueva.id, v_nueva.anio, grupos_copiados,
                      alumnos_planificados, entrenadores_planificados;
END;
$function$;
