import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarRange,
  CheckCircle,
  ChevronLeft,
  Edit2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthSaaSport } from '../../lib/authHelper';
import { usePlanEscuela } from '../../hooks/usePlanEscuela';
import { obtenerCapacidadesPlan } from '../../lib/capacidadesPlan';
import { getAllHorarios, type Horario } from '../../services/maestros';
import { getUsuarios, puedeSerTitular } from '../../services/usuarios';
import type { Usuario } from '../../services/usuarios';
import { getSucursales } from '../../services/sucursales';
import {
  activarGestion,
  crearGrupoPlanificacion,
  crearGestionSiguiente,
  eliminarGrupoPlanificacion,
  getAlumnosActivosEscuela,
  getAlumnosGruposGestion,
  getEntrenadoresGruposGestion,
  getGestionesDeportivas,
  getGrupoActualAlumnos,
  getGruposGestion,
  getGruposRevisadosMigracion,
  guardarPlanificacionGestion,
  marcarGrupoMigracionRevisado,
  type AlumnoActivoEscuela,
  type AlumnoGrupo,
  type EntrenadorGrupo,
  type GestionDeportiva,
  type GrupoActualAlumno,
  type GrupoGestion,
  type NuevoGrupoPlanificacionPayload,
} from '../../services/gestionesDeportivas';
import FormularioGrupoPlanificacion from './gestion/FormularioGrupoPlanificacion';
import ModalRenombrarGrupo from './gestion/ModalRenombrarGrupo';
import PanelGruposMigracion from './gestion/PanelGruposMigracion';
import TablaMigracionGrupo from './gestion/TablaMigracionGrupo';
import { CLAVE_SIN_GRUPO_ACTUAL, useMigracionGestion } from './gestion/useMigracionGestion';
import './gestion/MigracionGestion.css';

