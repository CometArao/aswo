/** Usa el adaptador real contra un ASWO simulado que responde como su API. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { PedirCotizacion, type Usuario } from '@aswo/contracts';
import { Agente } from '../src/modules/agente/application/agente.ts';
import { Cotizaciones } from '../src/modules/cotizacion/application/cotizaciones.ts';
import { AswoPartner } from '../src/modules/cotizacion/infrastructure/aswo-partner.ts';
import { CotizacionesSql } from '../src/modules/cotizacion/infrastructure/cotizaciones-sql.ts';
import { ordenPdf } from '../src/modules/cotizacion/infrastructure/orden-pdf.ts';
import { textoDePdf } from '../src/modules/documentos/infrastructure/pdf.ts';
import { FerreteriasSql } from '../src/modules/cotizacion/infrastructure/ferreterias-sql.ts';
import { CuentasSql } from '../src/modules/cuentas/infrastructure/cuentas-sql.ts';
import { Obras } from '../src/modules/especificacion/application/obras.ts';
import { ObrasSql } from '../src/modules/especificacion/infrastructure/obras-sql.ts';
import { abrirDb } from '../src/shared/db.ts';

const PRACTICA = randomUUID();
const REAL = randomUUID();
const proveedor = (id: string, name: string, can_send: boolean) => ({
  id,
  name,
  sectors: ['techumbre'],
  delivery_regions: [],
  offers_delivery: true,
  is_sandbox: can_send,
  can_send,
});
const PROPIO = randomUUID();
let soloPractica = true;
let vigente = true;
/** Órdenes recibidas y cómo responde ASWO a la próxima. */
const ordenes: Array<{ ruta: string; datos: FormData }> = [];
let alOrdenar = 200;
let alAnular = 200;
let anuladas = 0;
let oc: { status: string; reject_reason: string | null } | null = null;
const recibidas: Array<Record<string, unknown>> = [];
/** Cómo responde ASWO al crear: un estado HTTP o cortar la conexión. */
let alCrear: number | 'corta' = 201;
const aswo = createServer((q, r) => {
  const responder = (estado: number, cuerpo: unknown) =>
    r.writeHead(estado, { 'content-type': 'application/json' }).end(JSON.stringify(cuerpo));
  if (q.headers['x-api-key'] !== 'aswo_test_x') return responder(401, { message: 'no' });
  if (q.url === '/me') return responder(200, { data: { sandbox_only: soloPractica } });
  if (q.url === '/my-suppliers') {
    if (q.method === 'GET') return responder(200, { data: [] });
    return responder(201, { data: { id: PROPIO, email: 'ventas@nueva.cl' } });
  }
  if (q.url!.startsWith('/suppliers')) {
    if (!q.url!.includes('includeOwn=false')) return responder(400, { message: 'pidió proveedores propios' });
    return responder(200, { data: [proveedor(PRACTICA, 'Práctica', true), proveedor(REAL, 'Real', false)] });
  }
  if (q.url!.endsWith('/undo-acceptance')) {
    if (alAnular === 200) {
      anuladas++;
      oc = null;
    }
    return responder(alAnular, alAnular === 200 ? { data: {} } : { message: 'El proveedor ya subió la factura' });
  }
  if (q.url!.endsWith('/purchase-order')) {
    const partes: Buffer[] = [];
    return q
      .on('data', (d: Buffer) => partes.push(d))
      .on('end', async () => {
        const tipo = { 'content-type': q.headers['content-type']! };
        ordenes.push({ ruta: q.url!, datos: await new Response(Buffer.concat(partes), { headers: tipo }).formData() });
        if (alOrdenar === 200) oc = { status: 'submitted', reject_reason: null };
        responder(alOrdenar, alOrdenar === 200 ? { data: {} } : { message: 'La cotización cambió' });
      });
  }
  if (q.method === 'GET' && !q.url!.endsWith('/comparison')) {
    return responder(200, { data: { order: oc && { purchase_order: oc, invoice: null } } });
  }
  if (q.method === 'GET') {
    return responder(200, {
      data: {
        offers: [
          {
            store_request_id: 'of1',
            supplier_name: 'Práctica',
            is_sandbox: true,
            net: 4000,
            tax: 760,
            total: 4760,
            missing_items: [],
            estimated_days: 3,
            deposit_pct: null,
            terms: null,
            valid_until: '2026-12-31',
            quote_is_valid: vigente,
          },
        ],
        pending: [{ supplier_name: 'Práctica', expires_at: '2026-12-21T15:00:00Z' }],
        items: [
          {
            product_name: 'OSB',
            quantity: 4,
            unit: 'plancha',
            quotes: [{ store_request_id: 'of1', unit_price: 1000, available: true, alternative: null }],
          },
        ],
        best: { cheapest_complete: null, fastest_complete: null },
        savings_vs_most_expensive: null,
      },
    });
  }
  let texto = '';
  q.on('data', (d) => (texto += d)).on('end', () => {
    recibidas.push(JSON.parse(texto));
    if (alCrear === 'corta') return q.socket.destroy();
    responder(alCrear, alCrear === 201 ? { data: { budget_id: randomUUID(), requests: [{ store_id: PROPIO, share_url: 'https://aswo.test/p/1' }] } } : { message: 'Fecha inválida' });
  });
}).listen(0, '127.0.0.1');
await new Promise((ok) => aswo.once('listening', ok));
const db = await abrirDb();
after(async () => {
  aswo.close();
  await db.cerrar();
});

