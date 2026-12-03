import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabaseClient';
import type { CuentaCobrar, CxcDetalle } from '../types/cxc';

export const MOVIMIENTOS_POR_PAGINA = 20;

type MovimientoFicha = CuentaCobrar & {
  es_anticipo: boolean;
  ultimo_pago: string | null;
  items_nota: CxcDetalle[];
};

interface PaginaFicha {
  total: number;
  saldo: number;
  ingresos: number;
  meses: number;
  inicio: string | null;
  items: MovimientoFicha[];
}

async function leerPagina(alumnoId: string, pagina: number, limite: number, soloPendientes: boolean, signal: AbortSignal) {
  const { data, error } = await supabase.rpc('rpc_pagina_ficha_cxc', {
    p_alumno_id: alumnoId, p_pagina: pagina, p_limite: limite, p_solo_pendientes: soloPendientes,
  }).abortSignal(signal);
  if (error) throw error;
  return data as PaginaFicha;
}

export function useHistorialFichaCxc(escuelaId: string, alumnoId: string, usuarioId: string | undefined, pagina: number) {
  const client = useQueryClient();
  const clave = ['ficha-financiera', usuarioId, escuelaId, alumnoId];
  const historial = useQuery({
    queryKey: [...clave, 'historial', pagina],
    queryFn: ({ signal }) => leerPagina(alumnoId, pagina, MOVIMIENTOS_POR_PAGINA, false, signal),
    enabled: Boolean(usuarioId),
    staleTime: 0,
  });
  const necesitaPendientes = pagina > 1 || (historial.data?.total ?? 0) > MOVIMIENTOS_POR_PAGINA;
  const cobranza = useQuery({
    queryKey: [...clave, 'pendientes'],
    enabled: Boolean(usuarioId) && necesitaPendientes,
    queryFn: async ({ signal }) => {
      const cuentas: MovimientoFicha[] = [];
      const limite = 100;
      for (let lote = 1; ; lote++) {
        const resultado = await leerPagina(alumnoId, lote, limite, true, signal);
        cuentas.push(...resultado.items);
        if (lote * limite >= resultado.total) return cuentas;
      }
    },
    staleTime: 0,
  });
  return {
    historial,
    pendientes: necesitaPendientes ? cobranza.data : historial.data?.items.filter(c => c.saldo_pendiente > 0),
    errorPendientes: necesitaPendientes && cobranza.isError,
    actualizar: () => client.invalidateQueries({ queryKey: clave }),
  };
}
