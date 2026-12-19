/** Prueba el servidor compilado completo, por HTTP y con una IA simulada. */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { NestFactory } from '@nestjs/core';

const ia = createServer((_, r) => r.writeHead(429).end()).listen(0, '127.0.0.1');
await new Promise((ok) => ia.once('listening', ok));
const carpeta = await mkdtemp(join(tmpdir(), 'aswo-http-'));
Object.assign(process.env, {
  DATABASE_URL: '',
  DATOS_DIR: carpeta,
  OPENCODE_API_KEY: 'prueba',
  OPENCODE_BASE_URL: `http://127.0.0.1:${(ia.address() as AddressInfo).port}`,
});
const { AppModule } = await import('../dist/app.module.js');
const app = await NestFactory.create(AppModule, { logger: false });
app.setGlobalPrefix('api');
await app.listen(0, '127.0.0.1');
const base = `http://127.0.0.1:${app.getHttpServer().address().port}/api`;
after(async () => {
  await app.close();
  ia.close();
  await rm(carpeta, { recursive: true, force: true });
});

const pedir = (metodo: string, ruta: string, cuerpo?: unknown, cookie = '') =>
  fetch(base + ruta, {
    method: metodo,
    headers: { cookie, ...(cuerpo instanceof FormData ? {} : { 'content-type': 'application/json' }) },
    body: cuerpo instanceof FormData ? cuerpo : cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });

async function cuenta(correo: string) {
  const r = await pedir('POST', '/cuentas', { empresa: 'Empresa', nombre: 'Persona', correo, clave: 'una clave larga' });
  assert.equal(r.status, 201);
  const cabecera = r.headers.get('set-cookie')!;
  assert.match(cabecera, /HttpOnly/);
  assert.match(cabecera, /SameSite=Lax/);
  return cabecera.split(';')[0]!;
}

const A = await cuenta('A@prueba.cl');
const B = await cuenta('b@prueba.cl');
const obra = await (await pedir('POST', '/obras', { nombre: 'Escuela' }, A)).json();

test('sin sesión no se ve nada', async () => {
  for (const ruta of ['/sesion', '/equipo', '/obras', `/obras/${obra.id}`]) {
    assert.equal((await pedir('GET', ruta)).status, 401, ruta);
  }
  assert.equal((await pedir('GET', '/salud')).status, 200);
});

test('una empresa no ve ni cambia las obras de otra', async () => {
  assert.deepEqual(await (await pedir('GET', '/obras', undefined, B)).json(), []);
  const dato = { partida: null, campo: 'comuna', valor: 'Natales', unidad: null };
  const uuid = '00000000-0000-4000-8000-000000000000';
  for (const [metodo, ruta, cuerpo] of [
    ['GET', '', undefined],
    ['PUT', '/datos', dato],
    ['POST', '/partidas', { codigo: '1', nombre: 'Pintura' }],
    ['POST', '/disenos', { partida: '1' }],
    ['POST', '/lectura', {}],
    ['POST', '/mensajes', { mensaje: 'hola' }],
    ['POST', `/propuestas/${uuid}/respuesta`, { decision: 'aceptar' }],
  ] as const) {
    assert.equal((await pedir(metodo, `/obras/${obra.id}${ruta}`, cuerpo, B)).status, 404, ruta);
  }
});

test('una obra se completa a mano hasta quedar lista para cubicar', async () => {
  const ruta = `/obras/${obra.id}`;
  assert.equal((await pedir('POST', `${ruta}/partidas`, { codigo: '1', nombre: 'Pintura' }, A)).status, 201);
  assert.equal((await pedir('POST', `${ruta}/partidas`, { codigo: '1', nombre: 'Otra' }, A)).status, 422);
  for (const campo of ['alcance', 'documentos']) {
    await pedir('PUT', `${ruta}/datos`, { partida: null, campo, valor: 'x', unidad: null }, A);
  }
  let vista;
  for (const campo of ['accion', 'ubicacion', 'cantidad', 'base_cantidad', 'materiales', 'accesorios', 'ejecucion']) {
    const valor = campo === 'cantidad' ? 12.5 : 'x';
    vista = await (await pedir('PUT', `${ruta}/datos`, { partida: '1', campo, valor, unidad: null }, A)).json();
  }
  assert.equal(vista.avance.listaPara, 'cubicar');
  assert.equal((await (await pedir('GET', '/obras', undefined, A)).json())[0].listaPara, 'cubicar');
});

test('los errores son claros', async () => {
  const pdf = new FormData();
  pdf.set('nombre', 'Con archivo');
  pdf.set('archivo', new Blob(['hola']), 'x.pdf');
  const r = await pedir('POST', '/obras', pdf, A);
  assert.equal(r.status, 422);
  assert.match((await r.json()).message, /debe ser un PDF/);
  const chat = await pedir('POST', `/obras/${obra.id}/mensajes`, { mensaje: 'hola' }, A);
  assert.equal(chat.status, 502);
  assert.match((await chat.json()).message, /límite/);
});

test('al salir, la sesión deja de servir', async () => {
  assert.equal((await pedir('DELETE', '/sesion', undefined, B)).status, 204);
  assert.equal((await pedir('GET', '/sesion', undefined, B)).status, 401);
});
