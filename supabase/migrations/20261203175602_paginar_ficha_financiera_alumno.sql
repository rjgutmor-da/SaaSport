-- Una página del historial individual, con totales calculados antes de paginar.
CREATE OR REPLACE FUNCTION public.rpc_pagina_ficha_cxc(
  p_alumno_id uuid, p_pagina integer DEFAULT 1, p_limite integer DEFAULT 20,
  p_solo_pendientes boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_alumno public.alumnos%ROWTYPE;
  v_limite integer := least(greatest(coalesce(p_limite, 20), 1), 100);
  v_pagina integer := greatest(coalesce(p_pagina, 1), 1);
  v_resultado jsonb;
BEGIN
  SELECT a.* INTO v_alumno
  FROM public.alumnos a
  JOIN public.usuarios u ON u.escuela_id = a.escuela_id
  WHERE a.id = p_alumno_id AND u.id = (SELECT auth.uid()) AND u.activo IS TRUE
    AND u.rol::text IN ('SuperAdministrador', 'Administrador', 'Asistente')
    AND (u.rol::text = 'SuperAdministrador' OR u.sucursal_id IS NULL OR u.sucursal_id = a.sucursal_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ficha financiera fuera del alcance autorizado' USING ERRCODE = '42501';
  END IF;

  WITH cuentas AS MATERIALIZED (
    SELECT c.* FROM public.v_cuentas_cobrar c
    WHERE c.escuela_id = v_alumno.escuela_id AND c.alumno_id = p_alumno_id
      AND (NOT p_solo_pendientes OR c.saldo_pendiente > 0)
  ), resumen AS (
    SELECT count(*) AS total,
      coalesce(sum(CASE WHEN es_anticipo THEN -saldo_pendiente ELSE saldo_pendiente END), 0) AS saldo,
      coalesce(sum(total_cobrado), 0) + coalesce(v_alumno.ingresos_iniciales, 0) AS ingresos,
      count(DISTINCT date_trunc('month', fecha_emision::timestamp)) + coalesce(v_alumno.meses_permanencia_inicial, 0) AS meses,
      coalesce(v_alumno.fecha_inicio, v_alumno.created_at::date, min(fecha_emision)) AS inicio
    FROM cuentas
  ), pagina AS (
    SELECT * FROM cuentas
    ORDER BY fecha_emision DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
    LIMIT v_limite OFFSET (v_pagina::bigint - 1) * v_limite
  )
  SELECT jsonb_build_object('total', r.total, 'saldo', r.saldo, 'ingresos', r.ingresos,
    'meses', r.meses, 'inicio', r.inicio, 'items', coalesce((
      SELECT jsonb_agg(to_jsonb(p) || jsonb_build_object(
        'ultimo_pago', (SELECT max(ca.fecha) FROM public.cobros_aplicados ca
          WHERE ca.escuela_id = p.escuela_id AND ca.cuenta_cobrar_id = p.id),
        'items_nota', coalesce((SELECT jsonb_agg(to_jsonb(d) || jsonb_build_object('item_nombre', i.nombre) ORDER BY d.id)
          FROM public.cxc_detalle d JOIN public.catalogo_items i ON i.id = d.catalogo_item_id
          WHERE d.escuela_id = p.escuela_id AND d.cuenta_cobrar_id = p.id), '[]'::jsonb)
      ) ORDER BY p.fecha_emision DESC NULLS LAST, p.created_at DESC NULLS LAST, p.id DESC) FROM pagina p
    ), '[]'::jsonb)) INTO v_resultado FROM resumen r;
  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_pagina_ficha_cxc(uuid,integer,integer,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_pagina_ficha_cxc(uuid,integer,integer,boolean) TO authenticated;
