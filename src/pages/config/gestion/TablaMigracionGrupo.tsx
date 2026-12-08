import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LockOpen,
  Search,
  Sparkles,
  UserCheck,
  UserX,
} from 'lucide-react';
import { estaDefinido } from '../../../lib/gestionPropuesta';
import type { DecisionMigracion, GrupoGestion } from '../../../services/gestionesDeportivas';
import { CLAVE_SIN_GRUPO_ACTUAL, type FilaMigracion, type GrupoMigracionBucket } from './useMigracionGestion';

type FiltroEstado = 'todos' | 'pendiente' | 'migrara' | 'no_continua';

interface TablaMigracionGrupoProps {
  bucket: GrupoMigracionBucket | null;
  anioActual: number | null;
  anioDestino: number;
  gruposDestino: GrupoGestion[];
  sucursales: Array<{ id: string; nombre: string }>;
  revisado: boolean;
  puedeMarcarRevisado: boolean;
  motivoNoRevisable: string;
  marcando: boolean;
  onMarcarRevisado: (revisado: boolean) => void;
  puedeAnterior: boolean;
  puedeSiguiente: boolean;
  onAnterior: () => void;
  onSiguiente: () => void;
  onCambiarDestino: (filaId: string, grupoGestionId: string) => void;
  onCambiarDecision: (filaId: string, decision: DecisionMigracion) => void;
  onMoverEnBloque: (filaIds: Set<string>, grupoGestionId: string) => void;
  onMarcarDecisionEnBloque: (filaIds: Set<string>, decision: DecisionMigracion) => void;
  onAplicarSugerenciaBloque: (filaIds: Set<string>) => void;
}

