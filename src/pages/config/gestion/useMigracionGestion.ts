import { useCallback, useMemo, useState } from 'react';
import {
  calcularGrupoPropuesto,
  estaDefinido,
  type GrupoResumenOrigen,
} from '../../../lib/gestionPropuesta';
import type {
  AlumnoActivoEscuela,
  AlumnoGrupo,
  DecisionMigracion,
  GrupoActualAlumno,
  GrupoGestion,
} from '../../../services/gestionesDeportivas';

export const CLAVE_SIN_GRUPO_ACTUAL = '__sin_grupo__';

export interface FilaMigracion {
  id: string;
  alumno_id: string;
  nombreCompleto: string;
  anioNacimiento: string | null;
  grupo_gestion_id: string;
  decision: DecisionMigracion;
  esSinFila: boolean;
  grupoActualId: string;
  grupoActual: (GrupoResumenOrigen & { id: string }) | null;
  equivalenteActualId: string | null;
  grupoPropuesto: GrupoGestion | null;
}

export interface GrupoMigracionBucket {
  clave: string;
  nombre: string;
  hora: string | null;
  sucursalId: string | null;
  sucursalNombre: string;
  grupoPropuesto: GrupoGestion | null;
  filas: FilaMigracion[];
  total: number;
  definidos: number;
  pendientes: number;
  noContinuan: number;
  completo: boolean;
  revisado: boolean;
  tieneCambios: boolean;
}

export interface TotalesMigracion {
  total: number;
  definidos: number;
  pendientes: number;
  migraran: number;
  noContinuan: number;
  gruposRevisados: number;
  totalGrupos: number;
}

interface EdicionFila {
  grupo_gestion_id?: string;
  decision?: DecisionMigracion;
}

interface UseMigracionGestionParams {
  alumnosPlanificados: AlumnoGrupo[];
  gruposActualesAlumnos: GrupoActualAlumno[];
  alumnosActivos: AlumnoActivoEscuela[];
  gruposNuevos: GrupoGestion[];
  sucursales: Array<{ id: string; nombre: string }>;
  gruposRevisados: Set<string>;
}

const extraerAnio = (fechaNacimiento: string | null | undefined): string | null => {
  if (!fechaNacimiento) return null;
  const match = fechaNacimiento.match(/^(\d{4})/);
  return match ? match[1] : null;
};

const normalizar = (valor: string | null | undefined): string => (valor || '').trim().toLowerCase();

const buscarEquivalenteEnNuevaGestion = (
  grupoActual: GrupoResumenOrigen | null,
  gruposNuevos: GrupoGestion[],
): string | null => {
  if (!grupoActual) return null;

  if (grupoActual.grupo_id) {
    const porGrupoMaestro = gruposNuevos.find(grupo => grupo.grupo_id === grupoActual.grupo_id);
    if (porGrupoMaestro) return porGrupoMaestro.id;
  }

  const nombreObjetivo = normalizar(grupoActual.nombre_snapshot);
  const horaObjetivo = (grupoActual.hora_snapshot || '').trim();
  const exacto = gruposNuevos.find(
    grupo =>
      (grupo.sucursal_id ?? null) === (grupoActual.sucursal_id ?? null) &&
      normalizar(grupo.nombre_snapshot) === nombreObjetivo &&
      (grupo.hora_snapshot || '').trim() === horaObjetivo,
  );
  if (exacto) return exacto.id;

  const porNombre = gruposNuevos.find(
    grupo =>
      (grupo.sucursal_id ?? null) === (grupoActual.sucursal_id ?? null) &&
      normalizar(grupo.nombre_snapshot) === nombreObjetivo,
  );
  return porNombre?.id ?? null;
};

