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
  for (const ruta of ['/sesion', '/equipo', '/catalogo?q=osb', '/catalogo/portada', '/cotizaciones', '/obras', `/obras/${obra.id}`]) {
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
    ['PUT', '/materiales', { partida: '1', materiales: [] }],
    ['POST', '/cubicaciones/aprobacion', { partida: '1', huella: 'x' }],
    ['GET', '/cotizaciones', undefined],
    ['PUT', '/pedido', { pago: 'contado' }],
    ['PUT', '/lista', { lineas: [{ clave: 'a', nombre: 'OSB', unidad: 'un', cantidad: 1, nota: '', referencia: null }] }],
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

test('la cubicación se aprueba a la vista y se anula si algo cambia', async () => {
  const ruta = `/obras/${obra.id}`;
  const material = {
    nombre: 'Látex',
    unidad: 'L',
    rendimiento: 0.1,
    capas: 2,
    perdidas: 0.1,
    envase: 'tineta',
    contenidoEnvase: 1,
  };
  const put = async (materiales: object[]) => pedir('PUT', `${ruta}/materiales`, { partida: '1', materiales }, A);
  const aprobar = (huella: string) =>
    pedir('POST', `${ruta}/cubicaciones/aprobacion`, { partida: '1', huella }, A);
  const cub = async (r: Response) => (await r.json()).cubicaciones[0];

  // La cantidad está sin unidad: todavía no se puede calcular.
  assert.match((await cub(await put([material]))).impedimento, /unidad/);
  const dato = { partida: '1', campo: 'cantidad', valor: 12.5, unidad: 'm²' };
  const lista = await cub(await pedir('PUT', `${ruta}/datos`, dato, A));
  assert.equal(lista.impedimento, null);
  assert.equal(lista.resultado[0].envases, 3); // 12,5 × 0,1 × 2 + 10 % = 2,75
  assert.equal((await put([{ ...material, rendimiento: -1 }])).status, 422);

  assert.equal((await aprobar('otra')).status, 409);
  assert.equal((await cub(await aprobar(lista.huella))).aprobada.por, 'Persona');
  const cambiada = await cub(await pedir('PUT', `${ruta}/datos`, { ...dato, valor: 20 }, A));
  assert.equal(cambiada.aprobada, null);
  assert.equal(cambiada.resultado[0].envases, 5);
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

test('la especificación se puede subir después de crear la obra', async () => {
  const sin = await (await pedir('POST', '/obras', { nombre: 'Sin documento' }, A)).json();
  assert.equal(sin.paginas, 0);
  assert.equal(sin.estado, 'lista');
  const subir = (archivo: Blob, cookie = A) => {
    const f = new FormData();
    f.set('archivo', archivo, 'x.pdf');
    return pedir('POST', `/obras/${sin.id}/documento`, f, cookie);
  };
  const malo = await subir(new Blob(['hola']));
  assert.equal(malo.status, 422);
  assert.match((await malo.json()).message, /debe ser un PDF/);
  assert.equal((await subir(new Blob(['%PDF-1.4']), B)).status, 404);
  assert.equal((await pedir('POST', `/obras/${sin.id}/documento`, new FormData(), A)).status, 422);
});

test('al salir, la sesión deja de servir', async () => {
  assert.equal((await pedir('DELETE', '/sesion', undefined, B)).status, 204);
  assert.equal((await pedir('GET', '/sesion', undefined, B)).status, 401);
});

test('eliminar una compra la saca de la lista y solo la ve su empresa', async () => {
  const C = await cuenta('c@prueba.cl');
  const otra = await (await pedir('POST', '/obras', { nombre: 'Para borrar' }, A)).json();
  assert.equal((await pedir('DELETE', `/obras/${otra.id}`, undefined, C)).status, 404);
  assert.equal((await pedir('DELETE', `/obras/${otra.id}`, undefined, A)).status, 204);
  const lista = await (await pedir('GET', '/obras', undefined, A)).json();
  assert.ok(!lista.some((o: { id: string }) => o.id === otra.id));
  assert.equal((await pedir('GET', `/obras/${otra.id}`, undefined, A)).status, 404);
  assert.equal((await pedir('DELETE', `/obras/${otra.id}`, undefined, A)).status, 404);
});