const TablaMigracionGrupo: React.FC<TablaMigracionGrupoProps> = ({
  bucket,
  anioActual,
  anioDestino,
  gruposDestino,
  sucursales,
  revisado,
  puedeMarcarRevisado,
  motivoNoRevisable,
  marcando,
  onMarcarRevisado,
  puedeAnterior,
  puedeSiguiente,
  onAnterior,
  onSiguiente,
  onCambiarDestino,
  onCambiarDecision,
  onMoverEnBloque,
  onMarcarDecisionEnBloque,
  onAplicarSugerenciaBloque,
}) => {
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstado>('todos');
  const [seleccionados, setSeleccionados] = useState<Set<string>>(new Set());
  const [grupoBloqueId, setGrupoBloqueId] = useState('');

  const mapaSucursales = useMemo(
    () => new Map(sucursales.map(s => [s.id, s.nombre])),
    [sucursales],
  );

  const mapaGruposDestino = useMemo(
    () => new Map(gruposDestino.map(g => [g.id, g])),
    [gruposDestino],
  );

  const filasVisibles = useMemo<FilaMigracion[]>(() => {
    if (!bucket) return [];
    const termino = busqueda.trim().toLowerCase();
    return bucket.filas.filter(fila => {
      if (filtroEstado === 'pendiente' && estaDefinido(fila)) {
        return false;
      }
      if (filtroEstado === 'migrara' && fila.decision !== 'migrara') {
        return false;
      }
      if (filtroEstado === 'no_continua' && fila.decision !== 'no_continua') {
        return false;
      }
      if (termino && !fila.nombreCompleto.toLowerCase().includes(termino)) {
        return false;
      }
      return true;
    });
  }, [bucket, busqueda, filtroEstado]);

  if (!bucket) {
    return (
      <section className="migracion-panel-tabla migracion-panel-vacio">
        <p>Seleccioná un grupo de la izquierda para revisar y asignar sus alumnos.</p>
      </section>
    );
  }

  const idsVisibles = filasVisibles.map(f => f.id);
  const todosVisiblesSeleccionados =
    idsVisibles.length > 0 && idsVisibles.every(id => seleccionados.has(id));

  const toggleSeleccion = (filaId: string) => {
    if (revisado) return;
    setSeleccionados(prev => {
      const next = new Set(prev);
      if (next.has(filaId)) next.delete(filaId);
      else next.add(filaId);
      return next;
    });
  };

  const toggleTodosVisibles = () => {
    if (revisado) return;
    setSeleccionados(prev => {
      const next = new Set(prev);
      if (todosVisiblesSeleccionados) {
        for (const id of idsVisibles) next.delete(id);
      } else {
        for (const id of idsVisibles) next.add(id);
      }
      return next;
    });
  };

  const obtenerObjetivoBloque = (soloActivosSiSinSeleccion: boolean): Set<string> => {
    if (seleccionados.size > 0) return new Set(seleccionados);
    const base = filasVisibles.length > 0 ? filasVisibles : bucket.filas;
    const filtrados = soloActivosSiSinSeleccion
      ? base.filter(f => f.decision !== 'no_continua')
      : base;
    return new Set(filtrados.map(f => f.id));
  };

  const cantidadObjetivo = seleccionados.size > 0 ? seleccionados.size : filasVisibles.length;
  const etiquetaObjetivo =
    seleccionados.size > 0
      ? `${seleccionados.size} seleccionado(s)`
      : `todo el grupo visible (${filasVisibles.length})`;

  const tieneSugerencia = Boolean(bucket.grupoPropuesto);
  const nombreSucursal = (sucursalId: string | null) =>
    sucursalId ? mapaSucursales.get(sucursalId) || 'Sin sucursal' : 'Todas';

  return (
    <section className="migracion-panel-tabla" aria-label={`Alumnos de ${bucket.nombre}`}>
      <div className="migracion-tabla-header">
        <div>
          <div className="migracion-tabla-titulo-linea">
            <h3>
              {bucket.nombre}
              {bucket.hora ? ` · ${bucket.hora}` : ''}
            </h3>
            {bucket.clave !== CLAVE_SIN_GRUPO_ACTUAL && (
              <span className="migracion-chip-sucursal">{bucket.sucursalNombre}</span>
            )}
          </div>
          <p className="migracion-tabla-subtitulo">
            {bucket.clave === CLAVE_SIN_GRUPO_ACTUAL ? (
              'Alumnos activos sin grupo en la gestión vigente. Asignales un destino o marcalos como “No continúa”.'
            ) : tieneSugerencia && bucket.grupoPropuesto ? (
              <>
                Sugerencia automática:{' '}
                <strong>
                  {bucket.grupoPropuesto.nombre_snapshot} ·{' '}
                  {bucket.grupoPropuesto.hora_snapshot || 'Sin horario'}
                </strong>
              </>
            ) : (
              'Sin categoría siguiente en la misma sucursal.'
            )}
          </p>
        </div>

        <div className="migracion-header-acciones">
          {revisado ? (
            <div className="migracion-revision-confirmada">
              <span className="migracion-chip-revisado">
                <CheckCircle2 size={14} /> Revisado
              </span>
              <button
                type="button"
                className="btn-volver migracion-btn-compacto"
                onClick={() => onMarcarRevisado(false)}
                disabled={marcando}
                title="Reabrir este grupo para editar sus alumnos"
              >
                <LockOpen size={15} /> {marcando ? 'Reabriendo...' : 'Reabrir grupo'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn-nueva-cuenta migracion-btn-revisar"
              onClick={() => onMarcarRevisado(true)}
              disabled={marcando || !puedeMarcarRevisado}
              title={motivoNoRevisable || 'Confirmar que este grupo fue revisado'}
            >
              <CheckCircle2 size={15} /> {marcando ? 'Confirmando...' : 'Marcar grupo como revisado'}
            </button>
          )}

          <div className="migracion-nav-grupos">
            <button
              type="button"
              className="btn-volver migracion-btn-compacto"
              onClick={onAnterior}
              disabled={!puedeAnterior}
              title="Ir al grupo anterior"
            >
              <ChevronLeft size={16} /> Anterior
            </button>
            <button
              type="button"
              className="btn-volver migracion-btn-compacto"
              onClick={onSiguiente}
              disabled={!puedeSiguiente}
              title="Ir al siguiente grupo"
            >
              Siguiente <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {revisado && (
        <div className="migracion-nota-revisado">
          <CheckCircle2 size={15} />
          <span>Grupo confirmado. Reabrilo para editar.</span>
        </div>
      )}

      <div className="migracion-controles-bar">
        <div className="migracion-filtros-grupo">
          <label className="migracion-buscador">
            <Search size={15} />
            <input
              type="text"
              value={busqueda}
              onChange={event => setBusqueda(event.target.value)}
              placeholder="Buscar alumno..."
              aria-label="Buscar alumno por nombre"
            />
          </label>

          <select
            className="migracion-select-compacto"
            value={filtroEstado}
            onChange={event => setFiltroEstado(event.target.value as FiltroEstado)}
            aria-label="Filtrar por estado"
          >
            <option value="todos">Todos ({bucket.total})</option>
            <option value="pendiente">Pendientes ({bucket.pendientes})</option>
            <option value="migrara">Migrará</option>
            <option value="no_continua">No continúa ({bucket.noContinuan})</option>
          </select>
        </div>

        <div className="migracion-acciones-bloque">
          <span className="migracion-bloque-etiqueta">Aplicar a {etiquetaObjetivo}:</span>

          {tieneSugerencia && (
            <button
              type="button"
              className="btn-volver migracion-btn-sugerencia"
              disabled={revisado || cantidadObjetivo === 0}
              onClick={() => {
                onAplicarSugerenciaBloque(obtenerObjetivoBloque(true));
                setSeleccionados(new Set());
              }}
              title="Asignar el grupo sugerido a los alumnos elegidos"
            >
              <Sparkles size={15} /> Aplicar sugerencia
            </button>
          )}

          <div className="migracion-mover-bloque">
            <select
              className="migracion-select-compacto"
              value={grupoBloqueId}
              onChange={event => {
                const destinoId = event.target.value;
                if (!destinoId) return;
                onMoverEnBloque(obtenerObjetivoBloque(false), destinoId);
                setGrupoBloqueId('');
                setSeleccionados(new Set());
              }}
              disabled={revisado || cantidadObjetivo === 0}
              aria-label="Mover alumnos seleccionados a un grupo"
            >
              <option value="">Mover a…</option>
              {gruposDestino.map(grupo => (
                <option key={grupo.id} value={grupo.id}>
                  {grupo.nombre_snapshot} · {grupo.hora_snapshot || 'Sin horario'} (
                  {nombreSucursal(grupo.sucursal_id)})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="btn-volver migracion-btn-compacto"
            disabled={revisado || cantidadObjetivo === 0}
            onClick={() => {
              onMarcarDecisionEnBloque(obtenerObjetivoBloque(false), 'migrara');
              setSeleccionados(new Set());
            }}
            title="Marcar como Migrará"
          >
            <UserCheck size={15} /> Migrará
          </button>

          <button
            type="button"
            className="btn-volver migracion-btn-peligro"
            disabled={revisado || cantidadObjetivo === 0}
            onClick={() => {
              onMarcarDecisionEnBloque(obtenerObjetivoBloque(false), 'no_continua');
              setSeleccionados(new Set());
            }}
            title="Marcar como No continúa"
          >
            <UserX size={15} /> No continúa
          </button>
        </div>
      </div>

      <div className="migracion-tabla-scroll">
        <table className="migracion-tabla">
          <thead>
            <tr>
              <th className="col-check">
                <input
                  type="checkbox"
                  checked={todosVisiblesSeleccionados}
                  disabled={revisado || filasVisibles.length === 0}
                  onChange={toggleTodosVisibles}
                  aria-label="Seleccionar todos los alumnos visibles"
                />
              </th>
              <th>Alumno</th>
              <th>Grupo actual ({anioActual ?? 'actual'})</th>
              <th className="col-anio">Año nac.</th>
              <th>Grupo propuesto ({anioDestino})</th>
              <th className="col-decision">Decisión</th>
            </tr>
          </thead>
          <tbody>
            {filasVisibles.length === 0 ? (
              <tr>
                <td colSpan={6} className="migracion-tabla-vacia">
                  No hay alumnos que coincidan con el filtro en este grupo.
                </td>
              </tr>
            ) : (
              filasVisibles.map(fila => {
                const deshabilitarDestino = revisado || fila.decision === 'no_continua';
                const grupoDestinoObj = fila.grupo_gestion_id
                  ? mapaGruposDestino.get(fila.grupo_gestion_id) || null
                  : null;
                const cambioDeGrupo =
                  fila.decision !== 'no_continua' &&
                  Boolean(fila.grupo_gestion_id) &&
                  Boolean(fila.equivalenteActualId) &&
                  fila.grupo_gestion_id !== fila.equivalenteActualId;

                const sucursalDistinta =
                  fila.decision !== 'no_continua' &&
                  Boolean(fila.grupoActual) &&
                  Boolean(grupoDestinoObj) &&
                  (grupoDestinoObj?.sucursal_id ?? null) !== (fila.grupoActual?.sucursal_id ?? null);

                return (
                  <tr
                    key={fila.id}
                    className={
                      fila.decision === 'no_continua'
                        ? 'fila-no-continua'
                        : fila.decision === 'pendiente' || !fila.grupo_gestion_id
                          ? 'fila-pendiente'
                          : ''
                    }
                  >
                    <td className="col-check">
                      <input
                        type="checkbox"
                        checked={seleccionados.has(fila.id)}
                        disabled={revisado}
                        onChange={() => toggleSeleccion(fila.id)}
                        aria-label={`Seleccionar a ${fila.nombreCompleto}`}
                      />
                    </td>
                    <td className="col-alumno">
                      <span className="migracion-alumno-nombre">{fila.nombreCompleto}</span>
                      {fila.esSinFila && (
                        <span className="migracion-badge-nuevo" title="Alumno sin registro previo en esta planificación">
                          Sin asignar
                        </span>
                      )}
                    </td>
                    <td className="col-actual">
                      {fila.grupoActual ? (
                        <span className="migracion-grupo-actual-texto">
                          {fila.grupoActual.nombre_snapshot} ·{' '}
                          {fila.grupoActual.hora_snapshot || 'Sin horario'}
                        </span>
                      ) : (
                        <span className="migracion-grupo-actual-texto">Sin grupo</span>
                      )}
                    </td>
                    <td className="col-anio">{fila.anioNacimiento || '—'}</td>
                    <td className="col-destino">
                      <div className="migracion-destino-wrap">
                        {cambioDeGrupo && <ArrowRight size={14} className="migracion-icono-cambio" />}
                        <select
                          className={`migracion-select-destino ${cambioDeGrupo ? 'modificado' : ''}`}
                          disabled={deshabilitarDestino}
                          value={fila.grupo_gestion_id}
                          onChange={event => onCambiarDestino(fila.id, event.target.value)}
                          aria-label={`Grupo propuesto para ${fila.nombreCompleto}`}
                        >
                          {!fila.grupo_gestion_id && (
                            <option value="">Selecciona grupo destino</option>
                          )}
                          {gruposDestino.map(grupo => (
                            <option key={grupo.id} value={grupo.id}>
                              {grupo.nombre_snapshot} · {grupo.hora_snapshot || 'Sin horario'} (
                              {nombreSucursal(grupo.sucursal_id)})
                            </option>
                          ))}
                        </select>
                        {sucursalDistinta && (
                          <span
                            className="migracion-aviso-sucursal"
                            title={`Cambia de sucursal: ${nombreSucursal(fila.grupoActual?.sucursal_id ?? null)} → ${nombreSucursal(grupoDestinoObj?.sucursal_id ?? null)}`}
                          >
                            <AlertTriangle size={16} />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="col-decision">
                      <select
                        className="migracion-select-decision"
                        disabled={revisado}
                        value={fila.decision}
                        onChange={event =>
                          onCambiarDecision(fila.id, event.target.value as DecisionMigracion)
                        }
                        aria-label={`Decisión de migración para ${fila.nombreCompleto}`}
                      >
                        <option value="migrara">Migrará</option>
                        <option value="no_continua">No continúa</option>
                        <option value="pendiente">Pendiente</option>
                      </select>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default TablaMigracionGrupo;
