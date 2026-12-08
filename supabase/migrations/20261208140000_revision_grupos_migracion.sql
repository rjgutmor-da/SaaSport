-- Registra la confirmación manual de revisión por grupo durante la planificación anual.
CREATE TABLE IF NOT EXISTS public.migracion_grupos_revisados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escuela_id uuid NOT NULL REFERENCES public.escuelas(id) ON DELETE CASCADE,
  gestion_id uuid NOT NULL REFERENCES public.gestiones_deportivas(id) ON DELETE CASCADE,
  grupo_origen_clave text NOT NULL,
  revisado_por uuid REFERENCES public.usuarios(id),
  revisado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT migracion_grupos_revisados_gestion_grupo_key UNIQUE (gestion_id, grupo_origen_clave)
);

ALTER TABLE public.migracion_grupos_revisados ENABLE ROW LEVEL SECURITY;

CREATE POLICY "migracion_grupos_revisados_lectura_escuela"
  ON public.migracion_grupos_revisados
  FOR SELECT
  TO authenticated
  USING (escuela_id = (SELECT public.current_user_escuela_id()));

-- Permite a un SuperAdministrador activo marcar o reabrir un grupo en planificación.
CREATE OR REPLACE FUNCTION public.rpc_marcar_grupo_migracion_revisado(
  p_gestion_id uuid,
  p_grupo_origen_clave text,
  p_revisado boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor public.usuarios%ROWTYPE;
  v_gestion public.gestiones_deportivas%ROWTYPE;
  v_clave text := NULLIF(btrim(COALESCE(p_grupo_origen_clave, '')), '');
BEGIN
  SELECT * INTO v_actor
  FROM public.usuarios
  WHERE id = auth.uid() AND activo IS TRUE;

  IF NOT FOUND OR v_actor.rol <> 'SuperAdministrador' THEN
    RAISE EXCEPTION 'Solo un SuperAdministrador activo puede confirmar la revisión de grupos.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_gestion
  FROM public.gestiones_deportivas
  WHERE id = p_gestion_id AND escuela_id = v_actor.escuela_id;

  IF NOT FOUND OR v_gestion.estado <> 'planificacion' THEN
    RAISE EXCEPTION 'La gestión no está disponible para planificación.' USING ERRCODE = '22023';
  END IF;

  IF v_clave IS NULL THEN
    RAISE EXCEPTION 'La clave del grupo es obligatoria.' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_revisado, FALSE) THEN
    INSERT INTO public.migracion_grupos_revisados (
      escuela_id,
      gestion_id,
      grupo_origen_clave,
      revisado_por,
      revisado_en
    ) VALUES (
      v_actor.escuela_id,
      v_gestion.id,
      v_clave,
      v_actor.id,
      now()
    )
    ON CONFLICT (gestion_id, grupo_origen_clave)
    DO UPDATE SET
      revisado_por = EXCLUDED.revisado_por,
      revisado_en = now();
  ELSE
    DELETE FROM public.migracion_grupos_revisados
    WHERE gestion_id = v_gestion.id
      AND escuela_id = v_actor.escuela_id
      AND grupo_origen_clave = v_clave;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.rpc_marcar_grupo_migracion_revisado(uuid, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_marcar_grupo_migracion_revisado(uuid, text, boolean) TO authenticated;