const obras = new Obras(new ObrasSql(db), new Agente({ completar: () => Promise.reject(new Error()) }), async () => [], {
  buscar: () => Promise.reject(new Error()),
});
const url = `http://127.0.0.1:${(aswo.address() as AddressInfo).port}`;
const directorio = new FerreteriasSql(db);
const con = (clave?: string) => new Cotizaciones(new CotizacionesSql(db), new AswoPartner({ clave, url }), obras, directorio, ordenPdf);
const cotizaciones = con('aswo_test_x');

async function persona(): Promise<Usuario> {
  const id = randomUUID();
  const u: Usuario = {
    id,
    nombre: 'Ana',
    correo: `${id}@prueba.cl`,
    rol: 'dueno',
    empresa: { id: randomUUID(), nombre: 'Capo' },
  };
  await new CuentasSql(db).crearEmpresa(u, 'sin-clave');
  return u;
}

const ana = await persona();
const { id: obra } = await obras.crear(ana, 'Escuela');
await obras.sumarPartida(ana, obra, { codigo: 'C1', nombre: 'Cielo' });
const dato = (partida: string | null, campo: string, valor: string | number = 'x') =>
  obras.guardarDato(ana, obra, {
    partida,
    campo: campo as 'alcance',
    valor,
    unidad: campo === 'cantidad' ? 'm²' : null,
  });
for (const campo of ['alcance', 'documentos']) await dato(null, campo);
for (const campo of ['accion', 'ubicacion', 'base_cantidad', 'materiales', 'accesorios', 'ejecucion']) {
  await dato('C1', campo);
}
await dato('C1', 'cantidad', 10);
const material = {
  nombre: 'OSB',
  unidad: 'm²',
  rendimiento: 1,
  capas: 1,
  perdidas: 0,
  envase: 'plancha',
  contenidoEnvase: 3,
};
await obras.guardarMateriales(ana, obra, { partida: 'C1', materiales: [material] });

const aprobar = async () => {
  const huella = (await obras.ver(ana, obra)).cubicaciones[0]!.huella;
  await obras.aprobarCubicacion(ana, obra, { partida: 'C1', huella });
};
const partida = async () => (await cotizaciones.listar(ana, obra)).partidas[0]!;
const pedido = async (cambios: Partial<PedirCotizacion> = {}): Promise<PedirCotizacion> => ({
  id: randomUUID(),
  partidas: [{ partida: 'C1', huella: (await partida()).huella }],
  materiales: [],
  proveedores: [PRACTICA],
  nuevos: [],
  direccion: null,
  fecha: null,
  horas: 24,
  notas: null,
  ...cambios,
});

