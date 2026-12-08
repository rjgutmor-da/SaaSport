import type { DecisionMigracion, GrupoGestion } from '../services/gestionesDeportivas';

export interface GrupoResumenOrigen {
  grupo_id?: string | null;
  nombre_snapshot: string;
  hora_snapshot: string | null;
  sucursal_id: string | null;
}

const normalizarNombre = (nombre: string): string => nombre.trim().toLowerCase();

/**
 * Calcula el nombre esperado de la siguiente categoría incrementando los números
 * que siguen a "Sub-" (por ejemplo: "Oli-Sub-7" -> "Oli-Sub-8", "Pel-Sub-4y5" -> "Pel-Sub-5y6").
 */
export const calcularNombreSiguienteCategoria = (nombre: string): string | null => {
  const match = nombre.trim().match(/^(.*sub[-_\s]*)(.+)$/i);
  if (!match) return null;

  const prefijo = match[1];
  const sufijo = match[2];
  let huboIncremento = false;

  const nuevoSufijo = sufijo.replace(/\d+/g, numero => {
    huboIncremento = true;
    return String(Number.parseInt(numero, 10) + 1);
  });

  if (!huboIncremento) return null;
  return `${prefijo}${nuevoSufijo}`;
};

/**
 * Busca en la gestión en planificación el grupo destino sugerido dentro de la misma sucursal.
 * Si existen varios horarios para la misma categoría, prioriza el horario coincidente.
 */
export const calcularGrupoPropuesto = (
  grupoActual: GrupoResumenOrigen | null,
  gruposNuevos: GrupoGestion[],
): GrupoGestion | null => {
  if (!grupoActual) return null;

  const nombreSiguiente = calcularNombreSiguienteCategoria(grupoActual.nombre_snapshot);
  if (!nombreSiguiente) return null;

  const objetivo = normalizarNombre(nombreSiguiente);
  const candidatos = gruposNuevos.filter(
    grupo =>
      (grupo.sucursal_id ?? null) === (grupoActual.sucursal_id ?? null) &&
      normalizarNombre(grupo.nombre_snapshot) === objetivo,
  );

  if (candidatos.length === 0) return null;

  const horaActual = (grupoActual.hora_snapshot || '').trim();
  const mismoHorario = candidatos.find(grupo => (grupo.hora_snapshot || '').trim() === horaActual);
  if (mismoHorario) return mismoHorario;

  return [...candidatos].sort((a, b) =>
    (a.hora_snapshot || '').localeCompare(b.hora_snapshot || '', 'es'),
  )[0];
};

/**
 * Indica si un alumno ya tiene una decisión válida para habilitar la activación anual.
 */
export const estaDefinido = (fila: {
  decision: DecisionMigracion;
  grupo_gestion_id: string;
}): boolean => fila.decision === 'no_continua' || (fila.decision === 'migrara' && Boolean(fila.grupo_gestion_id));
