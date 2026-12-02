import { useState } from 'react';
import { Search } from 'lucide-react';
import { useAlumnosSaaSport } from '../../hooks/useAlumnosSaaSport';
import { useDebounce } from '../../hooks/useDebounce';
import type { AlumnoListadoSaaSport } from '../../types/alumnos';

interface Props {
  escuelaId: string;
  usuarioId: string;
  sucursalId: string | null;
  disabled: boolean;
  onSeleccionar: (alumno: AlumnoListadoSaaSport) => void;
}

export default function BuscadorHermano({ escuelaId, usuarioId, sucursalId, disabled, onSeleccionar }: Props) {
  const [texto, setTexto] = useState('');
  const termino = texto.trim();
  const busqueda = useDebounce(termino, 300);
  const listaVigente = termino.length >= 2 && busqueda === termino;
  const consulta = useAlumnosSaaSport(
    { escuelaId, userId: usuarioId, sucursalId },
    { estado: 'activos', busqueda, sucursalId: sucursalId || '', grupoId: '', sub: '', pagina: 1, limite: 8 },
    listaVigente,
  );
  const resultados = listaVigente && !consulta.isPlaceholderData ? consulta.data : undefined;

  return (
    <div className="alumno-hermano-buscador form-campo">
      <label htmlFor="buscar-hermano">Buscar al hermano ya inscrito</label>
      <div className="alumnos-busqueda-input-wrap">
        <Search size={16} className="alumnos-busqueda-icono" aria-hidden="true" />
        <input id="buscar-hermano" className="alumnos-busqueda-input" type="search" autoFocus
          placeholder="Nombre o apellido" value={texto} disabled={disabled}
          onChange={e => setTexto(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}
        />
      </div>
      <p className="alumno-hermano-ayuda" role="status">
        {termino.length < 2 ? 'Escribe al menos dos letras para buscar.'
          : listaVigente && consulta.isError ? 'No se pudo completar la búsqueda.'
          : !resultados ? 'Buscando alumnos…'
          : !resultados.items.length ? 'Sin coincidencias entre los alumnos activos.'
          : 'Selecciona al alumno para copiar sus apellidos y datos familiares.'}
      </p>
      {listaVigente && consulta.isError && (
        <button type="button" className="alumnos-btn-fila" disabled={disabled} onClick={() => void consulta.refetch()}>Reintentar</button>
      )}
      {resultados && resultados.items.length > 0 && (
        <ul className="alumno-hermano-resultados">
          {resultados.items.map(alumno => (
            <li key={alumno.id}>
              <button type="button" disabled={disabled} onClick={() => onSeleccionar(alumno)}>
                <strong>{alumno.nombres} {alumno.apellidos}</strong>
                <small>{[alumno.grupo_nombre, alumno.sucursal_nombre].filter(Boolean).join(' · ')}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {resultados && resultados.total_resultados > resultados.items.length && (
        <p className="alumno-hermano-ayuda">Hay más coincidencias. Escribe un nombre o apellido más específico.</p>
      )}
    </div>
  );
}