test('solo se cotiza lo aprobado y con los datos completos', async () => {
  assert.match((await partida()).impedimento!, /Aprueba/);
  await assert.rejects(cotizaciones.pedir(ana, obra, await pedido()), /Aprueba/);
  await aprobar();
  assert.match((await partida()).impedimento!, /Comuna/);
  await dato(null, 'comuna');
  await dato(null, 'condiciones_sitio');
  // Este dato es de la partida: hay que volver a aprobar.
  await dato('C1', 'quien_suministra');
  assert.match((await partida()).impedimento!, /Aprueba/);
  await aprobar();
  assert.equal((await partida()).impedimento, null);
  assert.equal(recibidas.length, 0);
});

test('envía las cantidades aprobadas y una sola vez', async () => {
  const p = await pedido({ direccion: 'Calle 123' });
  const [a, b] = await Promise.allSettled([cotizaciones.pedir(ana, obra, p), cotizaciones.pedir(ana, obra, p)]);
  assert.deepEqual([a.status, b.status].sort(), ['fulfilled', 'rejected']);
  assert.equal(recibidas.length, 1);
  const r = recibidas[0] as { items: Array<Record<string, unknown>>; needsDelivery: boolean; requiredBy?: string };
  assert.deepEqual([r.items[0]!.name, r.items[0]!.unit, r.items[0]!.quantity], ['OSB', 'plancha', 4]);
  assert.equal(r.needsDelivery, true);
  assert.ok(!('requiredBy' in r));
  const [c] = (await cotizaciones.listar(ana, obra)).cotizaciones;
  assert.equal(c!.estado, 'enviada');
  assert.equal((await cotizaciones.comparar(ana, c!.id)).pendientes[0]!.proveedor, 'Práctica');
  // Otra empresa no la ve.
  const beto = await persona();
  await assert.rejects(cotizaciones.comparar(beto, c!.id), /no existe/);
  await assert.rejects(cotizaciones.listar(beto, obra), /no existe/);
});

test('la compra exige los datos completos, la oferta vista y que nada haya cambiado', async () => {
  const ver = async () => (await cotizaciones.listar(ana, obra)).cotizaciones[0]!;
  const { id } = await ver();
  const eleccion = { oferta: 'of1', total: 4760 };
  await assert.rejects(cotizaciones.comprar(ana, id, eleccion), /Fecha requerida/);
  await dato(null, 'fecha_requerida');
  for (const campo of ['variacion', 'respaldo']) await dato('C1', campo);
  // Cambiaron datos de la partida: se aprueba otra vez.
  await assert.rejects(cotizaciones.comprar(ana, id, eleccion), /Aprueba/);
  await aprobar();
  await assert.rejects(cotizaciones.comprar(ana, id, { ...eleccion, total: 1 }), /cambió/);
  await assert.rejects(cotizaciones.comprar(ana, id, { ...eleccion, oferta: 'otra' }), /ya no está/);
  vigente = false;
  await assert.rejects(cotizaciones.comprar(ana, id, eleccion), /vencida/);
  vigente = true;
  await assert.rejects(cotizaciones.comprar(await persona(), id, eleccion), /no existe/);

  const dos = await Promise.allSettled([1, 2].map(() => cotizaciones.comprar(ana, id, eleccion)));
  assert.deepEqual(dos.map((d) => d.status).sort(), ['fulfilled', 'rejected']);
  const { compra, direccion } = await ver();
  assert.deepEqual([compra!.oferta.total, compra!.items[0]!.precio, direccion], [4760, 1000, 'Calle 123']);

  await assert.rejects(cotizaciones.anularCompra(await persona(), id), /no existe/);
  await cotizaciones.anularCompra(ana, id);
  assert.equal((await ver()).compra, null);

  // Con otra cantidad, lo cotizado ya no sirve.
  await dato('C1', 'cantidad', 30);
  await aprobar();
  await assert.rejects(cotizaciones.comprar(ana, id, eleccion), /cambiaron después de cotizar/);
});

