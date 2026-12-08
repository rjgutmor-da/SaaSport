import React, { useEffect, useState } from 'react';
import { Info, X } from 'lucide-react';
import type { GrupoGestion } from '../../../services/gestionesDeportivas';

interface ModalRenombrarGrupoProps {
  grupo: GrupoGestion;
  nombreOriginalGuardado: string;
  anio: number;
  otrosNombresEnGestion: string[];
  onConfirmar: (nuevoNombre: string) => void;
  onCerrar: () => void;
}

const ModalRenombrarGrupo: React.FC<ModalRenombrarGrupoProps> = ({
  grupo,
  nombreOriginalGuardado,
  anio,
  otrosNombresEnGestion,
  onConfirmar,
  onCerrar,
}) => {
  const [nuevoNombre, setNuevoNombre] = useState(grupo.nombre_snapshot);

  const nombreLimpio = nuevoNombre.trim();
  const nombreNormalizado = nombreLimpio.toLowerCase();

  let errorValidacion: string | null = null;
  if (!nombreLimpio) {
    errorValidacion = 'El nombre del grupo es obligatorio.';
  } else if (otrosNombresEnGestion.includes(nombreNormalizado)) {
    errorValidacion = `Ya existe otro grupo llamado "${nombreLimpio}" en esta gestión.`;
  }

  const sinCambios = nombreLimpio === grupo.nombre_snapshot.trim();
  const puedeAplicar = !errorValidacion && !sinCambios;

  useEffect(() => {
    const manejarEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCerrar();
    };
    window.addEventListener('keydown', manejarEscape);
    return () => window.removeEventListener('keydown', manejarEscape);
  }, [onCerrar]);

  const manejarSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!puedeAplicar) return;
    onConfirmar(nombreLimpio);
  };

  return (
    <div
      className="migracion-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-renombrar"
      onClick={event => {
        if (event.target === event.currentTarget) onCerrar();
      }}
    >
      <form className="migracion-modal-card" onSubmit={manejarSubmit}>
        <div className="migracion-modal-header">
          <div>
            <h3 id="titulo-modal-renombrar">Corregir nombre del grupo nuevo</h3>
            <p className="migracion-modal-subtitulo">
              Nombre guardado: <strong>{nombreOriginalGuardado}</strong>
            </p>
          </div>
          <button
            type="button"
            className="btn-volver migracion-btn-compacto"
            onClick={onCerrar}
            aria-label="Cerrar ventana"
          >
            <X size={16} />
          </button>
        </div>

        <div className="migracion-modal-nota">
          <Info size={17} />
          <span>
            Este grupo fue creado únicamente en el borrador {anio} y aún no existe en la gestión vigente, por lo que podés corregir su nombre antes de activarla.
          </span>
        </div>

        <label className="migracion-form-campo">
          <span>Nombre del grupo *</span>
          <input
            type="text"
            value={nuevoNombre}
            onChange={event => setNuevoNombre(event.target.value)}
            maxLength={80}
            autoFocus
            placeholder="Ej. VM-Sub-16"
          />
        </label>

        {errorValidacion && <div className="migracion-form-error">{errorValidacion}</div>}

        <div className="migracion-modal-acciones">
          <button type="button" className="btn-volver migracion-btn-compacto" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" className="btn-nueva-cuenta" disabled={!puedeAplicar}>
            Aplicar en borrador
          </button>
        </div>
      </form>
    </div>
  );
};

export default ModalRenombrarGrupo;
