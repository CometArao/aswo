/** Usa el adaptador real contra un ASWO simulado que responde como su API. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { notaAfuera, faltaParaRecibir, PedirCotizacion, type Pago, type Usuario } from '@aswo/contracts';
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
/** Ferreterías del reparto automático y sus precios de lista. */
let automaticas: object[] = [];
let listas: object[] = [];
const cotizados: unknown[] = [];
let canceladas = 0;
/** Lo que no tiene la oferta. */
let faltan: string[] = [];
let soloPractica = true;
let vigente = true;
/** Órdenes recibidas y cómo responde ASWO a la próxima. */
const ordenes: Array<{ ruta: string; datos: FormData }> = [];
let alOrdenar = 200;
let alAnular = 200;
let anuladas = 0;
let oc: { status: string; reject_reason: string | null } | null = null;
const PEDIDO = {
  status: 'awaiting_payment',
  invoice: null,
  payment_released: false,
  is_credit: false,
  total: 4760,
  deposit_amount: 1000,
  balance_amount: 3760,
  paid_amount: 0,
  payments: [] as Array<{ status: string }>,
};
/** Cómo va el pedido en ASWO. */
let pedidoAswo: object = {};
let cuenta: object | null = null;
/** false = un ASWO que todavía no recibe pagos ni entregas. */
let avisos = true;
const informados: string[] = [];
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
  if (q.url === '/suppliers/automatic') return responder(200, { data: automaticas });
  if (q.url === '/catalog/quote') {
    const partes: Buffer[] = [];
    return q
      .on('data', (d: Buffer) => partes.push(d))
      .on('end', () => {
        cotizados.push(JSON.parse(Buffer.concat(partes).toString()));
        responder(200, { data: { offers: listas, unmatched: [], priced_at: '2026-12-19T12:00:00Z' } });
      });
  }
  if (q.url!.startsWith('/suppliers')) {
    if (!q.url!.includes('includeOwn=false')) return responder(400, { message: 'pidió proveedores propios' });
    return responder(200, { data: [proveedor(PRACTICA, 'Práctica', true), proveedor(REAL, 'Real', false)] });
  }
  if (q.url!.endsWith('/payment') || q.url!.endsWith('/receipt')) {
    q.resume();
    if (avisos) informados.push(q.url!.split('/').at(-1)!);
    return q.on('end', () => responder(avisos ? 200 : 404, avisos ? { data: {} } : { message: 'Cannot POST' }));
  }
  if (q.url!.endsWith('/cancel')) {
    if (alAnular === 200) canceladas++;
    return responder(alAnular, alAnular === 200 ? { data: {} } : { message: 'El proveedor ya subió la factura' });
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
    if (q.url!.endsWith('/fulfillment')) {
      return avisos
        ? responder(200, { data: { milestones: [{ label: 'Despachado', occurred_at: '2026-12-20T12:00:00Z', note: null }] } })
        : responder(404, { message: 'Cannot GET' });
    }
    return responder(200, { data: { order: oc && { ...PEDIDO, ...pedidoAswo, purchase_order: oc }, bank_details: cuenta } });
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
            missing_items: faltan,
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
    empresa: { id: randomUUID(), nombre: 'Capo', rut: '76.086.428-5', giro: 'Construcción', direccion: 'Calle 1, Arica' },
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
  pago: 'contado',
  tipo: 'calzada',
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

/** Obra sin especificación, con un material en su lista. */
let libre = '';
const linea = { clave: 'p1', nombre: 'OSB', unidad: 'plancha', cantidad: 4, nota: 'Easy', referencia: 1190 };
const enLibre = async () => (await cotizaciones.listar(ana, libre)).cotizaciones[0]!;

test('sin especificación: propone ferreterías nuevas, las registra al enviar y recomienda', async () => {
  alCrear = 201;
  const f = { comuna: 'Santiago', direccion: null, lat: -33.45, lon: -70.65, telefono: null, web: null };
  await directorio.reemplazar([
    { ...f, id: 'node/1', nombre: 'Nueva', correo: 'ventas@nueva.cl' },
    { ...f, id: 'node/2', nombre: 'Lejana', correo: 'a@lejana.cl', lat: -41.4 },
  ]);
  const destino = { comuna: 'Santiago', despacho: true };
  assert.deepEqual((await cotizaciones.armar(destino)).nuevos.map((n) => [n.id, n.elegido]), [['node/1', false]]);
  libre = (await obras.crear(ana, 'Ampliación')).id;
  await obras.guardarEnLista(ana, libre, [linea]);
  const envio = await pedido({
    partidas: [],
    materiales: [{ clave: 'p1', cantidad: 4 }],
    proveedores: [],
    nuevos: [{ id: 'node/1', correo: 'ventas@nueva.cl' }],
    pago: 'credito',
    tipo: 'rapido',
    notas: 'Entrar por atrás',
  });
  const antes = recibidas.length;
  await assert.rejects(cotizaciones.pedir(ana, libre, envio), /práctica/);
  const sinRut = { ...ana, empresa: { ...ana.empresa, rut: null } };
  await assert.rejects(cotizaciones.pedir(sinRut, libre, envio), /RUT/);
  assert.equal(recibidas.length, antes);
  soloPractica = false;
  assert.equal((await cotizaciones.armar(destino)).nuevos[0]!.elegido, true);
  const c = await cotizaciones.pedir(ana, libre, envio);
  assert.deepEqual([c.estado, c.proveedores[0]!.id, c.proveedores[0]!.enlace], ['enviada', PROPIO, 'https://aswo.test/p/1']);
  assert.deepEqual(recibidas.at(-1)!.recipients, [{ storeId: PROPIO }]);
  assert.equal(recibidas.at(-1)!.paymentPreference, 'credit');
  assert.match(String(recibidas.at(-1)!.notes), /^Pedido rápido.*\nEntrar por atrás$/);
  assert.deepEqual([c.pago, c.tipo], ['credito', 'rapido']);
  assert.equal((await enLibre()).id, c.id);
  assert.equal((await cotizaciones.comparar(ana, c.id)).recomendacion!.oferta, 'of1');
  assert.equal((await cotizaciones.comprar(ana, c.id, { oferta: 'of1', total: 4760 })).oferta.total, 4760);
});

test('suma las ferreterías del reparto automático con su sucursal más cercana y precio de lista', async () => {
  const AUTO = randomUUID();
  const SIN_CREDITO = randomUUID();
  const automatica = (id: string, name: string, offers_credit: boolean, min_order_amount: number | null) => ({
    id,
    name,
    sectors: ['maderas'],
    delivery_regions: [],
    offers_delivery: true,
    offers_credit,
    min_order_amount,
    is_sandbox: false,
    reachable: true,
    can_send: true,
    branches: [
      { address: 'Lejos 1, Puerto Montt', lat: -41.47, lng: -72.94 },
      { address: 'Matta 100, Santiago', lat: -33.46, lng: -70.64 },
    ],
  });
  automaticas = [
    automatica(AUTO, 'Maderas Centro', true, 20_000),
    automatica(SIN_CREDITO, 'Contado Ltda', false, 1_000_000),
    { ...automatica(randomUUID(), 'Sin contacto', true, null), reachable: false },
  ];
  listas = [
    { store_id: SIN_CREDITO, lines: [{}], missing: [], total: 30_000 },
    { store_id: AUTO, lines: [{}], missing: [], total: 38_000 },
  ];
  try {
    const p = await cotizaciones.armar({ comuna: 'Santiago', despacho: true, obra: libre, pago: 'credito' }, ana);
    // Le pidió a ASWO el precio de los materiales de la lista de la obra.
    assert.deepEqual(cotizados.at(-1), { items: [{ name: 'OSB', quantity: 4, unit: 'plancha' }] });
    const auto = p.registrados.find((r) => r.id === AUTO)!;
    assert.equal(auto.origen, 'automatica');
    assert.equal(auto.direccion, 'Matta 100, Santiago');
    assert.ok(auto.km! < 3, `km ${auto.km}`);
    assert.deepEqual(auto.precioLista, { total: 38_000, cubiertos: 1, pedidos: 1, faltan: [] });
    assert.match(auto.motivo, /Precio de lista \$38\.000 \(1 de 1\)/);
    assert.equal(auto.elegido, true);
    // Pide crédito y no llega a su mínimo: queda visible pero sin marcar, y se explica.
    const contado = p.registrados.find((r) => r.id === SIN_CREDITO)!;
    assert.match(contado.motivo, /No ofrece crédito · Pedido mínimo \$1\.000\.000/);
    assert.equal(contado.elegido, false);
    assert.equal(p.registrados.some((r) => r.nombre === 'Sin contacto'), false);
    assert.match(p.resumen, /1 con precio de lista al instante \(la más conveniente: Maderas Centro, \$38\.000 por 1 de 1 materiales\)/);

    // Se le puede enviar la solicitud como a cualquier registrado.
    alCrear = 201;
    const otra = (await obras.crear(ana, 'Bodega')).id;
    await obras.guardarEnLista(ana, otra, [linea]);
    const envio = await pedido({ partidas: [], materiales: [{ clave: 'p1', cantidad: 4 }], proveedores: [AUTO] });
    assert.equal((await cotizaciones.pedir(ana, otra, envio)).estado, 'enviada');
    assert.deepEqual(recibidas.at(-1)!.recipients, [{ storeId: AUTO }]);
  } finally {
    automaticas = [];
    listas = [];
  }
});

test('la orden llega a ASWO una vez, se puede reenviar si hubo dudas y se anula en los dos lados', async () => {
  const { id } = await enLibre();
  const compra = async () => (await enLibre()).compra;
  const eleccion = { oferta: 'of1', total: 4760 };
  const { ruta, datos } = ordenes.at(-1)!;
  assert.match(ruta, /recipients\/of1\/purchase-order$/);
  assert.equal(datos.get('poNumber'), (await compra())!.id.slice(0, 8).toUpperCase());
  assert.equal(datos.get('expectedTotal'), '4760');
  const pdf = new Uint8Array(await (datos.get('file') as File).arrayBuffer());
  const texto = (await textoDePdf(pdf)).map((p) => JSON.stringify(p)).join(' ');
  for (const dato of ['Capo', '76.086.428-5', 'Construcción', 'Crédito', 'Práctica', 'OSB', '4.760']) assert.ok(texto.includes(dato), dato);

  assert.equal((await cotizaciones.estadoOrden(ana, id)).estado, 'enviada');
  oc = { status: 'rejected', reject_reason: 'Sin stock' };
  const { estado, motivo, porPagar } = await cotizaciones.estadoOrden(ana, id);
  assert.deepEqual([estado, motivo, porPagar], ['rechazada', 'Sin stock', null]);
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
  await obras.guardarEnLista(ana, id, [linea]);
  const p = async (cantidad: number) => pedido({ partidas: [], materiales: [{ clave: 'p1', cantidad }] });
  await assert.rejects(cotizaciones.pedir(ana, id, await p(3)), /lista de materiales cambió/);
  const c = await cotizaciones.pedir(ana, id, await p(4));
  assert.equal(c.estado, 'enviada');
  const [enviado] = recibidas.at(-1)!.items as Array<Record<string, unknown>>;
  assert.deepEqual([enviado!.name, enviado!.unit, enviado!.quantity], ['OSB', 'plancha', 4]);
  // Cambiar la lista después no bloquea lo que ya se cotizó.
  await obras.guardarEnLista(ana, id, [{ ...linea, cantidad: 9 }]);
  assert.equal((await cotizaciones.listar(ana, id)).cotizaciones[0]!.impedimento, null);
  assert.ok((await cotizaciones.comprar(ana, c.id, { oferta: 'of1', total: 4760 })).enviada);
});

test('un precio que parece un error no se aprueba sin haberlo confirmado', async () => {
  const { id } = await obras.crear(ana, 'Precio raro');
  await obras.guardarEnLista(ana, id, [{ ...linea, referencia: 9990 }]);
  const c = await cotizaciones.pedir(ana, id, await pedido({ partidas: [], materiales: [{ clave: 'p1', cantidad: 4 }] }));
  assert.match((await cotizaciones.comparar(ana, c.id)).ofertas[0]!.sospecha!, /en tiendas cuesta/);
  const eleccion = { oferta: 'of1', total: 4760 };
  await assert.rejects(cotizaciones.comprar(ana, c.id, eleccion), /Confirma el precio con Práctica/);
  assert.ok((await cotizaciones.comprar(ana, c.id, { ...eleccion, revisada: true })).enviada);
});

test('el pedido rápido y la compra calzada salen juntos y se compra por uno solo', async () => {
  const { id } = await obras.crear(ana, 'Bodega');
  await obras.guardarEnLista(ana, id, [linea]);
  const p = { partidas: [], materiales: [{ clave: 'p1', cantidad: 4 }] };
  const rapido = await cotizaciones.pedir(ana, id, await pedido({ ...p, tipo: 'rapido', horas: 4 }));
  const calzada = await cotizaciones.pedir(ana, id, await pedido(p));
  assert.match(JSON.stringify(await cotizaciones.situacion(ana, id)), /^{"solicitudes":\[.*calzada.*rapido/);
  const otra = async (cual: string) => (await cotizaciones.listar(ana, id)).cotizaciones.find((c) => c.id === cual)!;
  const antes = canceladas;

  // Si ASWO no deja cancelar la otra, la compra vale igual y la otra queda bloqueada.
  alAnular = 409;
  await cotizaciones.comprar(ana, rapido.id, { oferta: 'of1', total: 4760 });
  alAnular = 200;
  assert.match((await otra(calzada.id)).impedimento!, /Ya compraste estos materiales a Práctica/);
  await assert.rejects(cotizaciones.comprar(ana, calzada.id, { oferta: 'of1', total: 4760 }), /Ya compraste/);

  // Si a la oferta le falta algo, la otra sigue abierta; con todo, se cancela sola.
  await cotizaciones.anularCompra(ana, rapido.id);
  faltan = ['OSB'];
  await cotizaciones.comprar(ana, rapido.id, { oferta: 'of1', total: 4760 });
  assert.deepEqual([(await otra(calzada.id)).estado, (await otra(calzada.id)).impedimento], ['enviada', null]);
  faltan = [];
  await cotizaciones.anularCompra(ana, rapido.id);
  await cotizaciones.comprar(ana, rapido.id, { oferta: 'of1', total: 4760 });
  assert.equal((await otra(calzada.id)).estado, 'cancelada');
  assert.equal((await otra(rapido.id)).estado, 'enviada');
  assert.equal(canceladas, antes + 1);
});

test('una solicitud puede llevar partidas y materiales de la lista, pero no ir vacía', async () => {
  const clavos = { clave: 'p2', nombre: 'Clavos', unidad: 'caja', cantidad: 2, nota: '', referencia: null };
  await obras.guardarEnLista(ana, obra, [clavos]);
  const mixto = await pedido({ materiales: [{ clave: 'p2', cantidad: 2 }] });
  const c = await cotizaciones.pedir(ana, obra, mixto);
  assert.deepEqual(c.items.map((i) => [i.partida, i.nombre]), [[null, 'Clavos'], ['C1', 'OSB']]);
  assert.equal((await cotizaciones.listar(ana, obra)).cotizaciones[0]!.impedimento, null);
  assert.ok(!PedirCotizacion.safeParse({ ...mixto, partidas: [], materiales: [] }).success);
});

test('después de la factura se paga una vez por etapa, se recibe y ya no se anula', async () => {
  const { id } = await enLibre();
  const etapa = async () => (await obras.listar(ana)).find((o) => o.id === libre)!.compra;
  const pdf = { datos: new TextEncoder().encode('%PDF-1.4'), nombre: 'c.pdf', tipo: 'application/pdf' };
  oc = { status: 'accepted', reject_reason: null };
  await assert.rejects(cotizaciones.registrarPago(ana, id, 1000, pdf), /sube la factura/);
  // Aceptada pero sin factura o sin pagar, todavía no hay nada que recibir.
  await assert.rejects(cotizaciones.registrarRecepcion(ana, id, null), /después de la factura/);
  pedidoAswo = { invoice: { number: 'F-12' }, payment_released: true };
  cuenta = { bank: 'Banco Estado', account_number: '123', extra: 1 };
  const e = await cotizaciones.estadoOrden(ana, id);
  assert.deepEqual([e.factura, e.porPagar], ['F-12', { tipo: 'anticipo', monto: 1000 }]);
  assert.deepEqual(e.banco.map((b) => b.valor), ['Banco Estado', '123']);
  assert.equal(e.entrega![0]!.nombre, 'Despachado');
  // Con la factura, a crédito ya se puede recibir; al contado o con anticipo, primero se paga.
  const pago = { tipo: 'total', monto: 1000, por: 'Ana', fecha: '', avisado: true } as Pago;
  const pagadoYa = { ...e, porPagar: null };
  assert.equal(faltaParaRecibir('credito', e, []), null);
  assert.match(faltaParaRecibir('contado', e, [])!, /después del pago/);
  assert.match(faltaParaRecibir('contado', pagadoYa, [])!, /después del pago/);
  assert.equal(faltaParaRecibir('contado', pagadoYa, [pago]), null);
  await assert.rejects(cotizaciones.registrarPago(ana, id, 999, pdf), /monto cambió/);
  await assert.rejects(cotizaciones.registrarPago(await persona(), id, 1000, pdf), /no existe/);
  const dos = await Promise.allSettled([1, 2].map(() => cotizaciones.registrarPago(ana, id, 1000, pdf)));
  assert.equal(dos.filter((d) => d.status === 'fulfilled').length, 1);
  assert.equal((await cotizaciones.estadoOrden(ana, id)).porPagar, null);

  // El proveedor confirma el anticipo. Este ASWO todavía no recibe comprobantes.
  pedidoAswo = { ...pedidoAswo, status: 'deposit_paid', paid_amount: 1000 };
  avisos = false;
  const saldo = await cotizaciones.registrarPago(ana, id, 3760, null);
  assert.deepEqual([saldo.tipo, saldo.avisado], ['saldo', false]);
  assert.equal((await cotizaciones.estadoOrden(ana, id)).entrega, null);
  avisos = true;

  const s = JSON.stringify(await cotizaciones.situacion(ana, libre));
  assert.ok(s.includes('F-12') && !s.includes('Banco Estado'));
  assert.equal(await cotizaciones.situacion(await persona(), libre), null);
  assert.equal(await etapa(), 'comprada');
  await cotizaciones.registrarRecepcion(ana, id, 'Completo');
  await cotizaciones.registrarRecepcion(ana, id, 'Otra vez');
  assert.equal((await enLibre()).compra!.recibida!.nota, 'Completo');
  assert.equal(informados.filter((x) => x === 'receipt').length, 1);
  assert.equal(await etapa(), 'recibida');
  await assert.rejects(cotizaciones.anularCompra(ana, id), /no se puede anular/);
});

test('cancelar cierra la solicitud en los dos lados, una vez, y ya no se compra', async () => {
  alCrear = 201;
  alAnular = 200;
  const { id } = await cotizaciones.pedir(ana, obra, await pedido());
  const ver = async () => (await cotizaciones.listar(ana, obra)).cotizaciones.find((c) => c.id === id)!;
  await assert.rejects(cotizaciones.cancelar(await persona(), id), /no existe/);

  // Si ASWO no deja, aquí sigue vigente.
  alAnular = 409;
  await assert.rejects(cotizaciones.cancelar(ana, id), /factura/);
  assert.equal((await ver()).estado, 'enviada');

  alAnular = 200;
  const antes = canceladas;
  await cotizaciones.cancelar(ana, id);
  await cotizaciones.cancelar(ana, id);
  assert.equal(canceladas, antes + 1);
  const c = await ver();
  assert.deepEqual([c.estado, c.cancelada?.por, c.compra], ['cancelada', ana.nombre, null]);
  await assert.rejects(cotizaciones.comprar(ana, id, { oferta: 'x', total: 1 }), /cancelada/);
});

test('en una comuna sin proveedores busca afuera y les pide por correo', async () => {
  const antes = { automaticas, soloPractica, alCrear };
  const DON_RAUL = randomUUID();
  automaticas = [
    {
      id: DON_RAUL,
      name: 'Don Raúl',
      sectors: [],
      delivery_regions: [],
      offers_delivery: true,
      offers_credit: true,
      min_order_amount: null,
      is_sandbox: true,
      reachable: true,
      can_send: true,
      branches: [{ address: 'Matta 100, Santiago', lat: -33.46, lng: -70.64 }],
    },
  ];
  soloPractica = false;
  alCrear = 201;
  const f = { direccion: null, telefono: null, web: null };
  await directorio.reemplazar([
    { ...f, id: 'node/10', nombre: 'Del Puerto', comuna: 'Arica', lat: -18.48, lon: -70.31, correo: null },
    { ...f, id: 'node/11', nombre: 'Easy', comuna: 'Arica', lat: -18.48, lon: -70.31, correo: null },
    { ...f, id: 'node/12', nombre: 'Del Norte', comuna: 'Iquique', lat: -20.21, lon: -70.15, correo: 'ventas@norte.cl' },
    { ...f, id: 'node/13', nombre: 'Del Norte 2', comuna: 'Calama', lat: -22.45, lon: -68.93, correo: 'ventas@norte.cl' },
    { ...f, id: 'node/14', nombre: 'Capital', comuna: 'Santiago', lat: -33.45, lon: -70.65, correo: 'ventas@capital.cl' },
  ]);
  try {
    const destino = { comuna: 'Arica', despacho: true, pago: 'contado' as const };
    const r = await cotizaciones.recomendar(destino, ana);
    assert.deepEqual(r.planes, []);
    const nombres = r.afuera!.candidatos.map((c) => c.nombre);
    assert.equal(nombres[0], 'Del Norte');
    assert.ok(nombres.includes('Don Raúl') && nombres.includes('Capital') && !nombres.includes('Del Norte 2'));
    // Solo vienen marcados los que ya usan ASWO: a una empresa que no nos conoce le escribe la persona.
    assert.ok(r.afuera!.candidatos.every((c) => c.elegido === c.registrado));
    assert.deepEqual(r.afuera!.sinCorreo.map((c) => c.nombre), ['Del Puerto']);
    // Cerca de los nuestros no se sale a buscar, ni se le escribe a quien no nos conoce.
    const cerca = await cotizaciones.recomendar({ ...destino, comuna: 'Santiago' }, ana);
    assert.equal(cerca.afuera, null);
    assert.ok(cerca.planes.flatMap((p) => p.proveedores).every((p) => !p.correo));

    // Una ferretería de la misma comuna que no está en ASWO también se elige con casilla: no sale sola.
    const iquique = await cotizaciones.recomendar({ ...destino, comuna: 'Iquique' }, ana);
    assert.deepEqual([iquique.planes.length, iquique.afuera!.candidatos[0]!.nombre], [0, 'Del Norte']);

    // Sin permiso para escribirle a empresas reales, quedan a la vista pero sin marcar.
    soloPractica = true;
    automaticas = automaticas.map((a) => ({ ...a, offers_delivery: false }));
    const practica = (await cotizaciones.recomendar(destino, ana)).afuera!;
    assert.ok(practica.candidatos.some((c) => c.id === DON_RAUL && c.elegido));
    assert.deepEqual(practica.candidatos.filter((c) => c.elegido).map((c) => c.registrado), practica.candidatos.filter((c) => c.registrado).map(() => true));
    soloPractica = false;
    assert.ok(!(await cotizaciones.recomendar(destino, ana)).afuera!.candidatos.some((c) => c.id === DON_RAUL));

    // El agente lo sabe apenas la persona nombra la comuna.
    const norte = (await obras.crear(ana, 'Bodega norte')).id;
    await obras.guardarEnLista(ana, norte, [linea]);
    const sabe = (await cotizaciones.cobertura(ana, norte, 'Necesito materiales para un radier en la zona de ARICA', false)) as {
      comuna: string;
      alternativasDeAfuera: Array<{ nombre: string }>;
    };
    assert.equal(sabe.comuna, 'Arica');
    assert.equal(sabe.alternativasDeAfuera[0]!.nombre, 'Del Norte');
    assert.equal(await cotizaciones.cobertura(ana, norte, 'Es en Santiago', false), null);
    assert.equal(await cotizaciones.cobertura(ana, norte, 'Arica', true), null);

    // Una que agregó la persona, con su nombre. Sin nombre y fuera del directorio, no.
    const envio = await pedido({
      partidas: [],
      materiales: [{ clave: 'p1', cantidad: 4 }],
      proveedores: [],
      nuevos: [{ id: randomUUID(), correo: 'ventas@nueva.cl', nombre: 'La de mi primo' }],
      horas: 48,
      notas: notaAfuera('Arica'),
    });
    await assert.rejects(
      cotizaciones.pedir(ana, norte, { ...envio, nuevos: [{ id: randomUUID(), correo: 'x@y.cl' }] }),
      /ya no está disponible/,
    );
    const c = await cotizaciones.pedir(ana, norte, envio);
    assert.deepEqual([c.estado, c.proveedores[0]!.nombre], ['enviada', 'La de mi primo']);
    assert.match(String(recibidas.at(-1)!.notes), /La entrega es en Arica.*flete/);
    assert.equal(recibidas.at(-1)!.responseHours, 48);
  } finally {
    ({ automaticas, soloPractica, alCrear } = antes);
  }
});