const GestionAnual: React.FC = () => {
  const navigate = useNavigate();
  const { escuelaId, perfil, escuela } = useAuthSaaSport();
  const { data: estadoPlan } = usePlanEscuela(escuelaId, Boolean(escuelaId));
  const capsPlan = obtenerCapacidadesPlan(estadoPlan);
  const permiteProfesorTitular = capsPlan.permiteProfesorTitular;

  const [gestiones, setGestiones] = useState<GestionDeportiva[]>([]);
  const [grupos, setGrupos] = useState<GrupoGestion[]>([]);
  const [gruposOriginales, setGruposOriginales] = useState<GrupoGestion[]>([]);
  const [asignaciones, setAsignaciones] = useState<EntrenadorGrupo[]>([]);
  const [alumnos, setAlumnos] = useState<AlumnoGrupo[]>([]);
  const [gruposActualesAlumnos, setGruposActualesAlumnos] = useState<GrupoActualAlumno[]>([]);
  const [alumnosActivos, setAlumnosActivos] = useState<AlumnoActivoEscuela[]>([]);
  const [gruposRevisados, setGruposRevisados] = useState<Set<string>>(new Set());
  const [entrenadores, setEntrenadores] = useState<Usuario[]>([]);
  const [horarios, setHorarios] = useState<Horario[]>([]);
  const [sucursales, setSucursales] = useState<Array<{ id: string; nombre: string }>>([]);
  const [gestionId, setGestionId] = useState('');
  const [sucursalFiltro, setSucursalFiltro] = useState('');
  const [cambiosProfesores, setCambiosProfesores] = useState(false);
  const [mostrarFormNuevoGrupo, setMostrarFormNuevoGrupo] = useState(false);
  const [grupoRenombrarId, setGrupoRenombrarId] = useState<string | null>(null);
  const [creandoGrupo, setCreandoGrupo] = useState(false);
  const [eliminandoGrupoId, setEliminandoGrupoId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [marcandoRevision, setMarcandoRevision] = useState(false);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const esSuperAdmin = perfil?.rol === 'SuperAdministrador';
  const gestion = useMemo(() => gestiones.find(item => item.id === gestionId) || null, [gestiones, gestionId]);
  const gestionActiva = useMemo(
    () => gestiones.find(item => item.estado === 'activa') || null,
    [gestiones],
  );
  const assignmentByGroup = useMemo(
    () => new Map(asignaciones.map(item => [item.grupo_gestion_id, item.entrenador_id])),
    [asignaciones],
  );
  const mapaGruposOriginales = useMemo(
    () => new Map(gruposOriginales.map(item => [item.id, item])),
    [gruposOriginales],
  );
  const gruposModificados = useMemo(
    () =>
      grupos.filter(grupo => {
        const original = mapaGruposOriginales.get(grupo.id);
        if (!original) return false;
        return (
          grupo.nombre_snapshot.trim() !== original.nombre_snapshot.trim() ||
          (grupo.horario_id ?? null) !== (original.horario_id ?? null)
        );
      }),
    [grupos, mapaGruposOriginales],
  );
  const horariosActivos = useMemo(() => horarios.filter(h => h.activo), [horarios]);
  const puedeCrear = useMemo(() => {
    const zonaHoraria = escuela?.zona_horaria || 'America/La_Paz';
    const mesLocal = new Intl.DateTimeFormat('es-BO', { timeZone: zonaHoraria, month: 'numeric' }).format(new Date());
    return Number.parseInt(mesLocal, 10) === 12;
  }, [escuela?.zona_horaria]);

  const {
    filas,
    gruposBucket,
    grupoSeleccionadoId,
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
  } = useMigracionGestion({
    alumnosPlanificados: alumnos,
    gruposActualesAlumnos,
    alumnosActivos,
    gruposNuevos: grupos,
    sucursales,
    gruposRevisados,
  });

  const cambiosGrupos = gruposModificados.length > 0;
  const hayCambiosSinGuardar = cambiosSinGuardar || cambiosProfesores || cambiosGrupos;

  const gruposFiltrados = useMemo(() => {
    if (!sucursalFiltro) return gruposBucket;
    if (sucursalFiltro === CLAVE_SIN_GRUPO_ACTUAL) {
      return gruposBucket.filter(g => g.clave === CLAVE_SIN_GRUPO_ACTUAL);
    }
    return gruposBucket.filter(g => g.sucursalId === sucursalFiltro);
  }, [gruposBucket, sucursalFiltro]);

  const grupoActivoClave = useMemo(() => {
    if (gruposFiltrados.length === 0) return '';
    return gruposFiltrados.some(g => g.clave === grupoSeleccionadoId)
      ? grupoSeleccionadoId
      : gruposFiltrados[0].clave;
  }, [gruposFiltrados, grupoSeleccionadoId]);

  const indiceGrupoActual = useMemo(
    () => gruposFiltrados.findIndex(g => g.clave === grupoActivoClave),
    [gruposFiltrados, grupoActivoClave],
  );

  const bucketSeleccionado = useMemo(
    () => gruposFiltrados.find(g => g.clave === grupoActivoClave) || null,
    [gruposFiltrados, grupoActivoClave],
  );

  const mensajeError = (error: unknown, fallback: string) => {
    if (error instanceof Error) return error.message;
    if (typeof error === 'object' && error !== null && 'message' in error) {
      const text = (error as { message?: unknown }).message;
      if (typeof text === 'string' && text) return text;
    }
    return fallback;
  };

  const cargar = useCallback(async () => {
    if (!escuelaId || !perfil) return;
    setLoading(true);
    try {
      const [gestionData, usuariosData, sucursalesData, alumnosActivosData, horariosData] = await Promise.all([
        getGestionesDeportivas(escuelaId),
        getUsuarios(escuelaId, perfil),
        getSucursales(escuelaId),
        getAlumnosActivosEscuela(escuelaId),
        getAllHorarios(escuelaId),
      ]);
      setGestiones(gestionData);
      setEntrenadores(usuariosData);
      setSucursales(sucursalesData.map(item => ({ id: item.id, nombre: item.nombre })));
      setAlumnosActivos(alumnosActivosData);
      setHorarios(horariosData);

      const activa = gestionData.find(item => item.estado === 'activa') || null;
      const seleccion = gestionId && gestionData.some(item => item.id === gestionId)
        ? gestionId
        : gestionData.find(item => item.estado === 'planificacion')?.id || activa?.id || '';
      setGestionId(seleccion);

      const gestionSeleccionada = gestionData.find(item => item.id === seleccion) || null;
      const esPlanificacion = gestionSeleccionada?.estado === 'planificacion';

      if (seleccion) {
        const [grupoData, asignacionData, alumnoData, grupoActualData, revisadosData] = await Promise.all([
          getGruposGestion(seleccion),
          getEntrenadoresGruposGestion(seleccion),
          getAlumnosGruposGestion(seleccion),
          activa ? getGrupoActualAlumnos(activa.id) : Promise.resolve([]),
          esPlanificacion ? getGruposRevisadosMigracion(seleccion) : Promise.resolve([]),
        ]);
        setGrupos(grupoData);
        setGruposOriginales(grupoData);
        setAsignaciones(asignacionData);
        setAlumnos(alumnoData);
        setGruposActualesAlumnos(grupoActualData);
        setGruposRevisados(new Set(revisadosData));
      } else {
        setGrupos([]);
        setGruposOriginales([]);
        setAsignaciones([]);
        setAlumnos([]);
        setGruposActualesAlumnos([]);
        setGruposRevisados(new Set());
      }
      setGrupoRenombrarId(null);
      setCambiosProfesores(false);
      limpiarEdiciones();
    } catch (error: unknown) {
      setMessage({ type: 'error', text: mensajeError(error, 'No se pudo cargar la gestión anual.') });
    } finally {
      setLoading(false);
    }
  }, [escuelaId, perfil, gestionId, limpiarEdiciones]);

  useEffect(() => { void cargar(); }, [cargar]);

  const seleccionarGestion = async (id: string) => {
    setGestionId(id);
    setMessage(null);
    setCambiosProfesores(false);
    setMostrarFormNuevoGrupo(false);
    setGrupoRenombrarId(null);
    limpiarEdiciones();
    if (!id) {
      setGrupos([]);
      setGruposOriginales([]);
      setAsignaciones([]);
      setAlumnos([]);
      setGruposActualesAlumnos([]);
      setGruposRevisados(new Set());
      return;
    }
    const gestionObjetivo = gestiones.find(item => item.id === id) || null;
    const esPlanificacion = gestionObjetivo?.estado === 'planificacion';
    try {
      const [grupoData, asignacionData, alumnoData, grupoActualData, revisadosData] = await Promise.all([
        getGruposGestion(id),
        getEntrenadoresGruposGestion(id),
        getAlumnosGruposGestion(id),
        gestionActiva ? getGrupoActualAlumnos(gestionActiva.id) : Promise.resolve([]),
        esPlanificacion ? getGruposRevisadosMigracion(id) : Promise.resolve([]),
      ]);
      setGrupos(grupoData);
      setGruposOriginales(grupoData);
      setAsignaciones(asignacionData);
      setAlumnos(alumnoData);
      setGruposActualesAlumnos(grupoActualData);
      setGruposRevisados(new Set(revisadosData));
    } catch (error: unknown) {
      setMessage({ type: 'error', text: mensajeError(error, 'No se pudo cargar el detalle de la gestión.') });
    }
  };

  const nombreSucursal = (sucursalId: string | null) => {
    if (!sucursalId) return 'Todas';
    return sucursales.find(item => item.id === sucursalId)?.nombre || 'Sucursal no encontrada';
  };

  const crear = async () => {
    setCreating(true);
    setMessage(null);
    try {
      const resultado = await crearGestionSiguiente();
      setMessage({ type: 'success', text: `Gestión ${resultado.anio} creada con ${resultado.grupos_copiados} grupo(s) copiado(s).` });
      await cargar();
    } catch (error: unknown) {
      setMessage({ type: 'error', text: mensajeError(error, 'No se pudo crear la próxima gestión.') });
    } finally {
      setCreating(false);
    }
  };

  const guardar = async () => {
    if (!gestion || gestion.estado !== 'planificacion') return;
    setSaving(true);
    setMessage(null);
    try {
      const grupoRespaldoId = grupos[0]?.id || '';
      const alumnosPayload = filas
        .filter(fila => !(fila.esSinFila && fila.decision === 'pendiente' && !fila.grupo_gestion_id))
        .map(fila => ({
          alumno_id: fila.alumno_id,
          grupo_gestion_id:
            fila.decision === 'no_continua'
              ? fila.grupo_gestion_id || fila.grupoPropuesto?.id || grupoRespaldoId
              : fila.grupo_gestion_id,
          decision: fila.decision,
        }))
        .filter(item => Boolean(item.grupo_gestion_id));

      await guardarPlanificacionGestion(gestion.id, {
        grupos: gruposModificados.map(group => ({
          id: group.id,
          nombre_snapshot:
            group.grupo_id === null
              ? group.nombre_snapshot.trim()
              : mapaGruposOriginales.get(group.id)?.nombre_snapshot || group.nombre_snapshot,
          horario_id: group.horario_id ?? null,
        })),
        entrenadores: grupos
          .map(group => ({ grupo_gestion_id: group.id, entrenador_id: assignmentByGroup.get(group.id) || '' }))
          .filter(item => item.entrenador_id),
        alumnos: alumnosPayload,
      });
      limpiarEdiciones();
      setCambiosProfesores(false);
      setMessage({ type: 'success', text: 'Planificación guardada correctamente.' });
      await cargar();
    } catch (error: unknown) {
      setMessage({ type: 'error', text: mensajeError(error, 'No se pudo guardar la planificación.') });
    } finally {
      setSaving(false);
    }
  };

  const manejarCrearGrupo = async (payload: NuevoGrupoPlanificacionPayload) => {
    if (!gestion || gestion.estado !== 'planificacion') return;
    setCreandoGrupo(true);
    setMessage(null);
    try {
      await crearGrupoPlanificacion(gestion.id, payload);
      setMostrarFormNuevoGrupo(false);
      setMessage({
        type: 'success',
        text: `Grupo "${payload.nombre}" agregado al borrador ${gestion.anio}.`,
      });
      await cargar();
    } catch (error: unknown) {
      setMessage({
        type: 'error',
        text: mensajeError(error, 'No se pudo agregar el grupo al borrador.'),
      });
    } finally {
      setCreandoGrupo(false);
    }
  };

  const manejarEliminarGrupo = async (grupo: GrupoGestion) => {
    if (!gestion || gestion.estado !== 'planificacion') return;
    const confirmado = window.confirm(
      `¿Quitar el grupo "${grupo.nombre_snapshot}" del borrador ${gestion.anio}? Solo se eliminará de la planificación futura.`,
    );
    if (!confirmado) return;
    setEliminandoGrupoId(grupo.id);
    setMessage(null);
    try {
      await eliminarGrupoPlanificacion(gestion.id, grupo.id);
      setMessage({
        type: 'success',
        text: `Grupo "${grupo.nombre_snapshot}" quitado del borrador ${gestion.anio}.`,
      });
      await cargar();
    } catch (error: unknown) {
      setMessage({
        type: 'error',
        text: mensajeError(error, 'No se pudo quitar el grupo del borrador.'),
      });
    } finally {
      setEliminandoGrupoId(null);
    }
  };

  const manejarMarcarRevisado = async (revisado: boolean) => {
    if (!gestion || gestion.estado !== 'planificacion' || !bucketSeleccionado) return;
    setMarcandoRevision(true);
    setMessage(null);
    const claveActual = bucketSeleccionado.clave;
    try {
      await marcarGrupoMigracionRevisado(gestion.id, claveActual, revisado);
      setGruposRevisados(prev => {
        const next = new Set(prev);
        if (revisado) next.add(claveActual);
        else next.delete(claveActual);
        return next;
      });
      setMessage({
        type: 'success',
        text: revisado
          ? `Grupo ${bucketSeleccionado.nombre} confirmado como revisado.`
          : `Grupo ${bucketSeleccionado.nombre} reabierto para edición.`,
      });

      if (revisado && gruposFiltrados.length > 1) {
        const siguientes = [
          ...gruposFiltrados.slice(indiceGrupoActual + 1),
          ...gruposFiltrados.slice(0, Math.max(0, indiceGrupoActual)),
        ];
        const proximoNoRevisado = siguientes.find(
          g => g.clave !== claveActual && !gruposRevisados.has(g.clave),
        );
        if (proximoNoRevisado) {
          setGrupoSeleccionadoId(proximoNoRevisado.clave);
        }
      }
    } catch (error: unknown) {
      setMessage({
        type: 'error',
        text: mensajeError(error, 'No se pudo actualizar el estado de revisión del grupo.'),
      });
    } finally {
      setMarcandoRevision(false);
    }
  };

  const activar = async () => {
    if (!gestion || gestion.estado !== 'planificacion') return;
    const faltanGrupos = totalesGlobales.totalGrupos - totalesGlobales.gruposRevisados;
    if (hayCambiosSinGuardar || totalesGlobales.pendientes > 0 || faltanGrupos > 0) return;
    if (!window.confirm(`¿Activar la gestión ${gestion.anio}? Esta operación cerrará la gestión actual.`)) return;
    setSaving(true);
    setMessage(null);
    try {
      const resultado = await activarGestion(gestion.id);
      setMessage({ type: 'success', text: `Gestión activada: ${resultado.alumnos_migrados} alumno(s) migrado(s) y ${resultado.alumnos_no_continuan} marcado(s) como no continúa.` });
      await cargar();
    } catch (error: unknown) {
      setMessage({ type: 'error', text: mensajeError(error, 'No se pudo activar la gestión.') });
    } finally {
      setSaving(false);
    }
  };

  const manejarSugerenciaGlobal = () => {
    if (cantidadConPropuesta === 0) return;
    const confirmado = window.confirm(
      `¿Aplicar la categoría siguiente sugerida a los ${cantidadConPropuesta} alumno(s) de grupos sin confirmar? Los grupos ya revisados y alumnos en “No continúa” no se modificarán.`,
    );
    if (!confirmado) return;
    const modificados = aplicarSugerenciaGlobal();
    setMessage({
      type: 'success',
      text: modificados > 0
        ? `Se actualizó el grupo propuesto de ${modificados} alumno(s). Guardá los cambios para conservar el borrador.`
        : 'Todos los alumnos con sugerencia ya tenían asignado su grupo siguiente.',
    });
  };

  if (!esSuperAdmin) {
    return (
      <main className="main-content">
        <div className="pc-header"><h1 className="pc-titulo"><ShieldAlert size={28} /> Acceso restringido</h1></div>
        <p>Solo un SuperAdministrador puede gestionar las asignaciones anuales.</p>
        {gestion?.estado === 'planificacion' && (() => {
        const grupoObjetivo = grupoRenombrarId
          ? grupos.find(item => item.id === grupoRenombrarId && item.grupo_id === null) || null
          : null;
        if (!grupoObjetivo) return null;
        const nombreOriginalGuardado =
          mapaGruposOriginales.get(grupoObjetivo.id)?.nombre_snapshot ||
          grupoObjetivo.nombre_snapshot;
        const otrosNombres = grupos
          .filter(item => item.id !== grupoObjetivo.id)
          .map(item => item.nombre_snapshot.trim().toLowerCase());

        return (
          <ModalRenombrarGrupo
            grupo={grupoObjetivo}
            nombreOriginalGuardado={nombreOriginalGuardado}
            anio={gestion.anio}
            otrosNombresEnGestion={otrosNombres}
            onConfirmar={nuevoNombre => {
              setGrupos(prev =>
                prev.map(row =>
                  row.id === grupoObjetivo.id ? { ...row, nombre_snapshot: nuevoNombre } : row,
                ),
              );
              setGrupoRenombrarId(null);
            }}
            onCerrar={() => setGrupoRenombrarId(null)}
          />
        );
      })()}
    </main>
    );
  }

  const todosDefinidos = totalesGlobales.pendientes === 0;
  const gruposSinRevisar = Math.max(0, totalesGlobales.totalGrupos - totalesGlobales.gruposRevisados);
  const bloquearActivacion = saving || !todosDefinidos || hayCambiosSinGuardar || gruposSinRevisar > 0;
  const motivoBloqueoActivacion = hayCambiosSinGuardar
    ? 'Guardá los cambios antes de activar la gestión.'
    : !todosDefinidos
      ? `Faltan ${totalesGlobales.pendientes} alumno(s) por definir antes de activar.`
      : gruposSinRevisar > 0
        ? `Faltan ${gruposSinRevisar} grupo(s) por marcar como revisados.`
        : '';

  const grupoSeleccionadoTieneCambios = bucketSeleccionado
    ? gruposConCambios.has(bucketSeleccionado.clave)
    : false;
  const puedeMarcarRevisado = Boolean(
    bucketSeleccionado && bucketSeleccionado.completo && !grupoSeleccionadoTieneCambios,
  );
  const motivoNoRevisable = !bucketSeleccionado
    ? ''
    : grupoSeleccionadoTieneCambios
      ? 'Guardá los cambios antes de confirmar'
      : !bucketSeleccionado.completo
        ? `Faltan ${bucketSeleccionado.pendientes} alumnos por definir`
        : '';

  const porcentajeGlobal =
    totalesGlobales.total > 0
      ? Math.round((totalesGlobales.definidos / totalesGlobales.total) * 100)
      : 100;

  return (
    <main className="main-content">
      <div className="pc-header">
        <div className="pc-header-izq">
          <button
            className="btn-volver"
            onClick={() => navigate('/panel-escuela/grupos-horarios')}
            aria-label="Volver a Grupos y Horarios"
            title="Volver a Grupos y Horarios"
          >
            <ChevronLeft size={20} />
          </button>
          <div>
            <h1 className="pc-titulo">
              <CalendarRange size={28} style={{ marginRight: '0.5rem', color: 'var(--primary)' }} /> Cambio de gestión
            </h1>
            <p className="pc-subtitulo">
              {permiteProfesorTitular
                ? 'Planifica grupos y profesores sin alterar el historial vigente.'
                : 'Planifica grupos y migración de alumnos sin alterar el historial vigente.'}
            </p>
          </div>
        </div>
        <div className="pc-header-acciones" style={{ display: 'flex', gap: '0.5rem' }}>
          <button className="btn-volver" onClick={() => void cargar()} title="Actualizar">
            <RefreshCw size={18} />
          </button>
          {puedeCrear && !gestiones.some(item => item.estado === 'planificacion') && (
            <button className="btn-nueva-cuenta" onClick={() => void crear()} disabled={creating}>
              {creating ? 'Creando...' : 'Preparar próxima gestión'}
            </button>
          )}
        </div>
      </div>

      {message && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.8rem 1rem',
            borderRadius: 'var(--radius-md)',
            border: `1px solid ${message.type === 'success' ? 'var(--success)' : 'var(--danger)'}`,
            color: message.type === 'success' ? 'var(--success)' : 'var(--danger)',
            background: message.type === 'success' ? 'var(--success-bg)' : 'var(--danger-bg)',
          }}
        >
          {message.text}
        </div>
      )}

      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          padding: '1rem 1.25rem',
          marginBottom: '1.25rem',
        }}
      >
        <label className="form-campo">
          <span>Gestión</span>
          <select
            value={gestionId}
            onChange={event => void seleccionarGestion(event.target.value)}
            disabled={loading}
            style={{
              maxWidth: '360px',
              padding: '0.6rem 0.8rem',
              background: 'var(--bg-input)',
              border: '1px solid var(--border)',
              color: 'var(--text-primary)',
              height: '42px',
            }}
          >
            <option value="">Selecciona una gestión</option>
            {gestiones.map(item => (
              <option key={item.id} value={item.id}>
                {item.anio} · {item.estado}
              </option>
            ))}
          </select>
        </label>
        {gestion?.estado === 'planificacion' && (
          <p style={{ margin: '0.75rem 0 0', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
            Podés revisar, guardar y confirmar cada grupo por separado. La gestión activa no cambia hasta pulsar “Activar gestión”.
          </p>
        )}
        {gestion?.estado === 'activa' && (
          <p style={{ margin: '0.75rem 0 0', color: 'var(--success)', fontSize: '0.88rem' }}>
            <CheckCircle size={15} style={{ verticalAlign: 'middle' }} /> Gestión vigente
          </p>
        )}
      </div>

      {loading ? (
        <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Cargando gestión...</div>
      ) : !gestion ? (
        <div style={{ padding: '2rem', color: 'var(--text-secondary)' }}>No hay gestiones disponibles.</div>
      ) : (
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-lg)',
            overflow: 'hidden',
          }}
        >
          {gestion.estado === 'planificacion' && (
            <div className="migracion-grupos-card-header">
              <div>
                <h2>Grupos de la gestión {gestion.anio}</h2>
                <p>Creá categorías nuevas o ajustá horarios y profesores solo para el próximo ciclo.</p>
              </div>
              <button
                type="button"
                className="btn-nueva-cuenta"
                onClick={() => setMostrarFormNuevoGrupo(prev => !prev)}
                disabled={saving || creandoGrupo}
              >
                <Plus size={16} /> {mostrarFormNuevoGrupo ? 'Ocultar formulario' : 'Nuevo grupo'}
              </button>
            </div>
          )}

          {gestion.estado === 'planificacion' && mostrarFormNuevoGrupo && (
            <FormularioGrupoPlanificacion
              anio={gestion.anio}
              sucursales={sucursales}
              horarios={horarios}
              entrenadores={entrenadores}
              permiteProfesorTitular={permiteProfesorTitular}
              enviando={creandoGrupo}
              onCrear={manejarCrearGrupo}
              onCancelar={() => setMostrarFormNuevoGrupo(false)}
            />
          )}

          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)' }}>
                <th style={{ padding: '1rem' }}>Grupo</th>
                <th style={{ padding: '1rem' }}>Sucursal</th>
                <th style={{ padding: '1rem' }}>Horario</th>
                {gestion.estado === 'planificacion' && (
                  <th style={{ padding: '1rem' }}>Alumnos {gestion.anio}</th>
                )}
                {permiteProfesorTitular && <th style={{ padding: '1rem' }}>Profesor principal</th>}
                {gestion.estado === 'planificacion' && (
                  <th style={{ padding: '1rem', width: '76px', textAlign: 'right' }}>Acción</th>
                )}
              </tr>
            </thead>
            <tbody>
              {grupos.map(group => {
                const original = mapaGruposOriginales.get(group.id);
                const nombreCambiado = Boolean(
                  original && group.nombre_snapshot.trim() !== original.nombre_snapshot.trim(),
                );
                const horarioCambiado = Boolean(
                  original && (group.horario_id ?? null) !== (original.horario_id ?? null),
                );
                const horarioActualInactivo =
                  Boolean(group.horario_id) &&
                  !horariosActivos.some(h => h.id === group.horario_id);

                const cantidadDestino = conteoPorGrupoDestino.get(group.id) || 0;
                const deshabilitarQuitar =
                  saving ||
                  eliminandoGrupoId !== null ||
                  cantidadDestino > 0 ||
                  grupos.length <= 1 ||
                  hayCambiosSinGuardar;
                const motivoQuitar = hayCambiosSinGuardar
                  ? 'Guardá los cambios antes de quitar un grupo'
                  : cantidadDestino > 0
                    ? 'Reubicá los alumnos asignados antes de quitar este grupo'
                    : grupos.length <= 1
                      ? 'Debe quedar al menos un grupo en la gestión'
                      : 'Quitar grupo del borrador';

                return (
                  <tr key={group.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>
                      {gestion.estado === 'planificacion' && group.grupo_id === null ? (
                        <div className="migracion-grupo-nombre-celda">
                          <div className="migracion-grupo-nombre-linea">
                            <span>{group.nombre_snapshot}</span>
                            <span className="migracion-badge-grupo-nuevo">Nuevo</span>
                            <button
                              type="button"
                              className="migracion-btn-icono-suave"
                              onClick={() => setGrupoRenombrarId(group.id)}
                              disabled={saving || creandoGrupo}
                              title="Corregir nombre del grupo nuevo"
                              aria-label={`Corregir nombre del grupo nuevo ${group.nombre_snapshot}`}
                            >
                              <Edit2 size={14} />
                            </button>
                          </div>
                          {nombreCambiado && original && (
                            <div className="migracion-grupo-antes-linea">
                              <span>Antes: {original.nombre_snapshot}</span>
                              <button
                                type="button"
                                className="migracion-btn-icono-suave"
                                onClick={() =>
                                  setGrupos(prev =>
                                    prev.map(row =>
                                      row.id === group.id
                                        ? { ...row, nombre_snapshot: original.nombre_snapshot }
                                        : row,
                                    ),
                                  )
                                }
                                disabled={saving}
                                title="Restaurar nombre original"
                                aria-label={`Restaurar nombre original de ${original.nombre_snapshot}`}
                              >
                                <RotateCcw size={13} />
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        group.nombre_snapshot
                      )}
                    </td>
                    <td style={{ padding: '0.85rem 1rem' }}>{nombreSucursal(group.sucursal_id)}</td>
                    <td style={{ padding: '0.85rem 1rem' }}>
                      {gestion.estado === 'planificacion' ? (
                        <select
                          className={`migracion-select-horario ${horarioCambiado ? 'modificado' : ''}`}
                          value={group.horario_id || ''}
                          disabled={saving}
                          aria-label={`Horario de ${group.nombre_snapshot}`}
                          onChange={event => {
                            const nuevoHorarioId = event.target.value || null;
                            const horaEncontrada = nuevoHorarioId
                              ? horarios.find(h => h.id === nuevoHorarioId)?.hora ?? null
                              : null;
                            setGrupos(prev =>
                              prev.map(row =>
                                row.id === group.id
                                  ? {
                                      ...row,
                                      horario_id: nuevoHorarioId,
                                      hora_snapshot: horaEncontrada,
                                    }
                                  : row,
                              ),
                            );
                          }}
                        >
                          <option value="">Sin horario</option>
                          {horarioActualInactivo && group.horario_id && (
                            <option value={group.horario_id}>
                              {group.hora_snapshot || 'Horario actual'} (inactivo)
                            </option>
                          )}
                          {horariosActivos.map(horario => (
                            <option key={horario.id} value={horario.id}>
                              {horario.hora}
                            </option>
                          ))}
                        </select>
                      ) : (
                        group.hora_snapshot || 'Sin horario'
                      )}
                    </td>
                    {gestion.estado === 'planificacion' && (
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <span
                          className={`migracion-conteo-destino ${cantidadDestino === 0 ? 'vacio' : ''}`}
                          title={cantidadDestino === 0 ? 'Este grupo aún no recibe alumnos' : `${cantidadDestino} alumno(s) asignado(s)`}
                        >
                          {cantidadDestino}
                        </span>
                      </td>
                    )}
                    {permiteProfesorTitular && (
                      <td style={{ padding: '0.85rem 1rem' }}>
                        {gestion.estado === 'planificacion' ? (
                          <select
                            value={assignmentByGroup.get(group.id) || ''}
                            onChange={event => {
                              setAsignaciones(previous => {
                                const next = previous.filter(item => item.grupo_gestion_id !== group.id);
                                return event.target.value
                                  ? [
                                      ...next,
                                      {
                                        id: `draft-${group.id}`,
                                        escuela_id: group.escuela_id,
                                        entrenador_id: event.target.value,
                                        grupo_gestion_id: group.id,
                                        gestion_id: group.gestion_id,
                                        estado: 'planificada',
                                        vigente_desde: null,
                                        vigente_hasta: null,
                                        motivo: 'planificacion_manual',
                                      },
                                    ]
                                  : next;
                              });
                              setCambiosProfesores(true);
                            }}
                            style={{
                              width: '100%',
                              minWidth: '220px',
                              padding: '0.5rem',
                              background: 'var(--bg-input)',
                              border: '1px solid var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <option value="">Selecciona profesor</option>
                            {entrenadores
                              .filter(user => puedeSerTitular(user, group.sucursal_id))
                              .map(user => (
                                <option key={user.id} value={user.id}>
                                  {user.nombres} {user.apellidos}
                                  {user.rol === 'Administrador' ? ' (Administrador)' : ''}
                                </option>
                              ))}
                          </select>
                        ) : (
                          <span>
                            {entrenadores.find(user => user.id === assignmentByGroup.get(group.id))?.nombres || 'Sin asignar'}
                          </span>
                        )}
                      </td>
                    )}
                    {gestion.estado === 'planificacion' && (
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                        <button
                          type="button"
                          className="migracion-btn-quitar-grupo"
                          onClick={() => void manejarEliminarGrupo(group)}
                          disabled={deshabilitarQuitar}
                          title={motivoQuitar}
                          aria-label={`Quitar grupo ${group.nombre_snapshot} del borrador`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {gestion.estado === 'planificacion' && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: '0.75rem',
                padding: '1rem',
              }}
            >
              {motivoBloqueoActivacion && (
                <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginRight: 'auto' }}>
                  {motivoBloqueoActivacion}
                </span>
              )}
              <button className="btn-volver" onClick={() => void guardar()} disabled={saving}>
                <Save size={17} /> {saving ? 'Guardando...' : 'Guardar borrador'}
              </button>
              <button
                className="btn-nueva-cuenta"
                onClick={() => void activar()}
                disabled={bloquearActivacion}
                title={motivoBloqueoActivacion || `Activar gestión ${gestion.anio}`}
              >
                <Lock size={17} /> Activar gestión
              </button>
            </div>
          )}
        </div>
      )}

      {gestion?.estado === 'planificacion' && filas.length > 0 && (
        <section className="migracion-contenedor" aria-label="Migración de alumnos por grupo">
          <div className="migracion-cabecera-global">
            <div>
              <h2>Migración de alumnos</h2>
              <p>
                Revisá grupo por grupo desde {gestionActiva?.anio ?? 'la gestión actual'} hacia {gestion.anio}.
                Confirmá cada grupo con “Marcar grupo como revisado” antes de activar.
              </p>
              {cantidadSugerenciasPendientes > 0 && (
                <p className="migracion-aviso-precarga">
                  Se precargaron {cantidadSugerenciasPendientes} sugerencias de categoría siguiente. Revisalas y guardá el avance.
                </p>
              )}
            </div>

            <div className="migracion-global-acciones">
              {hayCambiosSinGuardar && (
                <span className="migracion-badge-borrador">
                  <AlertCircle size={14} /> Cambios sin guardar
                </span>
              )}
              <button
                type="button"
                className="btn-volver migracion-btn-sugerencia"
                onClick={manejarSugerenciaGlobal}
                disabled={saving || cantidadConPropuesta === 0}
                title="Sugerir la siguiente categoría dentro de la misma sucursal para todos los grupos sin confirmar"
              >
                <Sparkles size={16} /> Aplicar sugerencia a todos los grupos
              </button>
            </div>
          </div>

          <div className="migracion-progreso-global">
            <div className="migracion-progreso-texto">
              <span>
                <strong>{totalesGlobales.definidos} de {totalesGlobales.total} alumnos definidos</strong> ({porcentajeGlobal}%)
                {' · '}
                {totalesGlobales.migraran} migran · {totalesGlobales.noContinuan} no continúan ·{' '}
                {totalesGlobales.pendientes} pendientes
              </span>
              <span>
                {totalesGlobales.gruposRevisados} de {totalesGlobales.totalGrupos} grupos revisados
              </span>
            </div>
            <div className="migracion-barra-fondo" aria-hidden="true">
              <div
                className={`migracion-barra-relleno ${todosDefinidos && gruposSinRevisar === 0 ? 'completa' : ''}`}
                style={{ width: `${porcentajeGlobal}%` }}
              />
            </div>
          </div>

          <div className="migracion-dos-paneles">
            <PanelGruposMigracion
              grupos={gruposFiltrados}
              sucursales={sucursales}
              sucursalFiltro={sucursalFiltro}
              onCambiarSucursalFiltro={setSucursalFiltro}
              grupoSeleccionadoId={grupoActivoClave}
              onSeleccionarGrupo={setGrupoSeleccionadoId}
            />

            <TablaMigracionGrupo
              key={bucketSeleccionado?.clave || 'vacio'}
              bucket={bucketSeleccionado}
              anioActual={gestionActiva?.anio ?? null}
              anioDestino={gestion.anio}
              gruposDestino={grupos}
              sucursales={sucursales}
              revisado={Boolean(bucketSeleccionado?.revisado)}
              puedeMarcarRevisado={puedeMarcarRevisado}
              motivoNoRevisable={motivoNoRevisable}
              marcando={marcandoRevision}
              onMarcarRevisado={revisado => void manejarMarcarRevisado(revisado)}
              puedeAnterior={indiceGrupoActual > 0}
              puedeSiguiente={indiceGrupoActual >= 0 && indiceGrupoActual < gruposFiltrados.length - 1}
              onAnterior={() => {
                if (indiceGrupoActual > 0) {
                  setGrupoSeleccionadoId(gruposFiltrados[indiceGrupoActual - 1].clave);
                }
              }}
              onSiguiente={() => {
                if (indiceGrupoActual >= 0 && indiceGrupoActual < gruposFiltrados.length - 1) {
                  setGrupoSeleccionadoId(gruposFiltrados[indiceGrupoActual + 1].clave);
                }
              }}
              onCambiarDestino={actualizarDestino}
              onCambiarDecision={actualizarDecision}
              onMoverEnBloque={moverFilasEnBloque}
              onMarcarDecisionEnBloque={marcarDecisionEnBloque}
              onAplicarSugerenciaBloque={aplicarSugerenciaFilas}
            />
          </div>

          <div className="migracion-pie-acciones">
            <span className="migracion-pie-estado">
              {hayCambiosSinGuardar
                ? 'Tenés cambios o sugerencias pendientes por guardar en este borrador.'
                : gruposSinRevisar > 0
                  ? `Faltan ${gruposSinRevisar} grupo(s) por confirmar como revisados.`
                  : 'Todo guardado y confirmado. Ya podés activar la gestión.'}
            </span>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button className="btn-volver" onClick={() => void guardar()} disabled={saving}>
                <Save size={17} /> {saving ? 'Guardando...' : 'Guardar avance'}
              </button>
              <button
                className="btn-nueva-cuenta"
                onClick={() => void activar()}
                disabled={bloquearActivacion}
                title={motivoBloqueoActivacion || `Activar gestión ${gestion.anio}`}
              >
                <Lock size={17} /> Activar gestión
              </button>
            </div>
          </div>
        </section>
      )}
      {gestion?.estado === 'planificacion' && (() => {
        const grupoObjetivo = grupoRenombrarId
          ? grupos.find(item => item.id === grupoRenombrarId && item.grupo_id === null) || null
          : null;
        if (!grupoObjetivo) return null;
        const nombreOriginalGuardado =
          mapaGruposOriginales.get(grupoObjetivo.id)?.nombre_snapshot ||
          grupoObjetivo.nombre_snapshot;
        const otrosNombres = grupos
          .filter(item => item.id !== grupoObjetivo.id)
          .map(item => item.nombre_snapshot.trim().toLowerCase());

        return (
          <ModalRenombrarGrupo
            grupo={grupoObjetivo}
            nombreOriginalGuardado={nombreOriginalGuardado}
            anio={gestion.anio}
            otrosNombresEnGestion={otrosNombres}
            onConfirmar={nuevoNombre => {
              setGrupos(prev =>
                prev.map(row =>
                  row.id === grupoObjetivo.id ? { ...row, nombre_snapshot: nuevoNombre } : row,
                ),
              );
              setGrupoRenombrarId(null);
            }}
            onCerrar={() => setGrupoRenombrarId(null)}
          />
        );
      })()}
    </main>
  );
};

export default GestionAnual;
