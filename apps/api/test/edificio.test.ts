import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consumoDe } from '@aswo/core';
import type { ModeloIA } from '../src/modules/agente/application/modelo-ia.ts';
import { soloDibujo } from '../src/modules/especificacion/infrastructure/dibujo.ts';
import { fichaVacia } from '../src/modules/especificacion/domain/ficha.ts';
import { aplicarItemizado, leerItemizado } from '../src/modules/especificacion/domain/itemizado.ts';
import { leerPlanos, vistaPlanos } from '../src/modules/especificacion/domain/planos.ts';
import { armar } from './apoyo.ts';

const sinIa = { completar: () => { throw new Error('Sin IA.'); } } as unknown as ModeloIA;

/** Itemizado por trabajos, no por recintos. Datos inventados. */
const HOJA = {
  nombre: 'Presupuesto',
  filas: [
    ['ITEM', 'PARTIDA', 'UN.', 'CANT.', 'V. UNITARIO', 'VALOR TOTAL'],
    ['1', 'OBRA GRUESA', null, null, null, null],
    ['1.1', 'Malla Acma', 'm2', null, null, null],
    ['1.2', 'Hormigón Radier', 'm3', null, null, null],
    ['1.3', 'Entramado de cielo', 'm2', null, null, null],
    ['1.4', 'Aislación térmica', 'm2', null, null, null],
    ['2', 'TERMINACIONES', null, null, null, null],
    ['2.1', 'Yeso-carton ST 10 mm', 'm2', null, null, null],
    ['2.2', 'Yeso-carton RH 12 mm', 'm2', null, null, null],
    ['2.3', 'Cerámica piso', 'm2', null, null, null],
    ['2.4', 'Cerámica muros', 'm2', null, null, null],
    ['2.5', 'Guardapolvos', 'ml', null, null, null],
    ['2.6', 'Puertas', 'un', 4, null, null],
    ['3', 'INSTALACIONES', null, null, null, null],
    ['3.1', 'Reposición de pavimentos', 'm2', null, null, null],
    ['3.2', 'Cañerías', 'ml', null, null, null],
  ],
};
const TEXTOS = new Map([
  ['1.1', 'Malla para cubrir la totalidad del área de radier.'],
  ['1.2', 'Radier de hormigón de 10 cm de espesor.'],
  ['1.3', 'Estructura de cielo en todos los espacios a excepción del salón principal, con perfil portante.'],
  ['1.4', 'Aislación en el entramado de todos los cielos.'],
  ['2.1', 'En todos los cielos de salas (excepto sala principal) y oficinas.'],
  ['2.2', 'En cielos de baños, resistente a la humedad.'],
]);

const par = (...v: Array<string | number>) => v.map(String);
const rotulo = (t: string, x: number, y: number) => par(0, 'MTEXT', 8, 'TEXTOS', 1, t, 10, x, 20, y);
const caja = (x: number, y: number, w: number, h: number) =>
  par(0, 'LWPOLYLINE', 8, 'MUROS', 70, 1, 10, x, 20, y, 10, x + w, 20, y, 10, x + w, 20, y + h, 10, x, 20, y + h);
const PLANO = [
  ...par(0, 'SECTION', 2, 'ENTITIES'),
  ...caja(0, 0, 10, 10), ...rotulo('SALA 1 100 M2', 5, 5),
  ...caja(10, 0, 5, 4), ...rotulo('SALA 2 20 M2', 12, 2),
  ...caja(10, 4, 3, 4), ...rotulo('BAÑO 12 M2', 11, 6),
  ...caja(10, 8, 3, 4), ...rotulo('BAÑO 12 M2', 11, 10),
  ...rotulo('INSTALACIONES 4 M2', 14, 6),
  ...rotulo('SUPERFICIE TOTAL EDIFICADA 160 M2', 14, 9),
  // Las mismas salas en otra lámina y el terreno: no se suman.
  ...rotulo('SALA PRINCIPAL 99 M2', 500, 5), ...rotulo('LOTE 2.300,5 m2', 900, 900),
  ...par(0, 'ENDSEC', 0, 'EOF'),
].join('\n');

