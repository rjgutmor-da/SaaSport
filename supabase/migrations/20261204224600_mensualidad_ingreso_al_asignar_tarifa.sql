-- Permite generar la mensualidad de ingreso en borrador cuando a un alumno activo
-- registrado inicialmente sin tarifa ('sin_tarifa' o 'tarifa_cero') se le asigna
-- su primera mensualidad mayor a 0.

CREATE OR REPLACE FUNCTION private.crear_mensualidad_ingreso()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_es_reingreso boolean;
  v_es_alta_tarifa boolean;
  v_escuela_activa boolean;
  v_hoy date;
  v_fecha_ingreso date;
  v_inicio date;
  v_fin date;
  v_periodo date;
  v_conflicto date;
  v_item uuid;
  v_cuenta uuid;
BEGIN
  IF NEW.archivado IS TRUE THEN
    RETURN NEW;
  END IF;

  v_es_reingreso := (TG_OP = 'UPDATE' AND OLD.archivado IS TRUE AND NEW.archivado IS NOT TRUE);
  v_es_alta_tarifa := (
    TG_OP = 'UPDATE'
    AND OLD.archivado IS NOT TRUE
    AND NEW.archivado IS NOT TRUE
    AND COALESCE(OLD.mensualidad, 0) <= 0
    AND COALESCE(NEW.mensualidad, 0) > 0
  );

  IF TG_OP = 'UPDATE' AND NOT v_es_reingreso AND NOT v_es_alta_tarifa THEN
    RETURN NEW;
  END IF;

  SELECT
    e.activa,
    timezone(COALESCE(NULLIF(e.zona_horaria, ''), 'America/La_Paz'), now())::date
  INTO STRICT v_escuela_activa, v_hoy
  FROM public.escuelas e
  WHERE e.id = NEW.escuela_id;

  IF v_escuela_activa IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  IF v_es_alta_tarifa THEN
    -- Solo generar si el alumno ingresó sin tarifa/tarifa cero y aún no tiene nota de ingreso vinculada
    SELECT mi.fecha_ingreso
    INTO v_fecha_ingreso
    FROM public.mensualidades_ingreso mi
    WHERE mi.alumno_id = NEW.id
      AND mi.cuenta_id IS NULL
      AND mi.motivo IN ('sin_tarifa', 'tarifa_cero')
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN NEW;
    END IF;

    -- Evitar generar un borrador si ya se registró manualmente una mensualidad desde la fecha de ingreso
    IF EXISTS (
      SELECT 1
      FROM public.cuentas_cobrar cc
      WHERE cc.escuela_id = NEW.escuela_id
        AND cc.alumno_id = NEW.id
        AND cc.anulada IS NOT TRUE
        AND cc.es_anticipo IS NOT TRUE
        AND COALESCE(cc.ciclo_inicio, cc.fecha_emision) >= v_fecha_ingreso
        AND (
          cc.es_mensualidad_ingreso IS TRUE
          OR lower(btrim(COALESCE(cc.descripcion, ''))) = 'mensualidad'
          OR EXISTS (
            SELECT 1
            FROM public.cxc_detalle cd
            JOIN public.catalogo_items ci ON ci.id = cd.catalogo_item_id
            WHERE cd.cuenta_cobrar_id = cc.id
              AND lower(btrim(ci.nombre)) = 'mensualidad'
          )
        )
    ) THEN
      RETURN NEW;
    END IF;
  ELSE
    INSERT INTO public.mensualidades_ingreso AS ingreso (alumno_id, fecha_ingreso, motivo)
    VALUES (
      NEW.id,
      v_hoy,
      CASE
        WHEN NEW.mensualidad IS NULL THEN 'sin_tarifa'
        WHEN NEW.mensualidad <= 0 THEN 'tarifa_cero'
      END
    )
    ON CONFLICT (alumno_id) DO UPDATE
      SET fecha_ingreso = EXCLUDED.fecha_ingreso,
          motivo = EXCLUDED.motivo,
          cuenta_id = NULL,
          ciclo_inicio = NULL,
          ciclo_fin = NULL,
          monto = NULL;

    IF COALESCE(NEW.mensualidad, 0) <= 0 THEN
      RETURN NEW;
    END IF;
  END IF;

  SELECT id INTO v_item
  FROM public.catalogo_items
  WHERE escuela_id = NEW.escuela_id
    AND lower(btrim(nombre)) = 'mensualidad'
  ORDER BY activo DESC NULLS LAST, id
  LIMIT 1;

  IF v_item IS NULL THEN
    INSERT INTO public.catalogo_items
      (escuela_id, nombre, tipo, categoria, tipo_movimiento, precio_venta, activo, es_ingreso, es_gasto)
    VALUES (NEW.escuela_id, 'Mensualidad', 'servicio', 'servicio', 'ingreso', 0, true, true, false)
    ON CONFLICT (escuela_id, nombre) DO NOTHING;
    SELECT id INTO STRICT v_item
    FROM public.catalogo_items
    WHERE escuela_id = NEW.escuela_id
      AND nombre = 'Mensualidad';
  END IF;

  v_inicio := v_hoy;
  LOOP
    v_fin := private.fin_ciclo_ingreso(v_inicio);
    v_conflicto := private.conflicto_ciclo_ingreso(NEW.escuela_id, NEW.id, v_inicio, v_fin, NULL);
    EXIT WHEN v_conflicto IS NULL;
    v_inicio := v_conflicto + 1;
  END LOOP;

  v_periodo := public.calcular_periodo_estadistico(v_inicio, v_fin);

  INSERT INTO public.cuentas_cobrar (
    escuela_id, sucursal_id, alumno_id, monto_total, descripcion, periodo,
    periodo_estadistico, ciclo_inicio, ciclo_fin, fecha_emision, fecha_vencimiento,
    estado, es_anticipo, origen_facturacion, es_mensualidad_ingreso
  ) VALUES (
    NEW.escuela_id, NEW.sucursal_id, NEW.id, NEW.mensualidad, 'Mensualidad',
    to_char(v_periodo, 'YYYY-MM'), v_periodo, v_inicio, v_fin, v_hoy, v_inicio,
    'borrador', false, 'automatico', true
  ) RETURNING id INTO v_cuenta;

  INSERT INTO public.cxc_detalle (
    escuela_id, cuenta_cobrar_id, catalogo_item_id, cantidad, precio_unitario,
    periodo_meses, ciclo_inicio, ciclo_fin, periodo_estadistico
  ) VALUES (
    NEW.escuela_id, v_cuenta, v_item, 1, NEW.mensualidad,
    jsonb_build_array(
      (ARRAY['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'])
        [extract(month FROM v_periodo)::integer] || '-' || to_char(v_periodo, 'YYYY')
    ),
    v_inicio, v_fin, v_periodo
  );

  UPDATE public.mensualidades_ingreso
  SET cuenta_id = v_cuenta,
      ciclo_inicio = v_inicio,
      ciclo_fin = v_fin,
      monto = NEW.mensualidad,
      motivo = NULL
  WHERE alumno_id = NEW.id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS crear_mensualidad_ingreso ON public.alumnos;
CREATE TRIGGER crear_mensualidad_ingreso
AFTER INSERT OR UPDATE OF archivado, mensualidad ON public.alumnos
FOR EACH ROW EXECUTE FUNCTION private.crear_mensualidad_ingreso();

REVOKE ALL ON FUNCTION private.crear_mensualidad_ingreso() FROM PUBLIC, anon, authenticated;
