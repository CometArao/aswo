import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ModeloIA } from '../src/modules/agente/application/modelo-ia.ts';
import { armar } from './apoyo.ts';

/** La IA no participa: si alguien la llama, la prueba falla. */
const sinIa: ModeloIA = {
  responder: () => {
    throw new Error('Los planos se miden sin IA.');
  },
} as unknown as ModeloIA;

const PLANOS_B = join(import.meta.dirname, '../../../packages/core/test/planos/B');
const archivosB = () =>
  readdirSync(PLANOS_B).map((nombre) => ({ nombre, texto: readFileSync(join(PLANOS_B, nombre), 'utf8') }));

test('los planos se miden, se corrigen y pasan a la lista con el 5 %', async () => {
  const obras = await armar(sinIa, async () => []);
  const { id } = await obras.crearSinDocumento();

  const vista = await obras.subirPlanos(id, archivosB());
  const planos = vista.planos!;
  assert.equal(planos.margen, 0.05);
  const tab = planos.parametros.find((p) => p.clave === 'tab')!;
  assert.deepEqual([tab.valor, tab.origen], [122, 'plano']);
  assert.match(tab.fuente!, /ARQ-01/);
  assert.equal(planos.parametros.find((p) => p.clave === 'f_vanos')!.origen, 'supuesto');
  assert.equal(planos.partidas.find((p) => p.codigo === 'P-05')!.cantidad, 860.1);
  assert.equal(planos.enLista, 0);

  // La persona corrige un dato: cambia la partida, y al volver a null regresa lo medido.
  const corregida = (await obras.cambiarParametroPlano(id, { clave: 'tab', valor: 100 })).planos!;
  assert.equal(corregida.parametros.find((p) => p.clave === 'tab')!.origen, 'persona');
  assert.equal(corregida.parametros.find((p) => p.clave === 'tab')!.medido, 122);
  assert.equal(corregida.partidas.find((p) => p.codigo === 'P-05')!.cantidad, 705);
  await obras.cambiarParametroPlano(id, { clave: 'tab', valor: null });
  await assert.rejects(obras.cambiarParametroPlano(id, { clave: 'nada', valor: 1 }), /no se usa para cubicar/);

  const conLista = await obras.pasarPlanosALista(id);
  const placas = conLista.lista.find((l) => l.nombre.startsWith('Placa yeso-cartón'))!;
  // 860,1 m² × 2 caras = 1.720,2 m² + 5 % = 1.806,21 m² → 628 placas de 2,88 m².
  assert.deepEqual([placas.cantidad, placas.unidad], [628, 'placa']);
  assert.match(placas.nota, /\+ 5 %/);
  assert.equal(conLista.planos!.enLista, conLista.planos!.materiales.length);

  // Pasarlos de nuevo no los duplica.
  const otraVez = await obras.pasarPlanosALista(id);
  assert.equal(otraVez.lista.length, conLista.lista.length);
});

test('un archivo sin planta, estructura ni corte se rechaza', async () => {
  const obras = await armar(sinIa, async () => []);
  const { id } = await obras.crearSinDocumento();
  await assert.rejects(
    obras.subirPlanos(id, [{ nombre: 'vacio.dxf', texto: '0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n' }]),
    /No encontré planta/,
  );
  await assert.rejects(obras.pasarPlanosALista(id), /Primero sube los planos/);
});

test('un DWG dañado se rechaza con un mensaje claro', async () => {
  const { dwgADxf, esDwg } = await import('../src/modules/especificacion/infrastructure/dwg.ts');
  const falso = new Uint8Array(Buffer.from('AC1032' + '\0'.repeat(2000), 'latin1'));
  assert.equal(esDwg(falso), true);
  assert.equal(esDwg(new Uint8Array(Buffer.from('0\nSECTION'))), false);
  await assert.rejects(dwgADxf('roto.dwg', falso), /No pude leer roto\.dwg/);
});
