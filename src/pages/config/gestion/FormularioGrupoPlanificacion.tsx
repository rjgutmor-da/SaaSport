import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { Horario } from '../../../services/maestros';
import type { NuevoGrupoPlanificacionPayload } from '../../../services/gestionesDeportivas';
import { puedeSerTitular, type Usuario } from '../../../services/usuarios';

interface FormularioGrupoPlanificacionProps {
  anio: number;
  sucursales: Array<{ id: string; nombre: string }>;
  horarios: Horario[];
  entrenadores: Usuario[];
  permiteProfesorTitular: boolean;
  enviando: boolean;
  onCrear: (payload: NuevoGrupoPlanificacionPayload) => Promise<void>;
  onCancelar: () => void;
}

const FormularioGrupoPlanificacion: React.FC<FormularioGrupoPlanificacionProps> = ({
  anio,
  sucursales,
  horarios,
  entrenadores,
  permiteProfesorTitular,
  enviando,
  onCrear,
  onCancelar,
}) => {
  const [nombre, setNombre] = useState('');
  const [sucursalId, setSucursalId] = useState('');
  const [horarioId, setHorarioId] = useState('');
  const [entrenadorId, setEntrenadorId] = useState('');
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  const horariosActivos = horarios.filter(h => h.activo);
  const profesoresDisponibles = entrenadores.filter(user =>
    puedeSerTitular(user, sucursalId || null),
  );

  const manejarCambioSucursal = (nuevaSucursalId: string) => {
    setSucursalId(nuevaSucursalId);
    if (entrenadorId) {
      const profesorActual = entrenadores.find(u => u.id === entrenadorId);
      if (!profesorActual || !puedeSerTitular(profesorActual, nuevaSucursalId || null)) {
        setEntrenadorId('');
      }
    }
  };

  const manejarSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const nombreLimpio = nombre.trim();
    if (!nombreLimpio) {
      setErrorLocal('Ingresá un nombre para el grupo.');
      return;
    }
    setErrorLocal(null);
    await onCrear({
      nombre: nombreLimpio,
      sucursal_id: sucursalId || null,
      horario_id: horarioId || null,
      entrenador_id: permiteProfesorTitular ? entrenadorId || null : null,
    });
  };

  return (
    <form className="migracion-form-nuevo-grupo" onSubmit={event => void manejarSubmit(event)}>
      <div className="migracion-form-cabecera">
        <div>
          <h3>Nuevo grupo para la gestión {anio}</h3>
          <p>
            Este grupo se creará solo para la gestión {anio} y no modificará la gestión actual hasta activarla.
          </p>
        </div>
        <button
          type="button"
          className="btn-volver migracion-btn-compacto"
          onClick={onCancelar}
          disabled={enviando}
          aria-label="Cerrar formulario de nuevo grupo"
        >
          <X size={15} /> Cerrar
        </button>
      </div>

      {errorLocal && <div className="migracion-form-error">{errorLocal}</div>}

      <div className="migracion-form-grid">
        <label className="migracion-form-campo">
          <span>Nombre del grupo *</span>
          <input
            type="text"
            value={nombre}
            onChange={event => {
              setNombre(event.target.value);
              if (errorLocal) setErrorLocal(null);
            }}
            placeholder="Ej. VM-Sub-16"
            disabled={enviando}
            maxLength={80}
          />
        </label>

        <label className="migracion-form-campo">
          <span>Sucursal</span>
          <select
            value={sucursalId}
            onChange={event => manejarCambioSucursal(event.target.value)}
            disabled={enviando}
          >
            <option value="">Sin sucursal / Todas</option>
            {sucursales.map(sucursal => (
              <option key={sucursal.id} value={sucursal.id}>
                {sucursal.nombre}
              </option>
            ))}
          </select>
        </label>

        <label className="migracion-form-campo">
          <span>Horario</span>
          <select
            value={horarioId}
            onChange={event => setHorarioId(event.target.value)}
            disabled={enviando}
          >
            <option value="">Sin horario</option>
            {horariosActivos.map(horario => (
              <option key={horario.id} value={horario.id}>
                {horario.hora}
              </option>
            ))}
          </select>
        </label>

        {permiteProfesorTitular && (
          <label className="migracion-form-campo">
            <span>Profesor principal</span>
            <select
              value={entrenadorId}
              onChange={event => setEntrenadorId(event.target.value)}
              disabled={enviando}
            >
              <option value="">Sin asignar</option>
              {profesoresDisponibles.map(user => (
                <option key={user.id} value={user.id}>
                  {user.nombres} {user.apellidos}
                  {user.rol === 'Administrador' ? ' (Administrador)' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="migracion-form-acciones">
        <button
          type="button"
          className="btn-volver migracion-btn-compacto"
          onClick={onCancelar}
          disabled={enviando}
        >
          Cancelar
        </button>
        <button
          type="submit"
          className="btn-nueva-cuenta migracion-btn-revisar"
          disabled={enviando}
        >
          <Plus size={15} /> {enviando ? 'Agregando...' : `Agregar al borrador ${anio}`}
        </button>
      </div>
    </form>
  );
};

export default FormularioGrupoPlanificacion;
