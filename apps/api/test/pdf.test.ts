import assert from 'node:assert/strict';
import { test } from 'node:test';
import { armar } from './apoyo.ts';
import { crearPdf } from './crear-pdf.ts';
import { textoDePdf } from '../src/modules/documentos/infrastructure/pdf.ts';

test('extrae el texto por página, con tildes', async () => {
  const paginas = await textoDePdf(crearPdf([['Superficie a aislar: 120 m2'], ['Aislación térmica de 50 mm']]));
  assert.equal(paginas.length, 2);
  assert.match(paginas[0]!, /120 m2/);
  assert.match(paginas[1]!, /Aislación térmica de 50 mm/);
});

test('un PDF sin texto termina en un aviso claro', async () => {
  const sinUso = { completar: async () => assert.fail('no debe llamar a la IA') };
  const obras = await armar(sinUso, textoDePdf);
  await assert.rejects(obras.crear(crearPdf([['']])), /escaneado/);
  await assert.rejects(obras.crear(new Uint8Array([1, 2, 3])), /No se pudo abrir/);
});