test('no envía a quien la clave no permite ni con datos que cambiaron', async () => {
  const antes = recibidas.length;
  assert.deepEqual(
    (await cotizaciones.armar({ comuna: 'Santiago', despacho: true })).registrados.map((p) => p.id),
    [PRACTICA],
  );
  await assert.rejects(cotizaciones.pedir(ana, obra, await pedido({ proveedores: [REAL] })), /no está disponible/);
  const vieja = await pedido({ partidas: [{ partida: 'C1', huella: 'otra' }] });
  await assert.rejects(cotizaciones.pedir(ana, obra, vieja), /cambió/);
  await assert.rejects(con().pedir(ana, obra, await pedido()), /ASWO_API_KEY/);
  await assert.rejects(con('mala').armar({ comuna: 'Santiago', despacho: true }), /no es válida/);
  assert.equal(recibidas.length, antes);
});

test('distingue un rechazo de un envío que no se sabe si llegó', async () => {
  alCrear = 400;
  assert.match((await cotizaciones.pedir(ana, obra, await pedido())).error!, /Fecha inválida/);
  for (const caso of [500, 'corta'] as const) {
    alCrear = caso;
    assert.match((await cotizaciones.pedir(ana, obra, await pedido())).error!, /No sabemos si/);
  }
});

test('cotización directa: propone ferreterías nuevas, las registra al enviar y recomienda', async () => {
  alCrear = 201;
  const f = { comuna: 'Santiago', direccion: null, lat: -33.45, lon: -70.65, telefono: null, web: null };
  await directorio.reemplazar([
    { ...f, id: 'node/1', nombre: 'Nueva', correo: 'ventas@nueva.cl' },
    { ...f, id: 'node/2', nombre: 'Lejana', correo: 'a@lejana.cl', lat: -41.4 },
  ]);
  const destino = { comuna: 'Santiago', despacho: true };
  assert.deepEqual((await cotizaciones.armar(destino)).nuevos.map((n) => [n.id, n.elegido]), [['node/1', false]]);
  const envio = {
    id: randomUUID(),
    nombre: 'Ampliación',
    items: [{ nombre: 'OSB', unidad: 'plancha', cantidad: 4, nota: '' }],
    proveedores: [],
    nuevos: [{ id: 'node/1', correo: 'ventas@nueva.cl' }],
    direccion: null,
    fecha: null,
    horas: 24 as const,
    notas: null,
  };
  const antes = recibidas.length;
  await assert.rejects(cotizaciones.pedirDirecta(ana, envio), /práctica/);
  assert.equal(recibidas.length, antes);
  soloPractica = false;
  assert.equal((await cotizaciones.armar(destino)).nuevos[0]!.elegido, true);
  const c = await cotizaciones.pedirDirecta(ana, envio);
  assert.deepEqual([c.estado, c.proveedores[0]!.id, c.proveedores[0]!.enlace], ['enviada', PROPIO, 'https://aswo.test/p/1']);
  assert.deepEqual(recibidas.at(-1)!.recipients, [{ storeId: PROPIO }]);
  assert.equal((await cotizaciones.directas(ana))[0]!.id, c.id);
  assert.equal((await cotizaciones.directas(await persona())).length, 0);
  assert.equal((await cotizaciones.comparar(ana, c.id)).recomendacion!.oferta, 'of1');
  assert.equal((await cotizaciones.comprar(ana, c.id, { oferta: 'of1', total: 4760 })).oferta.total, 4760);
});