export const useMigracionGestion = ({
  alumnosPlanificados,
  gruposActualesAlumnos,
  alumnosActivos,
  gruposNuevos,
  sucursales,
  gruposRevisados,
}: UseMigracionGestionParams) => {
  const [ediciones, setEdiciones] = useState<Record<string, EdicionFila>>({});
  const [grupoSeleccionadoId, setGrupoSeleccionadoId] = useState<string>('');

  const nombreSucursal = useCallback(
    (sucursalId: string | null): string => {
      if (!sucursalId) return 'Todas';
      return sucursales.find(item => item.id === sucursalId)?.nombre || 'Sin sucursal';
    },
    [sucursales],
  );

  const filasBase = useMemo<FilaMigracion[]>(() => {
    const mapaGrupoActual = new Map<string, GrupoActualAlumno['grupo']>();
    for (const item of gruposActualesAlumnos) {
      mapaGrupoActual.set(item.alumno_id, item.grupo);
    }

    const idsPlanificados = new Set<string>();
    const construidas: FilaMigracion[] = [];

    for (const item of alumnosPlanificados) {
      if (item.alumno?.archivado) continue;
      idsPlanificados.add(item.alumno_id);
      const grupoActual = mapaGrupoActual.get(item.alumno_id) ?? null;
      const nombreCompleto = item.alumno
        ? `${item.alumno.apellidos} ${item.alumno.nombres}`.trim()
        : item.alumno_id;

      construidas.push({
        id: item.id,
        alumno_id: item.alumno_id,
        nombreCompleto,
        anioNacimiento: extraerAnio(item.alumno?.fecha_nacimiento),
        grupo_gestion_id: item.grupo_gestion_id || '',
        decision: item.decision,
        esSinFila: false,
        grupoActualId: grupoActual?.id ?? CLAVE_SIN_GRUPO_ACTUAL,
        grupoActual,
        equivalenteActualId: buscarEquivalenteEnNuevaGestion(grupoActual, gruposNuevos),
        grupoPropuesto: calcularGrupoPropuesto(grupoActual, gruposNuevos),
      });
    }

    // Incluir alumnos activos sin fila en la planificación para evitar bloqueos ocultos al activar.
    for (const alumno of alumnosActivos) {
      if (idsPlanificados.has(alumno.id)) continue;
      const grupoActual = mapaGrupoActual.get(alumno.id) ?? null;
      const nombreCompleto = `${alumno.apellidos} ${alumno.nombres}`.trim();

      construidas.push({
        id: `nuevo-${alumno.id}`,
        alumno_id: alumno.id,
        nombreCompleto,
        anioNacimiento: extraerAnio(alumno.fecha_nacimiento),
        grupo_gestion_id: '',
        decision: 'pendiente',
        esSinFila: true,
        grupoActualId: grupoActual?.id ?? CLAVE_SIN_GRUPO_ACTUAL,
        grupoActual,
        equivalenteActualId: buscarEquivalenteEnNuevaGestion(grupoActual, gruposNuevos),
        grupoPropuesto: calcularGrupoPropuesto(grupoActual, gruposNuevos),
      });
    }

    construidas.sort((a, b) => a.nombreCompleto.localeCompare(b.nombreCompleto, 'es'));
    return construidas;
  }, [alumnosPlanificados, gruposActualesAlumnos, alumnosActivos, gruposNuevos]);

  // Precargar como borrador la categoría siguiente en grupos aún no confirmados.
  const sugerenciasPrecargadas = useMemo<Record<string, EdicionFila>>(() => {
    const sugerencias: Record<string, EdicionFila> = {};
    for (const fila of filasBase) {
      if (gruposRevisados.has(fila.grupoActualId)) continue;
      if (fila.decision === 'no_continua' || !fila.grupoPropuesto) continue;
      const esDestinoInicial =
        fila.grupo_gestion_id === fila.equivalenteActualId || fila.grupo_gestion_id === '';
      if (!esDestinoInicial || fila.grupo_gestion_id === fila.grupoPropuesto.id) continue;

      sugerencias[fila.id] = {
        grupo_gestion_id: fila.grupoPropuesto.id,
        decision: 'migrara',
      };
    }
    return sugerencias;
  }, [filasBase, gruposRevisados]);

  const filas = useMemo<FilaMigracion[]>(() => {
    return filasBase.map(fila => {
      const sugerencia = sugerenciasPrecargadas[fila.id];
      const edicion = ediciones[fila.id];
      if (!sugerencia && !edicion) return fila;
      return { ...fila, ...sugerencia, ...edicion };
    });
  }, [filasBase, sugerenciasPrecargadas, ediciones]);

  const cantidadSugerenciasPendientes = useMemo(
    () => Object.keys(sugerenciasPrecargadas).length,
    [sugerenciasPrecargadas],
  );

  const cambiosSinGuardar = Object.keys(ediciones).length > 0 || cantidadSugerenciasPendientes > 0;

  const gruposConCambios = useMemo<Set<string>>(() => {
    const claves = new Set<string>();
    for (const fila of filasBase) {
      if (sugerenciasPrecargadas[fila.id] || ediciones[fila.id]) {
        claves.add(fila.grupoActualId);
      }
    }
    return claves;
  }, [filasBase, sugerenciasPrecargadas, ediciones]);

  const limpiarEdiciones = useCallback(() => {
    setEdiciones({});
  }, []);

  const gruposBucket = useMemo<GrupoMigracionBucket[]>(() => {
    const mapa = new Map<string, FilaMigracion[]>();
    for (const fila of filas) {
      const lista = mapa.get(fila.grupoActualId);
      if (lista) lista.push(fila);
      else mapa.set(fila.grupoActualId, [fila]);
    }

    const buckets: GrupoMigracionBucket[] = [];
    for (const [clave, filasGrupo] of mapa.entries()) {
      const muestra = filasGrupo[0]?.grupoActual ?? null;
      const esSinGrupo = clave === CLAVE_SIN_GRUPO_ACTUAL || !muestra;
      const total = filasGrupo.length;
      const definidos = filasGrupo.filter(estaDefinido).length;
      const noContinuan = filasGrupo.filter(f => f.decision === 'no_continua').length;
      const pendientes = total - definidos;
      const completo = total > 0 && definidos === total;

      buckets.push({
        clave,
        nombre: esSinGrupo ? 'Sin grupo actual' : muestra.nombre_snapshot,
        hora: esSinGrupo ? null : muestra.hora_snapshot,
        sucursalId: esSinGrupo ? null : muestra.sucursal_id,
        sucursalNombre: esSinGrupo ? 'Sin asignar' : nombreSucursal(muestra.sucursal_id),
        grupoPropuesto: esSinGrupo ? null : calcularGrupoPropuesto(muestra, gruposNuevos),
        filas: filasGrupo,
        total,
        definidos,
        pendientes,
        noContinuan,
        completo,
        revisado: gruposRevisados.has(clave),
        tieneCambios: gruposConCambios.has(clave),
      });
    }

    buckets.sort((a, b) => {
      if (a.clave === CLAVE_SIN_GRUPO_ACTUAL) return 1;
      if (b.clave === CLAVE_SIN_GRUPO_ACTUAL) return -1;
      const cmpSucursal = a.sucursalNombre.localeCompare(b.sucursalNombre, 'es');
      if (cmpSucursal !== 0) return cmpSucursal;
      const cmpNombre = a.nombre.localeCompare(b.nombre, 'es');
      if (cmpNombre !== 0) return cmpNombre;
      return (a.hora || '').localeCompare(b.hora || '', 'es');
    });

    return buckets;
  }, [filas, gruposNuevos, nombreSucursal, gruposRevisados, gruposConCambios]);

  const grupoSeleccionadoEfectivo = useMemo(() => {
    if (gruposBucket.length === 0) return '';
    return gruposBucket.some(bucket => bucket.clave === grupoSeleccionadoId)
      ? grupoSeleccionadoId
      : gruposBucket[0].clave;
  }, [gruposBucket, grupoSeleccionadoId]);

  const totalesGlobales = useMemo<TotalesMigracion>(() => {
    const total = filas.length;
    const definidos = filas.filter(estaDefinido).length;
    const noContinuan = filas.filter(f => f.decision === 'no_continua').length;
    const migraran = filas.filter(f => f.decision === 'migrara' && Boolean(f.grupo_gestion_id)).length;
    return {
      total,
      definidos,
      pendientes: total - definidos,
      migraran,
      noContinuan,
      gruposRevisados: gruposBucket.filter(g => g.revisado).length,
      totalGrupos: gruposBucket.length,
    };
  }, [filas, gruposBucket]);

  const conteoPorGrupoDestino = useMemo(() => {
    const conteo = new Map<string, number>();
    for (const fila of filas) {
      if (fila.decision === 'migrara' && fila.grupo_gestion_id) {
        conteo.set(fila.grupo_gestion_id, (conteo.get(fila.grupo_gestion_id) || 0) + 1);
      }
    }
    return conteo;
  }, [filas]);

  const actualizarDestino = useCallback(
    (filaId: string, grupoGestionId: string) => {
      const filaActual = filas.find(f => f.id === filaId);
      if (!filaActual) return;
      const nuevaDecision: DecisionMigracion =
        grupoGestionId && filaActual.decision === 'pendiente' ? 'migrara' : filaActual.decision;
      setEdiciones(prev => ({
        ...prev,
        [filaId]: {
          ...prev[filaId],
          grupo_gestion_id: grupoGestionId,
          decision: nuevaDecision,
        },
      }));
    },
    [filas],
  );

  const actualizarDecision = useCallback((filaId: string, decision: DecisionMigracion) => {
    setEdiciones(prev => ({
      ...prev,
      [filaId]: {
        ...prev[filaId],
        decision,
      },
    }));
  }, []);

  const moverFilasEnBloque = useCallback((filaIds: Set<string>, grupoGestionId: string) => {
    if (!grupoGestionId || filaIds.size === 0) return;
    setEdiciones(prev => {
      const next = { ...prev };
      for (const id of filaIds) {
        next[id] = { ...next[id], grupo_gestion_id: grupoGestionId, decision: 'migrara' };
      }
      return next;
    });
  }, []);

  const marcarDecisionEnBloque = useCallback(
    (filaIds: Set<string>, decision: DecisionMigracion) => {
      if (filaIds.size === 0) return;
      setEdiciones(prev => {
        const next = { ...prev };
        for (const id of filaIds) {
          next[id] = { ...next[id], decision };
        }
        return next;
      });
    },
    [],
  );

  const aplicarSugerenciaFilas = useCallback(
    (filaIds: Set<string>) => {
      if (filaIds.size === 0) return;
      setEdiciones(prev => {
        const next = { ...prev };
        for (const fila of filas) {
          if (!filaIds.has(fila.id) || !fila.grupoPropuesto) continue;
          next[fila.id] = {
            ...next[fila.id],
            grupo_gestion_id: fila.grupoPropuesto.id,
            decision: 'migrara',
          };
        }
        return next;
      });
    },
    [filas],
  );

  const aplicarSugerenciaGlobal = useCallback(() => {
    let modificadas = 0;
    const actualizaciones: Record<string, EdicionFila> = {};
    for (const fila of filas) {
      if (gruposRevisados.has(fila.grupoActualId)) continue;
      if (fila.decision === 'no_continua' || !fila.grupoPropuesto) continue;
      if (fila.grupo_gestion_id === fila.grupoPropuesto.id && fila.decision === 'migrara') {
        continue;
      }
      modificadas += 1;
      actualizaciones[fila.id] = {
        grupo_gestion_id: fila.grupoPropuesto.id,
        decision: 'migrara',
      };
    }
    if (modificadas > 0) {
      setEdiciones(prev => ({ ...prev, ...actualizaciones }));
    }
    return modificadas;
  }, [filas, gruposRevisados]);

  const cantidadConPropuesta = useMemo(
    () =>
      filas.filter(
        f =>
          !gruposRevisados.has(f.grupoActualId) &&
          f.decision !== 'no_continua' &&
          Boolean(f.grupoPropuesto),
      ).length,
    [filas, gruposRevisados],
  );

  return {
    filas,
    gruposBucket,
    grupoSeleccionadoId: grupoSeleccionadoEfectivo,
    setGrupoSeleccionadoId,
    totalesGlobales,
    conteoPorGrupoDestino,
    cambiosSinGuardar,
    cantidadSugerenciasPendientes,
    gruposConCambios,
    limpiarEdiciones,
    cantidadConPropuesta,
    actualizarDestino,
    actualizarDecision,
    moverFilasEnBloque,
    marcarDecisionEnBloque,
    aplicarSugerenciaFilas,
    aplicarSugerenciaGlobal,
  };
};
