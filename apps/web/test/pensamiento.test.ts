import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolviendo } from '../src/modules/obras/pensamiento.ts';

test('mientras responde dice lo que de verdad está haciendo', () => {
  const titulo = (t: string) => resolviendo(t).titulo;
  assert.equal(titulo('por qué es necesaria la fecha requerida?'), 'Revisando tu duda sobre la fecha de entrega');
  assert.equal(titulo('¿qué es esto?'), 'Revisando tu pregunta');
  assert.equal(titulo('con despacho en Maipú, al contado'), 'Anotando los datos de tu pedido');
  assert.equal(titulo('agrega 10 sacos de cemento'), 'Viendo qué cambiar en tu lista');
  assert.equal(titulo('¿qué materiales necesito para un baño?'), 'Eligiendo los materiales');
});
