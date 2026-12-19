import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ElevenLabs } from '../src/modules/voz/infrastructure/elevenlabs.ts';

test('la voz transcribe en español y lee la respuesta con la voz configurada', async () => {
  const pedidos: Array<{ url: string; init: RequestInit }> = [];
  const buscar = (async (url: string, init: RequestInit) => {
    pedidos.push({ url, init });
    return url.includes('speech-to-text')
      ? Response.json({ text: ' 20 sacos de cemento, despacho en Maipú ' })
      : new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'audio/mpeg' } });
  }) as typeof fetch;
  const voz = new ElevenLabs({ clave: 'clave-prueba', voz: 'voz-1', buscar });
  assert.equal(await voz.transcribir(new Uint8Array(10), 'audio/webm'), '20 sacos de cemento, despacho en Maipú');
  const form = pedidos[0]!.init.body as FormData;
  assert.equal(form.get('model_id'), 'scribe_v1');
  assert.equal(form.get('language_code'), 'spa');
  assert.equal((pedidos[0]!.init.headers as Record<string, string>)['xi-api-key'], 'clave-prueba');

  assert.deepEqual([...(await voz.hablar('Listo, quedan en tu lista.'))], [1, 2, 3]);
  assert.match(pedidos[1]!.url, /\/v1\/text-to-speech\/voz-1\?/);
  assert.equal(JSON.parse(pedidos[1]!.init.body as string).text, 'Listo, quedan en tu lista.');
});

test('sin clave la voz no está disponible y un error no muestra el detalle del servicio', async () => {
  assert.equal(new ElevenLabs({ clave: undefined }).disponible, false);
  await assert.rejects(new ElevenLabs({ clave: undefined }).hablar('hola'), /no está configurada/);
  const falla = (async () => new Response('{"detail":"cuenta xyz sin créditos"}', { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(new ElevenLabs({ clave: 'x', buscar: falla }).hablar('hola'), (e: Error) => !/xyz/.test(e.message));
});
