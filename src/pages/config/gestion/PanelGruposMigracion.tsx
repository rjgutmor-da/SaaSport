import React from 'react';
import { CheckCircle2, Clock, Users } from 'lucide-react';
import { CLAVE_SIN_GRUPO_ACTUAL, type GrupoMigracionBucket } from './useMigracionGestion';

interface PanelGruposMigracionProps {
  grupos: GrupoMigracionBucket[];
  sucursales: Array<{ id: string; nombre: string }>;
  sucursalFiltro: string;
  onCambiarSucursalFiltro: (sucursalId: string) => void;
  grupoSeleccionadoId: string;
  onSeleccionarGrupo: (clave: string) => void;
}

const PanelGruposMigracion: React.FC<PanelGruposMigracionProps> = ({
  grupos,
  sucursales,
  sucursalFiltro,
  onCambiarSucursalFiltro,
  grupoSeleccionadoId,
  onSeleccionarGrupo,
}) => {
  const tieneSinGrupo = grupos.some(g => g.clave === CLAVE_SIN_GRUPO_ACTUAL);

  return (
    <aside className="migracion-panel-grupos" aria-label="Grupos actuales para migración">
      <div className="migracion-panel-cabecera">
        <div className="migracion-panel-titulo-fila">
          <span className="migracion-panel-titulo">Grupos actuales</span>
          <span className="migracion-panel-contador">{grupos.length}</span>
        </div>

        <select
          className="migracion-select-filtro"
          value={sucursalFiltro}
          onChange={event => onCambiarSucursalFiltro(event.target.value)}
          aria-label="Filtrar grupos por sucursal"
        >
          <option value="">Todas las sucursales</option>
          {sucursales.map(sucursal => (
            <option key={sucursal.id} value={sucursal.id}>
              {sucursal.nombre}
            </option>
          ))}
          {tieneSinGrupo && <option value={CLAVE_SIN_GRUPO_ACTUAL}>Sin grupo actual</option>}
        </select>
      </div>

      <div className="migracion-grupos-lista">
        {grupos.length === 0 ? (
          <div className="migracion-lista-vacia">No hay grupos para el filtro elegido.</div>
        ) : (
          grupos.map(grupo => {
            const activo = grupo.clave === grupoSeleccionadoId;
            const porcentaje = grupo.total > 0 ? Math.round((grupo.definidos / grupo.total) * 100) : 0;

            return (
              <button
                key={grupo.clave}
                type="button"
                className={`migracion-grupo-item ${activo ? 'activo' : ''} ${grupo.revisado ? 'revisado' : ''}`}
                onClick={() => onSeleccionarGrupo(grupo.clave)}
              >
                <div className="migracion-grupo-item-top">
                  <span className="migracion-grupo-nombre">
                    {grupo.nombre}
                    {grupo.hora ? ` · ${grupo.hora}` : ''}
                  </span>
                  <span className={`migracion-grupo-badge ${grupo.revisado ? 'ok' : 'pendiente'}`}>
                    {grupo.revisado ? (
                      <>
                        <CheckCircle2 size={13} /> Revisado
                      </>
                    ) : (
                      <>
                        <Clock size={13} /> {grupo.pendientes} pend.
                      </>
                    )}
                  </span>
                </div>

                <div className="migracion-grupo-sub">
                  <span>{grupo.sucursalNombre}</span>
                  <span className="migracion-grupo-alumnos-count">
                    <Users size={12} /> {grupo.definidos}/{grupo.total}
                  </span>
                </div>

                <div className="migracion-barra-fondo" aria-hidden="true">
                  <div
                    className={`migracion-barra-relleno ${grupo.revisado ? 'completa' : ''}`}
                    style={{ width: `${porcentaje}%` }}
                  />
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};

export default PanelGruposMigracion;