test('un itemizado por trabajos se mide con los recintos que explican la superficie edificada', () => {
  const { ficha, itemizado } = aplicarItemizado(fichaVacia(), leerItemizado([HOJA]), 'x.xlsx', '', { 1: 'OBRA GRUESA', 2: 'TERMINACIONES', 3: 'INSTALACIONES' });
  const p = leerPlanos([{ nombre: 'planta.dwg', texto: PLANO }], '');
  assert.equal(p.edificada, 160);
  assert.deepEqual(p.recintos!.map((r) => [r.area, r.perimetro]), [[100, 40], [20, 18], [12, 14], [12, 14], [4, undefined]], 'dos baños iguales son dos');

  const ver = (alto?: number) =>
    vistaPlanos({ ...p, cambios: alto ? { h_cielo: alto } : {} }, [], ficha, null, itemizado, () => TEXTOS)!;
  const cantidades = (v: ReturnType<typeof ver>) => Object.fromEntries(v.cruces.map((c) => [c.partida, c.cantidad]));
  const sinAlto = ver();
  assert.deepEqual(cantidades(sinAlto), {
    1.1: 148, 1.2: 14.8, 1.3: 48, 1.4: 48, 2.1: 24, 2.2: 24, 2.3: 148, 2.5: 66,
  });
  assert.ok(sinAlto.avisos.some((a) => /altura.*2\.4/.test(a)));
  assert.equal(sinAlto.parametros[0]!.origen, 'falta');
  assert.equal(cantidades(ver(2.5))['2.4'], 70);
  assert.match(sinAlto.cruces.find((c) => c.partida === '2.5')!.plano, /1 recinto sin contorno, supuesto cuadrado/);
});

test('la altura escrita por la persona completa la cerámica de muros', async () => {
  const obras = await armar(sinIa, async () => []);
  const { id } = await obras.crearSinDocumento();
  await obras.subirItemizado(id, 'itemizado.xlsx', [HOJA]);
  await obras.subirPlanos(id, [{ nombre: 'planta.dwg', texto: PLANO }]);
  const v = await obras.cambiarParametroPlano(id, { clave: 'h_cielo', valor: 2.5 });
  assert.equal(v.planos!.cruces.find((c) => c.partida === '2.4')!.cantidad, 70);
  const usada = await obras.usarCantidadesDePlano(id);
  const c = usada.ficha.partidas.find((p) => p.codigo === '2.4')!.datos.cantidad;
  assert.ok('valor' in c && c.valor === 70);
});

test('del DXF solo se leen las entidades que sirven', () => {
  const bloque = par(0, 'SECTION', 2, 'BLOCKS', 0, 'TEXT', 1, 'ENTITIES', 0, 'ENDSEC');
  const hatch = par(0, 'HATCH', 8, 'A', 70, 0, 10, 0);
  const dxf = [...bloque, ...par(0, 'SECTION', 2, 'ENTITIES'), ...hatch, ...par(0, 'TEXT', 8, 'A', 70, 0, 1, 'BAÑO'), ...hatch, ...par(0, 'ENDSEC', 0, 'SECTION', 2, 'OBJECTS')];
  const limpio = new TextDecoder().decode(soloDibujo(new TextEncoder().encode(dxf.join('\r\n'))));
  assert.deepEqual(limpio.trim().split(/\r?\n/), par(0, 'SECTION', 2, 'ENTITIES', 0, 'TEXT', 8, 'A', 70, 0, 1, 'BAÑO', 0, 'ENDSEC'));
});

test('ladrillos, planchas y aislante tienen rendimiento', () => {
  const c = (m: string) => consumoDe(m, 'm2', true)?.rendimiento;
  assert.equal(c('Ladrillo fiscal 30 x 15 x 5 cm'), 48.84);
  assert.equal(c('Ladrillo fiscal'), undefined);
  assert.deepEqual([c('Yeso cartón RH 15 mm'), c('Lana mineral 50 mm'), c('Fibrocemento 6 mm')], [1, 1, 1]);
});
