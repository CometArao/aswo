import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cubicar, leerEspecificacion, type ModeloIA } from '../src/index.ts';
import { fichas } from '../demo/datos.ts';

const paginas = [
  'Superficie de muros a aislar: 1.250,5 m2',
  'Pegado con adhesivo cementicio.\nPlancha de poliestireno expandido de 50 mm de espesor.\nMalla de fibra de vidrio. Segunda mano de adhesivo. Terminación de grano.',
];
const capas = [
  { capa: 'adhesivo_fijacion', espesorMm: null, pagina: 2, cita: 'Pegado con adhesivo cementicio' },
  { capa: 'aislante', espesorMm: 50, pagina: 2, cita: 'poliestireno expandido de 50 mm' },
  { capa: 'malla', espesorMm: null, pagina: 2, cita: 'Malla de fibra de vidrio' },
  { capa: 'adhesivo_base', espesorMm: null, pagina: 2, cita: 'Segunda mano de adhesivo' },
  { capa: 'terminacion', espesorMm: null, pagina: 2, cita: 'Terminación de grano' },
];
const superficie = { m2: 1250.5, pagina: 1, cita: 'muros a aislar: 1.250,5 m2' };
const responde = (datos: unknown): ModeloIA => async () => JSON.stringify(datos);

test('lee la especificación y deja la cita de cada dato', async () => {
  const { especificacion, descartes } = await leerEspecificacion(paginas, responde({ superficie, capas }));
  assert.equal(especificacion.superficieM2, 1250.5);
  assert.deepEqual(descartes, []);
  assert.match(especificacion.capas[1]!.fuente.detalle, /Página 2/);
  assert.equal(cubicar(especificacion, fichas).completa, true);
});

test('descarta lo que la IA inventa y termina en una pregunta', async () => {
  const { especificacion, descartes } = await leerEspecificacion(paginas, responde({
    superficie: { ...superficie, m2: 900 },
    capas: [...capas.slice(0, 2), { ...capas[2], cita: 'malla metálica galvanizada' }, ...capas.slice(3)],
  }));
  assert.equal(especificacion.superficieM2, null);
  assert.ok(!especificacion.capas.some((c) => c.capa === 'malla'));
  assert.equal(descartes.length, 2);
  assert.equal(cubicar(especificacion, fichas).completa, false);
});

test('descarta un espesor que no está en la cita o en la página citada', async () => {
  const leer = (cambio: object) =>
    leerEspecificacion(paginas, responde({ superficie, capas: [{ ...capas[1], ...cambio }] }));
  assert.equal((await leer({ espesorMm: 80 })).especificacion.capas.length, 0);
  assert.equal((await leer({ pagina: 1 })).especificacion.capas.length, 0);
});

test('avisa si el PDF no tiene texto o la IA responde mal', async () => {
  await assert.rejects(leerEspecificacion(['  '], responde({})), /escaneado/);
  await assert.rejects(leerEspecificacion(paginas, async () => 'hola'), /JSON válido/);
  await assert.rejects(leerEspecificacion(paginas, responde({ capas: 'x' })), /formato/);
});
