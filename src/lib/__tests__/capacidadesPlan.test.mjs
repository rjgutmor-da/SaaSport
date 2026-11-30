import test from 'node:test';
import assert from 'node:assert/strict';
import { obtenerCapacidadesPlan } from '../capacidadesPlan.ts';

const crearEstadoPlan = (planOverrides, addonsOverrides = {}) => ({
  plan: {
    id: 'test',
    producto: 'combo',
    tramo: 'basico',
    nombre_producto: 'Test',
    nombre_tramo: 'Básico',
    precio_mensual_usd: 25,
    incluye_saasport_lite: false,
    incluye_saasport_full: true,
    incluye_asisport: true,
    ...planOverrides,
  },
  addons: {
    fotos_asistencia: false,
    perfil_medico: false,
    ficha_deportiva: false,
    cobranza_automatica: false,
    suscripcion_anual: false,
    usuarios_adicionales: 0,
    alumnos_adicionales: 0,
    sucursales_adicionales: 0,
    ...addonsOverrides,
  },
  cupos: {
    alumnos: { usados: 10, base: 100, adicionales: 0, limite: 100 },
    usuarios: { usados: 2, base: 5, adicionales: 0, limite: 5 },
    sucursales: { usados: 1, base: 3, adicionales: 0, limite: 3 },
  },
  resumen_escuela: {
    entrenadores_activos: 0,
    alumnos_por_sucursal: [],
  },
});

test('Plan Solo AsiSport bloquea acceso a SaaSport', () => {
  const caps = obtenerCapacidadesPlan(
    crearEstadoPlan({
      producto: 'asisport',
      incluye_saasport_lite: false,
      incluye_saasport_full: false,
      incluye_asisport: true,
    }),
  );

  assert.equal(caps.esSoloAsisport, true);
  assert.equal(caps.esSaaSportLite, false);
  assert.equal(caps.tieneSaaSportFull, false);
  assert.equal(caps.incluyeAsisport, true);
  assert.equal(caps.permiteCxP, false);
  assert.equal(caps.permiteEstadisticas, false);
  assert.equal(caps.permiteCajasCompletas, false);
});

test('Plan SaaSport Lite recorta CxP, Estadísticas, Inventario, Cajas completas, Grupos y funciones AsiSport', () => {
  const caps = obtenerCapacidadesPlan(
    crearEstadoPlan(
      {
        producto: 'saasport_lite',
        incluye_saasport_lite: true,
        incluye_saasport_full: false,
        incluye_asisport: false,
      },
      { fotos_asistencia: true },
    ),
  );

  assert.equal(caps.esSoloAsisport, false);
  assert.equal(caps.esSaaSportLite, true);
  assert.equal(caps.tieneSaaSportFull, false);
  assert.equal(caps.incluyeAsisport, false);
  assert.equal(caps.permiteCxP, false);
  assert.equal(caps.permiteEstadisticas, false);
  assert.equal(caps.permiteInventario, false);
  assert.equal(caps.permiteCajasCompletas, false);
  assert.equal(caps.permiteCatalogoCompleto, false);
  assert.equal(caps.permiteGruposYHorarios, false);
  assert.equal(caps.permiteProfesorTitular, false);
  assert.equal(caps.permiteFotosAsistencia, false);
  assert.equal(caps.permiteCobroPorAsistencias, false);
  assert.equal(caps.permiteRolesCancha, false);
});

test('Plan SaaSport normal habilita finanzas completas y Grupos sin profesor titular ni AsiSport', () => {
  const caps = obtenerCapacidadesPlan(
    crearEstadoPlan({
      producto: 'saasport',
      incluye_saasport_lite: false,
      incluye_saasport_full: true,
      incluye_asisport: false,
    }),
  );

  assert.equal(caps.esSoloAsisport, false);
  assert.equal(caps.esSaaSportLite, false);
  assert.equal(caps.tieneSaaSportFull, true);
  assert.equal(caps.incluyeAsisport, false);
  assert.equal(caps.permiteCxP, true);
  assert.equal(caps.permiteEstadisticas, true);
  assert.equal(caps.permiteInventario, true);
  assert.equal(caps.permiteCajasCompletas, true);
  assert.equal(caps.permiteCatalogoCompleto, true);
  assert.equal(caps.permiteGruposYHorarios, true);
  assert.equal(caps.permiteProfesorTitular, false);
  assert.equal(caps.permiteFotosAsistencia, false);
  assert.equal(caps.permiteCobroPorAsistencias, false);
  assert.equal(caps.permiteRolesCancha, false);
});

test('Plan Combo habilita finanzas completas, AsiSport y respeta el addon de fotos_asistencia', () => {
  const sinFotos = obtenerCapacidadesPlan(
    crearEstadoPlan(
      {
        producto: 'combo',
        incluye_saasport_lite: false,
        incluye_saasport_full: true,
        incluye_asisport: true,
      },
      { fotos_asistencia: false },
    ),
  );
  assert.equal(sinFotos.esSoloAsisport, false);
  assert.equal(sinFotos.permiteCxP, true);
  assert.equal(sinFotos.permiteGruposYHorarios, true);
  assert.equal(sinFotos.permiteProfesorTitular, true);
  assert.equal(sinFotos.permiteCobroPorAsistencias, true);
  assert.equal(sinFotos.permiteRolesCancha, true);
  assert.equal(sinFotos.permiteFotosAsistencia, false);

  const conFotos = obtenerCapacidadesPlan(
    crearEstadoPlan(
      {
        producto: 'combo',
        incluye_saasport_lite: false,
        incluye_saasport_full: true,
        incluye_asisport: true,
      },
      { fotos_asistencia: true },
    ),
  );
  assert.equal(conFotos.permiteFotosAsistencia, true);
});