test('la orden llega a ASWO una vez, se puede reenviar si hubo dudas y se anula en los dos lados', async () => {
  const [c] = await cotizaciones.directas(ana);
  const { id } = c!;
  const compra = async () => (await cotizaciones.directas(ana))[0]!.compra;
  const eleccion = { oferta: 'of1', total: 4760 };
  const { ruta, datos } = ordenes.at(-1)!;
  assert.match(ruta, /recipients\/of1\/purchase-order$/);
  assert.equal(datos.get('poNumber'), (await compra())!.id.slice(0, 8).toUpperCase());
  assert.equal(datos.get('expectedTotal'), '4760');
  const pdf = new Uint8Array(await (datos.get('file') as File).arrayBuffer());
  const texto = (await textoDePdf(pdf)).map((p) => JSON.stringify(p)).join(' ');
  for (const dato of ['Capo', 'Práctica', 'OSB', '4.760']) assert.ok(texto.includes(dato), dato);

  assert.equal((await cotizaciones.estadoOrden(ana, id)).estado, 'enviada');
  oc = { status: 'rejected', reject_reason: 'Sin stock' };
  assert.deepEqual(await cotizaciones.estadoOrden(ana, id), { estado: 'rechazada', motivo: 'Sin stock', factura: null });
  await assert.rejects(cotizaciones.estadoOrden(await persona(), id), /no existe/);

  // Si ASWO no deja anular, la compra sigue vigente aquí.
  alAnular = 409;
  await assert.rejects(cotizaciones.anularCompra(ana, id), /factura/);
  assert.ok(await compra());
  alAnular = 200;
  const antes = anuladas;
  await cotizaciones.anularCompra(ana, id);
  assert.deepEqual([anuladas, await compra()], [antes + 1, null]);

  // Un rechazo claro no deja compra.
  alOrdenar = 409;
  await assert.rejects(cotizaciones.comprar(ana, id, eleccion), /cambió/);
  assert.equal(await compra(), null);

  // Sin respuesta clara queda aprobada y por confirmar.
  alOrdenar = 500;
  const dudosa = await cotizaciones.comprar(ana, id, eleccion);
  assert.equal(dudosa.enviada, null);
  await assert.rejects(cotizaciones.reenviarOrden(ana, id), /no está respondiendo/);
  alOrdenar = 200;
  assert.ok((await cotizaciones.reenviarOrden(ana, id)).enviada);
  assert.equal(ordenes.at(-1)!.datos.get('poNumber'), dudosa.id.slice(0, 8).toUpperCase());
  const total = ordenes.length;
  await cotizaciones.reenviarOrden(ana, id);
  assert.equal(ordenes.length, total);
});

test('una obra sin partidas cotiza y compra su lista, sin pedir la ficha', async () => {
  alCrear = 201;
  alOrdenar = 200;
  const { id } = await obras.crear(ana, 'Ampliación');
  const linea = { clave: 'p1', nombre: 'OSB', unidad: 'plancha', cantidad: 4, nota: 'Easy', referencia: 9990 };
  await obras.guardarEnLista(ana, id, linea);
  const p = async (cantidad: number) => pedido({ partidas: [], materiales: [{ clave: 'p1', cantidad }] });
  await assert.rejects(cotizaciones.pedir(ana, id, await p(3)), /lista de materiales cambió/);
  const c = await cotizaciones.pedir(ana, id, await p(4));
  assert.equal(c.estado, 'enviada');
  const [enviado] = recibidas.at(-1)!.items as Array<Record<string, unknown>>;
  assert.deepEqual([enviado!.name, enviado!.unit, enviado!.quantity], ['OSB', 'plancha', 4]);
  // Cambiar la lista después no bloquea lo que ya se cotizó.
  await obras.guardarEnLista(ana, id, { ...linea, cantidad: 9 });
  assert.equal((await cotizaciones.listar(ana, id)).cotizaciones[0]!.impedimento, null);
  assert.ok((await cotizaciones.comprar(ana, c.id, { oferta: 'of1', total: 4760 })).enviada);
});

test('una solicitud puede llevar partidas y materiales de la lista, pero no ir vacía', async () => {
  const linea = { clave: 'p2', nombre: 'Clavos', unidad: 'caja', cantidad: 2, nota: '', referencia: null };
  await obras.guardarEnLista(ana, obra, linea);
  const mixto = await pedido({ materiales: [{ clave: 'p2', cantidad: 2 }] });
  const c = await cotizaciones.pedir(ana, obra, mixto);
  assert.deepEqual(c.items.map((i) => [i.partida, i.nombre]), [[null, 'Clavos'], ['C1', 'OSB']]);
  assert.equal((await cotizaciones.listar(ana, obra)).cotizaciones[0]!.impedimento, null);
  assert.ok(!PedirCotizacion.safeParse({ ...mixto, partidas: [], materiales: [] }).success);
});
