import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leerCarga, lineasDictadas, separarFilas } from '@aswo/contracts';

test('una lista dictada queda con un material por línea y se reconoce', () => {
  const texto = lineasDictadas('Eh, necesito 20 sacos de cemento, 15 planchas OSB de 11,1 mm y 3 cajas de tornillos.');
  assert.equal(texto, '20 sacos de cemento\n15 planchas OSB de 11,1 mm\n3 cajas de tornillos');
  assert.deepEqual(leerCarga(separarFilas(texto)).materiales.map((m) => m.cantidad), [20, 15, 3]);
  // Sin cantidades no se corta.
  assert.equal(lineasDictadas('Cemento y arena para un radier'), 'Cemento y arena para un radier');
});
