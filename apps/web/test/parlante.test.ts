import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Parlante } from '../src/modules/obras/parlante.ts';

function armar() {
  const a = {
    src: '',
    ended: false,
    sonando: false,
    partidas: 0,
    play: async () => {
      a.sonando = true;
      a.partidas++;
    },
    pause: () => void (a.sonando = false),
    removeAttribute: () => void (a.src = ''),
  };
  return { a, p: new Parlante(a) };
}
const voz = () => new Blob(['x']);
const si = () => true;

test('al reactivar la voz sigue donde quedó, y si ya terminó no repite', async () => {
  const { a, p } = armar();
  await p.poner(voz(), p.cortar(), si);
  const { src } = a;
  p.pausar();
  assert.equal(a.sonando, false);
  p.reanudar();
  assert.deepEqual([a.sonando, a.src], [true, src]);
  a.ended = true;
  a.sonando = false;
  const { partidas } = a;
  p.pausar();
  p.reanudar();
  assert.equal(a.partidas, partidas);
});

test('una respuesta nueva, o ponerse a hablar, corta la anterior y la que venía en camino', async () => {
  const { a, p } = armar();
  const vieja = p.cortar();
  await p.poner(voz(), p.cortar(), si);
  const { src } = a;
  await p.poner(voz(), vieja, si);
  assert.equal(a.src, src);
  p.cortar();
  assert.deepEqual([a.sonando, a.src], [false, '']);
});

test('la respuesta que llega con la voz recién apagada espera a que la activen', async () => {
  const { a, p } = armar();
  await p.poner(voz(), p.cortar(), () => false);
  assert.equal(a.sonando, false);
  p.reanudar();
  assert.equal(a.sonando, true);
});
