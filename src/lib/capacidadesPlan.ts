/**
 * capacidadesPlan.ts — Derivación centralizada de módulos y capacidades habilitadas
 * según el plan contratado de la escuela (`SaaSport Lite`, `SaaSport`, `AsiSport`, `Combo`).
 */
import type { EstadoPlanEscuela } from '../types/planes';

export interface CapacidadesPlan {
  /** Verdadero cuando la escuela tiene contratado únicamente AsiSport (sin acceso a SaaSport). */
  esSoloAsisport: boolean;
  /** Verdadero cuando la escuela está en modo SaaSport Lite (sin SaaSport completo). */
  esSaaSportLite: boolean;
  /** Verdadero cuando incluye módulos completos de SaaSport (CxP, Estadísticas, Inventario, Egresos). */
  tieneSaaSportFull: boolean;
  /** Verdadero cuando incluye AsiSport (cancha, entrenadores, asistencias, fotos/arquero). */
  incluyeAsisport: boolean;
  /** Cuentas por Pagar habilitado. */
  permiteCxP: boolean;
  /** Estadísticas financieras habilitado. */
  permiteEstadisticas: boolean;
  /** Inventario de productos y gestión de stock habilitados. */
  permiteInventario: boolean;
  /** Egresos, Ingresos Directos y creación/edición libre de cajas habilitados en Caja y Bancos. */
  permiteCajasCompletas: boolean;
  /** Conceptos de tipo Producto y Gasto/Egreso en Cuentas. */
  permiteCatalogoCompleto: boolean;
  /** Grupos y Horarios y Gestión Anual habilitados. */
  permiteGruposYHorarios: boolean;
  /** Asignación de profesor titular en Grupos y Gestión Anual (requiere AsiSport). */
  permiteProfesorTitular: boolean;
  /** Fotos de Asistencia habilitado (requiere AsiSport + addon). */
  permiteFotosAsistencia: boolean;
  /** Cobro automático por asistencias habilitado (requiere AsiSport). */
  permiteCobroPorAsistencias: boolean;
  /** Roles de cancha (Entrenador, Entrenarqueros, Medico) habilitados en Usuarios. */
  permiteRolesCancha: boolean;
}

/**
 * Calcula las capacidades efectivas de la interfaz a partir del estado del plan.
 * Mientras el plan todavía no carga (`null`/`undefined`), asume capacidades completas
 * para no provocar parpadeos destructivos en escuelas ya activas; el bloqueo `esSoloAsisport`
 * solo se evalúa cuando ya existe respuesta confirmada del servidor.
 */
export const obtenerCapacidadesPlan = (
  estadoPlan: EstadoPlanEscuela | null | undefined,
): CapacidadesPlan => {
  if (!estadoPlan?.plan) {
    return {
      esSoloAsisport: false,
      esSaaSportLite: false,
      tieneSaaSportFull: true,
      incluyeAsisport: true,
      permiteCxP: true,
      permiteEstadisticas: true,
      permiteInventario: true,
      permiteCajasCompletas: true,
      permiteCatalogoCompleto: true,
      permiteGruposYHorarios: true,
      permiteProfesorTitular: true,
      permiteFotosAsistencia: false,
      permiteCobroPorAsistencias: true,
      permiteRolesCancha: true,
    };
  }

  const { plan, addons } = estadoPlan;
  const tieneSaaSportFull = Boolean(plan.incluye_saasport_full);
  const esSaaSportLite = Boolean(plan.incluye_saasport_lite && !plan.incluye_saasport_full);
  const incluyeAsisport = Boolean(plan.incluye_asisport);
  const esSoloAsisport = !plan.incluye_saasport_lite && !plan.incluye_saasport_full;

  return {
    esSoloAsisport,
    esSaaSportLite,
    tieneSaaSportFull,
    incluyeAsisport,
    permiteCxP: tieneSaaSportFull,
    permiteEstadisticas: tieneSaaSportFull,
    permiteInventario: tieneSaaSportFull,
    permiteCajasCompletas: tieneSaaSportFull,
    permiteCatalogoCompleto: tieneSaaSportFull,
    permiteGruposYHorarios: tieneSaaSportFull || incluyeAsisport,
    permiteProfesorTitular: incluyeAsisport,
    permiteFotosAsistencia: incluyeAsisport && Boolean(addons?.fotos_asistencia),
    permiteCobroPorAsistencias: incluyeAsisport,
    permiteRolesCancha: incluyeAsisport,
  };
};
