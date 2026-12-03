import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Ejecuta el componente real con consultas controlables, sin conectarse a producción.
function entorno(paginaFicha, movil = true) {
  let efecto;
  const escrituras = [];
  const pendientes = [];
  let indice = 0;
  const react = {
    useState(inicial) { const i = indice++; return [inicial, valor => escrituras.push({ i, valor })]; },
    useEffect(fn) { efecto = fn; },
    createElement(type, props, ...children) { return { type, props, children }; },
  };
  const supabase = {
    auth: { async getUser() { return { data: { user: { id: 'usuario' } } }; } },
    from(tabla) {
      const q = new Proxy({}, { get(_, propiedad) {
        if (propiedad === 'then') return (resolve, reject) => {
          if (tabla === 'alumnos') pendientes.push(resolve);
          else Promise.resolve({ data: tabla === 'usuarios' ? { rol: 'SuperAdministrador', escuela_id: 'escuela' } : [], error: null }).then(resolve, reject);
        };
        return () => q;
      } });
      return q;
    },
  };
  function compilar(ruta, extra = '') {
    const codigo = ts.transpileModule(fs.readFileSync(new URL(ruta, import.meta.url), 'utf8') + extra,
      { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
    const exports = {};
    vm.runInNewContext(codigo, { exports, console, require(nombre) {
      if (nombre === 'react') return react;
      if (nombre.endsWith('/supabaseClient')) return { supabase };
      if (nombre.endsWith('/authHelper')) return { useAuthSaaSport: () => ({ escuelaId: 'escuela' }) };
      if (nombre.endsWith('/useConfiguracionCobranza')) return { useConfiguracionCobranza: () => ({ isSuccess: true, data: null }) };
      if (nombre.endsWith('/useIsMobile')) return { useIsMobile: () => movil };
      if (nombre.endsWith('/useHistorialFichaCxc')) return {
        MOVIMIENTOS_POR_PAGINA: 20,
        useHistorialFichaCxc: () => ({ historial: { data: paginaFicha }, pendientes: [], actualizar() {} }),
      };
      if (nombre === './useCobroMultiple') return { useCobroMultiple: () => ({ seleccionadas: new Set() }) };
      for (const lib of ['dateUtils', 'moneda', 'cobranzaWhatsApp']) {
        if (nombre.endsWith('/' + lib)) return compilar(`../../lib/${lib}.ts`);
      }
      return new Proxy({}, { get: () => () => null });
    } });
    return exports;
  }
  const modulo = compilar('./DetalleAlumnoCxc.tsx', '\nexport { obtenerUrlCobranzaWhatsApp };');
  return { modulo, pendientes, escrituras, render(props) {
    const elemento = modulo.default(props);
    return elemento.type(elemento.props);
  }, iniciar(props) {
    const elemento = modulo.default(props);
    elemento.type(elemento.props);
    return efecto();
  } };
}
const alumno = id => ({ alumno_id: id, escuela_id: 'escuela', nombres: id, telefono_padre: '70000000', nombre_padre: 'Por Definir' });
const cuenta = (id, monto, inicio, fin) => ({ id, alumno_id: id, escuela_id: 'escuela', saldo_pendiente: monto,
  descripcion: 'Mensualidad', ciclo_inicio: inicio, ciclo_fin: fin });
const props = id => ({ visible: true, alumno: alumno(id), onCerrar() {}, onActualizar() {} });
const turno = () => new Promise(resolve => setImmediate(resolve));

test('rechaza el cruce Hadif/Gael y conserva monto y ciclo de Hadif', () => {
  const { modulo } = entorno();
  const generar = modulo.obtenerUrlCobranzaWhatsApp;
  const hadif = cuenta('Hadif', 140, '2026-11-01', '2026-11-30');
  const gael = cuenta('Gael', 120, '2026-11-06', '2026-12-05');
  const detalles = { Hadif: [{ item_nombre: 'Mensualidad', ciclo_inicio: hadif.ciclo_inicio, ciclo_fin: hadif.ciclo_fin }] };
  assert.equal(generar(alumno('Hadif'), [gael], {}, null), null);
  assert.equal(generar(alumno('Hadif'), [hadif, gael], detalles, null), null);
  assert.equal(generar(alumno('Hadif'), [{ ...hadif, escuela_id: 'otra' }], detalles, null), null);
  const mensaje = decodeURIComponent(generar(alumno('Hadif'), [hadif], detalles, null));
  assert.match(mensaje, /Hadif/);
  assert.match(mensaje, /140,00/);
  assert.match(mensaje, /1 Nov a 30 Nov de 2026/);
  assert.doesNotMatch(mensaje, /120,00|5 Dic/);
});

test('ordena las deudas de la más antigua arriba a la más reciente abajo en el mensaje de WhatsApp', () => {
  const { modulo } = entorno();
  const generar = modulo.obtenerUrlCobranzaWhatsApp;
  // Entran con la más reciente primero (orden descendente habitual de cxcs en estado)
  const deudaNov = { ...cuenta('Hadif', 140, '2026-11-01', '2026-11-30'), id: 'cxc-nov' };
  const deudaOct = { ...cuenta('Hadif', 140, '2026-10-01', '2026-10-31'), id: 'cxc-oct' };
  const deudaSep = { ...cuenta('Hadif', 140, '2026-09-01', '2026-09-30'), id: 'cxc-sep' };

  const detalles = {
    'cxc-nov': [{ item_nombre: 'Mensualidad', ciclo_inicio: '2026-11-01', ciclo_fin: '2026-11-30' }],
    'cxc-oct': [{ item_nombre: 'Mensualidad', ciclo_inicio: '2026-10-01', ciclo_fin: '2026-10-31' }],
    'cxc-sep': [{ item_nombre: 'Mensualidad', ciclo_inicio: '2026-09-01', ciclo_fin: '2026-09-30' }],
  };

  const mensaje = decodeURIComponent(generar(alumno('Hadif'), [deudaNov, deudaOct, deudaSep], detalles, null));
  const posSep = mensaje.indexOf('1 Sep a 30 Sep de 2026');
  const posOct = mensaje.indexOf('1 Oct a 31 Oct de 2026');
  const posNov = mensaje.indexOf('1 Nov a 30 Nov de 2026');

  assert.ok(posSep !== -1, 'Debe incluir la mensualidad de Septiembre');
  assert.ok(posOct !== -1, 'Debe incluir la mensualidad de Octubre');
  assert.ok(posNov !== -1, 'Debe incluir la mensualidad de Noviembre');
  assert.ok(posSep < posOct, 'La deuda de Septiembre (más antigua) debe ir antes que Octubre');
  assert.ok(posOct < posNov, 'La deuda de Octubre debe ir antes que Noviembre (más reciente)');
});

test('cambiar alumno cambia identidad de ficha; cerrar la desmonta', () => {
  const { modulo } = entorno();
  assert.notEqual(modulo.default(props('Hadif')).props.key, modulo.default(props('Gael')).props.key);
  assert.equal(modulo.default({ ...props('Hadif'), visible: false }), null);
});

test('una respuesta atrasada tras cerrar o cambiar alumno no publica datos', async () => {
  const e = entorno();
  const limpiar = e.iniciar(props('Gael'));
  await turno();
  assert.equal(e.pendientes.length, 1);
  limpiar();
  const antes = e.escrituras.length;
  e.pendientes[0]({ data: [cuenta('Gael', 120, '2026-11-06', '2026-12-05')], error: null });
  await turno();
  assert.equal(e.escrituras.length, antes);
});

test('muestra la página solicitada con el resumen completo y permite avanzar', () => {
  const e = entorno({ total: 43, ingresos: 420, saldo: 250, meses: 3, inicio: '2026-09-12', items: [] }, false);
  const raiz = e.render(props('Gael'));
  function buscar(nodo, predicado) {
    if (!nodo || typeof nodo !== 'object') return undefined;
    if (predicado(nodo)) return nodo;
    return (Array.isArray(nodo) ? nodo : nodo.children || []).map(hijo => buscar(hijo, predicado)).find(Boolean);
  }
  const nav = buscar(raiz, n => n.type === 'nav' && n.props?.['aria-label'] === 'Páginas de movimientos');
  assert.ok(nav);
  assert.equal(buscar(nav, n => n.type === 'button' && n.children.includes('Anterior')).props.disabled, true);
  const siguiente = buscar(nav, n => n.type === 'button' && n.children.includes('Siguiente'));
  assert.equal(siguiente.props.disabled, false);
  siguiente.props.onClick();
  assert.equal(e.escrituras.at(-1).valor(1), 2);
  assert.ok(buscar(raiz, n => n.props?.className === 'resumen-valor color-ingreso' && n.children.includes('420,00')));
});

test('al avanzar se pide una página de historial y la cobranza reúne las deudas de todos sus lotes', async () => {
  const consultas = [];
  const llamadas = [];
  const fuente = fs.readFileSync(new URL('../../hooks/useHistorialFichaCxc.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(fuente, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
  } }).outputText;
  const exports = {};
  vm.runInNewContext(js, { exports, require(nombre) {
    if (nombre === '@tanstack/react-query') return {
      useQueryClient: () => ({}),
      useQuery: config => { consultas.push(config); return { data: undefined }; },
    };
    return { supabase: { rpc(nombreRpc, parametros) {
      assert.equal(nombreRpc, 'rpc_pagina_ficha_cxc');
      llamadas.push(parametros);
      const inicio = (parametros.p_pagina - 1) * parametros.p_limite;
      const cantidad = Math.min(parametros.p_limite, 125 - inicio);
      return { abortSignal: async () => ({ data: {
        total: 125, items: Array.from({ length: cantidad }, (_, n) => ({ id: inicio + n })),
      } }) };
    } } };
  } });
  exports.useHistorialFichaCxc('escuela', 'alumno', 'usuario', 2);
  const signal = new AbortController().signal;
  const pagina = await consultas[0].queryFn({ signal });
  assert.equal(pagina.items.length, 20);
  assert.equal(pagina.items[0].id, 20);
  const pendientes = await consultas[1].queryFn({ signal });
  assert.equal(new Set(pendientes.map(c => c.id)).size, 125);
  assert.deepEqual(llamadas.map(p => [p.p_pagina, p.p_limite, p.p_solo_pendientes]), [
    [2, 20, false], [1, 100, true], [2, 100, true],
  ]);
});
