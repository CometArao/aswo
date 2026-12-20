/**
 * Compras completas contra el servidor compilado, por HTTP: desde crear la obra hasta recibir el pedido.
 * ASWO, Fintoc y la IA son servidores simulados. Los PDF, los planos DXF y la base de datos son de verdad.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import type { Comparacion, Cotizacion, EstadoOrden, RecomendacionEnvio, Retiro, VistaCotizaciones, VistaObra } from '@aswo/contracts';
import { textoDePdf } from '../src/modules/documentos/infrastructure/pdf.ts';
import { crearPdf } from './crear-pdf.ts';

type Responder = (estado: number, cuerpo: unknown) => void;
async function simular(atender: (q: IncomingMessage, cuerpo: Buffer, r: Responder) => unknown) {
  const s = createServer(async (q, r) => {
    const partes: Buffer[] = [];
    for await (const p of q) partes.push(p as Buffer);
    await atender(q, Buffer.concat(partes), (estado, cuerpo) =>
      r.writeHead(estado, { 'content-type': 'application/json' }).end(JSON.stringify(cuerpo)),
    );
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => s.once('listening', ok));
  return { s, url: `http://127.0.0.1:${(s.address() as AddressInfo).port}` };
}

/* ---------- ASWO: guarda los pedidos y avanza como el de verdad ---------- */
interface PedidoAswo {
  items: Array<{ name: string; unit: string; quantity: number }>;
  credito: boolean;
  anticipo: number;
  total: number;
  oc: { status: string; reject_reason: string | null } | null;
  factura: string | null;
  estado: 'awaiting_payment' | 'deposit_paid' | 'paid';
  pagado: number;
  /** Comprobantes sin confirmar. */
  informados: Array<{ monto: number; archivo: File | null }>;
  comprobantes: Array<{ monto: number; archivo: File | null }>;
  recibido: boolean;
  cancelado: boolean;
}
const pedidos = new Map<string, PedidoAswo>();
/** La cuenta que informa el proveedor al facturar. */
let cuenta = '1234567';
/** Porcentaje que piden los proveedores antes de despachar. */
let anticipoPct = 0;
const RAPIDA = randomUUID();
const A_PEDIDO = randomUUID();
const ferreteria = (id: string, name: string) => ({
  id,
  name,
  sectors: ['construccion'],
  delivery_regions: [],
  offers_delivery: true,
  offers_credit: true,
  min_order_amount: null,
  is_sandbox: true,
  can_send: true,
});

/** Enlace de cada ferretería y la solicitud que le corresponde. */
const enlaces = new Map<string, string>();

const aswo = await simular(async (q, cuerpo, r) => {
  const ruta = q.url!.split('?')[0]!;
  const formulario = () => new Response(Uint8Array.from(cuerpo), { headers: { 'content-type': q.headers['content-type']! } }).formData();
  if (ruta === '/me') return r(200, { data: { sandbox_only: true } });
  if (ruta === '/suppliers') return r(200, { data: [ferreteria(A_PEDIDO, 'Maderas del Sur')] });
  if (ruta === '/suppliers/automatic') {
    const sucursal = { address: 'Av. Pajaritos 100', lat: -33.51, lng: -70.76 };
    return r(200, { data: [{ ...ferreteria(RAPIDA, 'Ferretería Centro'), reachable: true, branches: [sucursal] }] });
  }
  if (ruta === '/catalog/quote') return r(200, { data: { offers: [] } });
  if (ruta === '/requests') {
    const s = JSON.parse(cuerpo.toString());
    const id = randomUUID();
    const neto = s.items.reduce((t: number, i: { quantity: number }) => t + Math.round(i.quantity * 1000), 0);
    const total = neto + Math.round(neto * 0.19);
    pedidos.set(id, {
      items: s.items,
      credito: s.paymentPreference === 'credit',
      anticipo: Math.round((total * anticipoPct) / 100),
      total,
      oc: null,
      factura: null,
      estado: 'awaiting_payment',
      pagado: 0,
      informados: [],
      comprobantes: [],
      recibido: false,
      cancelado: false,
    });
    return r(201, { data: { budget_id: id, requests: s.recipients.map((x: { storeId: string }) => ({ store_id: x.storeId })) } });
  }
  if (ruta.startsWith('/store-requests/public/')) {
    const solicitud = enlaces.get(ruta.split('/')[3]!);
    return solicitud ? r(200, { data: { store_request_id: solicitud } }) : r(404, { message: 'No existe' });
  }
  const [, , id, accion] = ruta.split('/');
  const p = pedidos.get(id!);
  if (!p) return r(404, { message: 'No existe' });
  if (accion === 'comparison') {
    const neto = p.items.reduce((t, i) => t + Math.round(i.quantity * 1000), 0);
    return r(200, {
      data: {
        offers: [
          {
            store_request_id: `of-${id}`,
            supplier_name: 'Ferretería Centro',
            is_sandbox: true,
            net: neto,
            tax: p.total - neto,
            total: p.total,
            missing_items: [],
            estimated_days: 2,
            deposit_pct: anticipoPct || null,
            terms: null,
            valid_until: '2099-12-31',
            quote_is_valid: true,
          },
        ],
        pending: [],
        items: p.items.map((i) => ({
          product_name: i.name,
          quantity: i.quantity,
          unit: i.unit,
          quotes: [{ store_request_id: `of-${id}`, unit_price: 1000, available: true, alternative: null }],
        })),
        best: { cheapest_complete: `of-${id}`, fastest_complete: `of-${id}` },
        savings_vs_most_expensive: null,
      },
    });
  }
  if (accion === 'recipients') {
    const f = await formulario();
    if (Number(f.get('expectedTotal')) !== p.total) return r(409, { message: 'La cotización cambió' });
    p.oc = { status: 'submitted', reject_reason: null };
    return r(200, { data: {} });
  }
  if (accion === 'payment') {
    const f = await formulario();
    const toca = p.estado === 'deposit_paid' ? p.total - p.anticipo : p.anticipo && !p.credito ? p.anticipo : p.total;
    if (!p.factura) return r(409, { message: 'El pago se libera cuando el proveedor sube la factura' });
    if (Number(f.get('expectedAmount')) !== toca) return r(409, { message: 'El monto a pagar cambió' });
    const archivo = f.get('file') as File | null;
    if (!p.credito && !archivo) return r(400, { message: 'Falta el comprobante' });
    p.informados.push({ monto: toca, archivo });
    p.comprobantes.push({ monto: toca, archivo });
    return r(200, { data: {} });
  }
  if (accion === 'receipt') {
    p.recibido = true;
    return r(200, { data: {} });
  }
  if (accion === 'cancel') {
    p.cancelado = true;
    return r(200, { data: {} });
  }
  if (accion === 'fulfillment') return r(200, { data: { milestones: [] } });
  return r(200, {
    data: {
      order: p.oc && {
        purchase_order: p.oc,
        invoice: p.factura ? { number: p.factura } : null,
        status: p.estado,
        payment_released: Boolean(p.factura),
        is_credit: p.credito,
        total: p.total,
        deposit_amount: p.anticipo,
        balance_amount: p.total - p.anticipo,
        paid_amount: p.pagado,
        payments: p.informados.map(() => ({ status: 'pending' })),
      },
      bank_details: p.factura ? { bank: 'Banco de prueba', account_number: cuenta, holder_name: 'Inversiones Soto SpA' } : null,
    },
  });
});

/** Lo que hace el proveedor en su página. */
const proveedor = {
  acepta: (p: PedidoAswo) => void (p.oc = { status: 'accepted', reject_reason: null }),
  factura: (p: PedidoAswo) => void (p.factura = 'F-100'),
  confirmaPago(p: PedidoAswo) {
    const { monto } = p.informados.shift()!;
    p.pagado += monto;
    p.estado = p.pagado < p.total ? 'deposit_paid' : 'paid';
  },
};

/* ---------- Fintoc ---------- */
const sesiones = new Map<string, { amount: number; success_url: string; pago: string | null; estado: string }>();
const fintoc = await simular((q, cuerpo, r) => {
  if (q.headers.authorization !== 'sk_test_prueba') return r(401, { error: { message: 'no' } });
  const ver = (id: string) => {
    const s = sesiones.get(id)!;
    return {
      id,
      mode: 'test',
      status: s.estado,
      redirect_url: `https://pay.fintoc.test/${id}`,
      payment_resource: s.pago && { payment_intent: { status: s.pago } },
    };
  };
  if (q.method === 'POST') {
    const id = `cs_${sesiones.size + 1}`;
    sesiones.set(id, { ...JSON.parse(cuerpo.toString()), pago: null, estado: 'created' });
    return r(201, ver(id));
  }
  return r(200, ver(q.url!.split('/').at(-1)!));
});

/* ---------- IA: nombra todo lo numerado, también los capítulos, como a veces hace la de verdad ---------- */
const ia = await simular((_, cuerpo, r) => {
  const { messages, response_format } = JSON.parse(cuerpo.toString());
  const texto: string = messages.at(-1).content;
  const lineaDe = (t: string, desde = 0) => Number(texto.slice(desde).match(new RegExp(`^(\\d+)\\|.*${t}`, 'm'))?.[1] ?? -1);
  const salida = {
    lectura: () => ({
      obra: [{ campo: 'comuna', valor: 'Maipú', unidad: null, pagina: 1, cita: 'Comuna de Maipú' }],
      partidas: [...texto.matchAll(/^(\d+(?:\.\d+)*)\.?\s+(\p{Lu}.+)$/gmu)].map((m) => ({
        codigo: m[1],
        nombre: m[2],
        tipo: 'definida',
        datos: [{ campo: 'materiales', valor: m[2], unidad: null, pagina: 1, cita: m[0] }],
      })),
    }),
    lectura_global: () => ({ obra: [{ campo: 'comuna', valor: 'Maipú', unidad: null, linea: lineaDe('Comuna de Maipú') }] }),
    lectura_capitulo: () => ({
      partidas: [...texto.matchAll(/^### id=(\d+)\n(\d+)\|/gm)].map((m) => ({
        id: Number(m[1]),
        nombre: '',
        compra: true,
        por_disenar: false,
        datos: [{ campo: 'materiales', valor: 'Según especificación', unidad: null, linea: Number(m[2]) }],
      })),
    }),
  }[response_format.json_schema.name as 'lectura']();
  r(200, { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(salida) } }] });
});

/* ---------- Servidor ---------- */
const carpeta = await mkdtemp(join(tmpdir(), 'aswo-flujos-'));
Object.assign(process.env, {
  DATABASE_URL: '',
  DATOS_DIR: carpeta,
  OPENCODE_API_KEY: 'prueba',
  OPENCODE_BASE_URL: ia.url,
  ASWO_API_KEY: 'aswo_test_x',
  ASWO_API_URL: aswo.url,
  FINTOC_SECRET_KEY: 'sk_test_prueba',
  FINTOC_API_BASE_URL: fintoc.url,
});
const { AppModule } = await import('../dist/app.module.js');
const { Vigia } = await import('../dist/modules/cotizacion/application/vigia.js');
const app = await NestFactory.create(AppModule, { logger: false });
app.setGlobalPrefix('api');
await app.listen(0, '127.0.0.1');
const base = `http://127.0.0.1:${app.getHttpServer().address().port}/api`;
after(async () => {
  await app.close();
  for (const { s } of [aswo, fintoc, ia]) s.close();
  await rm(carpeta, { recursive: true, force: true });
});

const SITIO = 'https://obras.prueba.cl';

/** Una empresa nueva con su sesión. Lanza si el servidor rechaza algo. */
async function contratista() {
  let cookie = '';
  async function pedir<T>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { cookie, origin: SITIO, ...(cuerpo instanceof FormData ? {} : { 'content-type': 'application/json' }) },
      body: cuerpo instanceof FormData ? cuerpo : cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    cookie ||= r.headers.get('set-cookie')?.split(';')[0] ?? '';
    const texto = await r.text();
    const datos = texto ? JSON.parse(texto) : undefined;
    if (!r.ok) throw new Error(`${metodo} ${ruta}: ${datos?.message}`);
    return datos as T;
  }
  await pedir('POST', '/cuentas', { empresa: 'Capo', nombre: 'Ana', correo: `${randomUUID()}@prueba.cl`, clave: 'una clave larga' });
  await pedir('PUT', '/empresa', { nombre: 'Capo', rut: '76.086.428-5', giro: 'Construcción', direccion: 'Calle 1, Maipú' });

  const conArchivos = (campo: string, archivos: Array<{ nombre: string; datos: Uint8Array | string }>, otros = {}) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(otros)) f.set(k, String(v));
    for (const a of archivos) f.append(campo, new Blob([a.datos as BlobPart]), a.nombre);
    return f;
  };
  const ver = (obra: string) => pedir<VistaObra>('GET', `/obras/${obra}`);
  const leida = async (obra: string) => {
    for (let i = 0; i < 600; i++) {
      const v = await ver(obra);
      if (v.estado === 'error') throw new Error(v.error!);
      if (v.estado === 'lista') return v;
      await new Promise((ok) => setTimeout(ok, 25));
    }
    throw new Error('La lectura no terminó.');
  };

  return {
    pedir,
    ver,
    leida,
    crear: (nombre: string, pdf?: Uint8Array) =>
      pdf
        ? pedir<VistaObra>('POST', '/obras', conArchivos('archivo', [{ nombre: 'eett.pdf', datos: pdf }], { nombre }))
        : pedir<VistaObra>('POST', '/obras', { nombre }),
    subirDocumento: (obra: string, pdf: Uint8Array) =>
      pedir<VistaObra>('POST', `/obras/${obra}/documento`, conArchivos('archivo', [{ nombre: 'eett.pdf', datos: pdf }])),
    subirPlanos: (obra: string) => pedir<VistaObra>('POST', `/obras/${obra}/planos`, conArchivos('archivos', PLANOS)),
    dato: (obra: string, partida: string | null, campo: string, valor: string | number, unidad: string | null = null) =>
      pedir<VistaObra>('PUT', `/obras/${obra}/datos`, { partida, campo, valor, unidad }),

    /** Entrega y pago, recomendación y Empezar: salen los dos pedidos, igual que en la pantalla. */
    async enviar(obra: string, pago: 'contado' | 'credito', despacho = true) {
      const { pedido, lista } = await pedir<VistaObra>('PUT', `/obras/${obra}/pedido`, {
        comuna: 'Maipú',
        despacho,
        calle: 'Los Pajaritos 1234',
        fecha: '2099-01-15',
        pago,
      });
      const { planes } = await pedir<RecomendacionEnvio>('GET', `/envio?comuna=${encodeURIComponent(pedido.comuna!)}&despacho=${despacho}&obra=${obra}&pago=${pago}`);
      assert.deepEqual(planes.map((p) => p.tipo).sort(), ['calzada', 'rapido']);
      const { partidas } = await pedir<VistaCotizaciones>('GET', `/obras/${obra}/cotizaciones`);
      for (const { tipo, horas, proveedores } of planes) {
        const c = await pedir<Cotizacion>('POST', `/obras/${obra}/cotizaciones`, {
          id: randomUUID(),
          partidas: partidas.filter((p) => !p.impedimento).map(({ partida, huella }) => ({ partida, huella })),
          materiales: lista.map(({ clave, cantidad }) => ({ clave, cantidad })),
          proveedores: proveedores.map((p) => p.id),
          nuevos: [],
          direccion: despacho ? `${pedido.calle}, ${pedido.comuna}` : null,
          fecha: pedido.fecha,
          horas,
          notas: null,
          pago,
          tipo,
        });
        assert.equal(c.estado, 'enviada', c.error ?? '');
      }
    },

    /** Compara, aprueba la recomendada y el proveedor acepta y factura. */
    async aprobar(obra: string) {
      const { cotizaciones } = await pedir<VistaCotizaciones>('GET', `/obras/${obra}/cotizaciones`);
      const c = cotizaciones.find((x) => x.tipo === 'rapido')!;
      const { ofertas, recomendacion } = await pedir<Comparacion>('GET', `/cotizaciones/${c.id}/comparacion`);
      const oferta = ofertas.find((o) => o.id === recomendacion!.oferta)!;
      const p = pedidos.get(oferta.id.slice(3))!;
      const otro = [...pedidos.values()].at(p === [...pedidos.values()].at(-1) ? -2 : -1)!;
      await pedir('POST', `/cotizaciones/${c.id}/compra`, { oferta: oferta.id, total: oferta.total });
      // Comprado todo, el pedido gemelo se cancela solo.
      assert.deepEqual([p.cancelado, otro.cancelado], [false, true]);

      const orden = () => pedir<EstadoOrden>('GET', `/cotizaciones/${c.id}/orden`);
      assert.equal((await orden()).estado, 'enviada');
      // Antes de la factura no se paga ni se recibe.
      await assert.rejects(pagar(c.id, oferta.total), /cuando el proveedor sube la factura/);
      await assert.rejects(pedir('POST', `/cotizaciones/${c.id}/recepcion`, { nota: null }), /después de la factura/);
      proveedor.acepta(p);
      assert.equal((await orden()).estado, 'aceptada');
      proveedor.factura(p);
      // El titular no es el proveedor: se avisa. Y si la cuenta cambia entre una vista y otra, también.
      assert.match((await orden()).alertaCuenta!, /a nombre de Inversiones Soto SpA, no de Ferretería Centro/);
      cuenta = '7654321';
      assert.match((await orden()).alertaCuenta!, /terminaba en 4567 y ahora en 4321/);
      cuenta = '1234567';
      return { id: c.id, p, orden, total: oferta.total };
    },
    pagar,
    async recibir(id: string, obra: string) {
      await pedir('POST', `/cotizaciones/${id}/recepcion`, { nota: 'Llegó completo' });
      const [resumen] = (await pedir<Array<{ id: string; compra: string }>>('GET', '/obras')).filter((o) => o.id === obra);
      assert.equal(resumen!.compra, 'recibida');
    },
  };

  function pagar(id: string, monto: number, comprobante?: string) {
    return pedir<{ tipo: string; avisado: boolean }>(
      'POST',
      `/cotizaciones/${id}/pago`,
      conArchivos('archivo', comprobante ? [{ nombre: 'transferencia.pdf', datos: comprobante }] : [], { monto }),
    );
  }
}

const DXF = join(import.meta.dirname, '../../../packages/core/test/planos/B');
const PLANOS = readdirSync(DXF).map((nombre) => ({ nombre, datos: readFileSync(join(DXF, nombre)) }));

const detalle = (que: string) => [
  `Se consulta ${que} según planos de arquitectura y conforme`,
  'a las instrucciones del fabricante. El contratista proveerá todos los materiales.',
];
/** Como vienen escritas: índice, capítulos, subtítulos, secciones administrativas y medidas sueltas. */
const ESPECIFICACION = [
  ['ESPECIFICACIONES TÉCNICAS', 'Obra: Edificio de prueba', 'Comuna de Maipú'],
  ['ÍNDICE', '1. GENERALIDADES .......... 3', '2. OBRA GRUESA .......... 3', '3. TERMINACIONES .......... 4', '3.1 Tabiques .......... 4'],
  [
    '1. GENERALIDADES',
    '1.1 Normas aplicables',
    ...detalle('el cumplimiento de la norma'),
    '1.2 Instalación de faenas',
    ...detalle('una bodega provisoria'),
    '2. OBRA GRUESA',
    'Este capítulo agrupa los trabajos de hormigón del edificio y su refuerzo.',
    '2.1 Hormigones',
    '2.1.1 Hormigón de muros H30',
    ...detalle('hormigón premezclado'),
    '2.5 mm de recubrimiento adicional en zonas húmedas.',
    '2.1.2 Hormigón de losas H30',
    ...detalle('hormigón premezclado'),
  ],
  [
    '3. TERMINACIONES',
    '3.1 Tabiques de volcometal con yeso-cartón',
    ...detalle('tabiquería con lana mineral'),
    '3.2.- Pintura interior: Se aplicarán dos manos de esmalte al agua.',
    ...detalle('esmalte al agua'),
    '4. SEGUROS Y GARANTÍAS',
    '4.1 Boleta de garantía',
    ...detalle('una boleta bancaria'),
  ],
];
const PARTIDAS = ['1.2', '2.1.1', '2.1.2', '3.1', '3.2'];
const codigos = (o: VistaObra) => o.ficha.partidas.map((p) => p.codigo);

const relleno = Array.from({ length: 45 }, () => 'Requisitos de ejecución, control de calidad y seguridad de la obra en general.');
/** La misma, larga: la lee por grupos de partidas en vez de una sola vez. */
const LARGA = [...ESPECIFICACION.slice(0, 3), ...Array.from({ length: 6 }, () => relleno), ...ESPECIFICACION.slice(3)];

test('solo lista de materiales, al contado: de la lista a recibir el pedido', async () => {
  anticipoPct = 0;
  const ana = await contratista();
  const { id: obra } = await ana.crear('Ampliación');
  const linea = (clave: string, nombre: string, cantidad: number) => ({ clave, nombre, unidad: 'un', cantidad, nota: '', referencia: null });
  await ana.pedir('PUT', `/obras/${obra}/lista`, { lineas: [linea('a', 'Cemento 25 kg', 20), linea('b', 'Plancha OSB', 10)] });
  await ana.enviar(obra, 'contado');
  const { id, p, orden, total } = await ana.aprobar(obra);
  assert.equal(total, 35_700);
  assert.deepEqual(p.items.map((i) => [i.name, i.quantity]), [['Cemento 25 kg', 20], ['Plancha OSB', 10]]);

  const antes = await orden();
  assert.deepEqual([antes.porPagar, antes.factura], [{ tipo: 'total', monto: total }, 'F-100']);
  await assert.rejects(ana.pagar(id, total), /comprobante/);
  await assert.rejects(ana.pagar(id, total - 1, 'x'), /monto cambió/);
  await assert.rejects(ana.pedir('POST', `/cotizaciones/${id}/recepcion`, { nota: null }), /después del pago/);
  assert.equal((await ana.pagar(id, total, 'transferencia')).avisado, true);
  assert.equal(await p.comprobantes[0]!.archivo!.text(), 'transferencia');
  // No se paga dos veces, ni mientras el proveedor confirma ni después.
  await assert.rejects(ana.pagar(id, total, 'otra'), /No hay pagos pendientes/);
  proveedor.confirmaPago(p);
  assert.deepEqual([(await orden()).porPagar, (await orden()).pagado], [null, total]);
  await ana.recibir(id, obra);
  assert.equal(p.recibido, true);

  // La conversación cuenta todo lo que hizo en las pantallas, en orden y sin repetir.
  const historial = async () => (await ana.ver(obra)).mensajes.filter((m) => m.hito).map((m) => m.texto);
  const textos = await historial();
  assert.deepEqual(textos.slice(0, 2), [
    'Tu lista tiene 2 materiales: Cemento 25 kg, Plancha OSB.',
    'Tu pedido: despacho en Maipú, para el 15-01-2099, al contado.',
  ]);
  assert.deepEqual(textos.slice(2, 4).sort(), ['Enviaste el pedido rápido a 1 proveedor.', 'Enviaste la compra calzada a 1 proveedor.']);
  assert.deepEqual(textos.slice(4), [
    'Aprobaste la oferta de Ferretería Centro por $35.700 y salió la orden de compra.',
    'Registraste un pago de $35.700 a Ferretería Centro.',
    'Confirmaste que recibiste el pedido de Ferretería Centro.',
  ]);
  // Varios cambios seguidos a la lista son un solo mensaje.
  await ana.pedir('PUT', `/obras/${obra}/lista`, { lineas: [linea('c', 'Clavos', 1)] });
  await ana.pedir('PUT', `/obras/${obra}/lista`, { lineas: [linea('d', 'Arena', 1)] });
  const despues = await historial();
  assert.equal(despues.length, textos.length + 1);
  assert.equal(despues.at(-1), 'Tu lista tiene 4 materiales: Cemento 25 kg, Plancha OSB, Clavos y 1 más.');
});

test('«cancela el pedido» en la conversación pregunta, cancela los dos envíos con el «sí» y deja pedir de nuevo', async () => {
  const ana = await contratista();
  const { id: obra } = await ana.crear('Baño');
  const lineas = [{ clave: 'a', nombre: 'Cemento 25 kg', unidad: 'un', cantidad: 2, nota: '', referencia: null }];
  await ana.pedir('PUT', `/obras/${obra}/lista`, { lineas });
  const di = async (mensaje: string) => (await ana.pedir<VistaObra>('POST', `/obras/${obra}/mensajes`, { mensaje })).mensajes.at(-1)!;
  const estados = async () =>
    (await ana.pedir<VistaCotizaciones>('GET', `/obras/${obra}/cotizaciones`)).cotizaciones.map((c) => c.estado);

  assert.match((await di('cancela el pedido')).texto, /No tienes un pedido enviado/);
  await ana.enviar(obra, 'contado');
  const pregunta = await di('cancela el pedido');
  assert.equal(pregunta.accion, 'confirmar_cancelar');
  assert.match(pregunta.texto, /pedido rápido.*¿Lo cancelo\?/);
  assert.match((await di('no, déjalo')).texto, /no cancelé nada/);
  assert.deepEqual(await estados(), ['enviada', 'enviada']);

  // Se puede cancelar uno solo.
  await di('cancela la compra calzada');
  assert.match((await di('sí')).texto, /cancelé la compra calzada\. Lo demás sigue/);
  assert.deepEqual((await estados()).sort(), ['cancelada', 'enviada']);
  await di('cancela el pedido');
  assert.match((await di('Sí, cancela')).texto, /cancelé el pedido rápido/);
  assert.deepEqual(await estados(), ['cancelada', 'cancelada']);
  assert.deepEqual([...pedidos.values()].slice(-2).map((p) => p.cancelado), [true, true]);
  await ana.enviar(obra, 'contado');
  assert.equal((await estados()).filter((e) => e === 'enviada').length, 2);
});

test('retiro en tienda: la persona elige el día y la ferretería cierra la compra con el código', async () => {
  anticipoPct = 0;
  const ana = await contratista();
  const { id: obra } = await ana.crear('Baño');
  const lineas = [{ clave: 'a', nombre: 'Cemento 25 kg', unidad: 'un', cantidad: 2, nota: '', referencia: null }];
  await ana.pedir('PUT', `/obras/${obra}/lista`, { lineas });
  await ana.enviar(obra, 'contado', false);
  const { id, p, total } = await ana.aprobar(obra);
  const programar = (fecha: string) => ana.pedir<Retiro>('PUT', `/cotizaciones/${id}/retiro`, { fecha });
  await assert.rejects(programar('2099-01-15'), /después del pago/);
  await ana.pagar(id, total, 'transferencia');
  proveedor.confirmaPago(p);

  // La ferretería no tiene sesión: entra con su enlace.
  const token = randomUUID();
  enlaces.set(token, `of-${[...pedidos].find(([, x]) => x === p)![0]}`);
  const tienda = async (ruta: string, cuerpo: object) => {
    const r = await fetch(base + ruta, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) });
    const texto = await r.text();
    return { estado: r.status, datos: texto ? JSON.parse(texto) : null };
  };
  assert.deepEqual((await tienda('/retiro/ver', { token })).datos, { retiro: null });
  await assert.rejects(programar('2020-01-01'), /hoy o un día que venga/);
  const { codigo } = await programar('2099-01-15');
  assert.match(codigo, /^\d{6}$/);
  assert.equal((await programar('2099-01-16')).codigo, codigo);
  // La página de la ferretería sabe el día, no el código.
  assert.deepEqual((await tienda('/retiro/ver', { token })).datos, { retiro: { fecha: '2099-01-16', retirado: null, bloqueado: false } });
  assert.deepEqual((await tienda('/retiro/ver', { token: randomUUID() })).datos, { retiro: null });
  assert.equal((await tienda('/retiro', { token: randomUUID(), codigo })).estado, 404);

  const malo = codigo === '000000' ? '111111' : '000000';
  const intentos = await Promise.all(Array.from({ length: 8 }, () => tienda('/retiro', { token, codigo: malo })));
  assert.equal(intentos.filter((x) => /no corresponde/.test(x.datos.message)).length, 5);
  assert.match((await tienda('/retiro', { token, codigo })).datos.message, /genere otro código/);
  assert.equal((await tienda('/retiro/ver', { token })).datos.retiro.bloqueado, true);
  assert.equal(p.recibido, false);

  const nuevo = await programar('2099-01-16');
  assert.equal(nuevo.intentos, 0);
  assert.equal((await tienda('/retiro', { token, codigo: nuevo.codigo })).estado, 204);
  assert.equal(p.recibido, true);
  assert.equal((await tienda('/retiro', { token, codigo: nuevo.codigo })).estado, 204);
  assert.ok((await tienda('/retiro/ver', { token })).datos.retiro.retirado);
  const [resumen] = await ana.pedir<Array<{ compra: string }>>('GET', '/obras');
  assert.equal(resumen!.compra, 'recibida');
  assert.match((await ana.ver(obra)).mensajes.filter((m) => m.hito).at(-1)!.texto, /validó tu código: el pedido quedó retirado/);
});

test('especificación sin plano, a crédito: lee, cubica una partida, cotiza y confirma', async () => {
  anticipoPct = 0;
  const ana = await contratista();
  const { id: obra } = await ana.crear('Edificio', crearPdf(ESPECIFICACION));
  const leida = await ana.leida(obra);
  // Ni el índice, ni los capítulos, ni los subtítulos, ni lo administrativo, ni "2.5 mm".
  assert.deepEqual(codigos(leida), PARTIDAS);
  assert.deepEqual(leida.analisis!.partidas.map((p) => p.codigo), PARTIDAS);
  assert.deepEqual(leida.analisis!.secciones!.map((s) => s.codigo), ['1', '1.1', '2', '2.1', '3', '4', '4.1']);
  const muros = leida.analisis!.partidas.find((p) => p.codigo === '2.1.1')!;
  assert.deepEqual([muros.capituloTitulo, muros.grupo, muros.paginaInicio], ['OBRA GRUESA', '2.1 Hormigones', 3]);
  assert.equal(leida.analisis!.partidas.at(-1)!.titulo, 'Pintura interior');
  assert.equal(leida.pedido.comuna, 'Maipú');
  assert.equal(leida.planos, null);

  // La IA se saltó la 3.2 y aun así está, con su título. La persona completa lo que falta y aprueba.
  await ana.dato(obra, '3.2', 'materiales', 'Esmalte al agua');
  await ana.dato(obra, '3.2', 'cantidad', 100, 'm²');
  await ana.dato(obra, null, 'fecha_requerida', '2099-01-15');
  const { cubicaciones } = await ana.pedir<VistaObra>('PUT', `/obras/${obra}/materiales`, {
    partida: '3.2',
    materiales: [{ nombre: 'Esmalte al agua', unidad: 'L', rendimiento: 0.1, capas: 2, perdidas: 0.1, envase: 'tineta', contenidoEnvase: 15 }],
  });
  const c = cubicaciones.find((x) => x.partida === '3.2')!;
  assert.equal(c.impedimento, null);
  await ana.pedir('POST', `/obras/${obra}/cubicaciones/aprobacion`, { partida: '3.2', huella: c.huella });
  await ana.enviar(obra, 'credito');
  const { id, p, orden, total } = await ana.aprobar(obra);
  assert.deepEqual(p.items.map((i) => [i.name, i.quantity]), [['Esmalte al agua', 2]]);

  // A crédito no hay página de pago ni comprobante.
  const { porPagar, enLinea } = await orden();
  assert.deepEqual([porPagar, enLinea], [{ tipo: 'total', monto: total }, undefined]);
  await assert.rejects(ana.pedir('POST', `/cotizaciones/${id}/pago-en-linea`, { monto: total }), /no se paga en línea/);
  assert.equal((await ana.pagar(id, total)).avisado, true);
  await ana.recibir(id, obra);
});

test('el plano se puede subir después de la especificación, con anticipo y saldo por Fintoc', async () => {
  anticipoPct = 30;
  const ana = await contratista();
  const { id: obra } = await ana.crear('Edificio', crearPdf(LARGA));
  assert.deepEqual(codigos(await ana.leida(obra)), PARTIDAS);

  const { planos, ficha } = await ana.subirPlanos(obra);
  assert.equal(ficha.partidas.length, PARTIDAS.length);
  assert.deepEqual(
    planos!.cruces.map((c) => [c.partida, c.plano, c.estado]),
    [['2.1.1', 'P-01', 'falta'], ['2.1.2', 'P-02', 'falta'], ['3.1', 'P-05', 'falta'], ['3.2', 'P-08', 'falta']],
  );
  const tabiques = planos!.cruces.find((c) => c.partida === '3.1')!;
  assert.deepEqual([tabiques.cantidad, tabiques.unidad], [860.1, 'm²']);
  const usada = await ana.dato(obra, '3.1', 'cantidad', tabiques.cantidad, tabiques.unidad);
  assert.equal(usada.planos!.cruces.find((c) => c.partida === '3.1')!.estado, 'calza');
  const distinta = await ana.dato(obra, '3.1', 'cantidad', 500, 'm2');
  assert.equal(distinta.planos!.cruces.find((c) => c.partida === '3.1')!.estado, 'difiere');

  const { lista } = await ana.pedir<VistaObra>('POST', `/obras/${obra}/planos/lista`);
  assert.equal(lista.find((l) => l.nombre.startsWith('Placa yeso-cartón'))!.cantidad, 628);
  await ana.enviar(obra, 'contado');
  const { id, p, orden, total } = await ana.aprobar(obra);
  assert.equal(p.items.length, lista.length);

  const enLinea = (monto: number) => ana.pedir<{ url: string }>('POST', `/cotizaciones/${id}/pago-en-linea`, { monto });
  const antes = await orden();
  assert.deepEqual([antes.porPagar, antes.enLinea], [{ tipo: 'anticipo', monto: p.anticipo }, 'disponible']);
  await assert.rejects(enLinea(total), /monto cambió/);
  // Dos toques abren una sola página.
  const [una, dos] = await Promise.all([enLinea(p.anticipo), enLinea(p.anticipo)]);
  assert.equal(una.url, dos.url);
  const sesion = () => sesiones.get([...sesiones.keys()].find((k) => ultima.url.endsWith(k))!)!;
  let ultima = una;
  assert.deepEqual([sesion().amount, sesion().success_url], [p.anticipo, `${SITIO}/obras/${obra}?ver=compra`]);

  // Volver sin pagar no registra nada, y si el pago falla se puede abrir otro.
  assert.equal((await orden()).enLinea, 'abierto');
  assert.equal(p.comprobantes.length, 0);
  sesion().pago = 'failed';
  assert.equal((await orden()).enLinea, 'disponible');
  ultima = await enLinea(p.anticipo);
  assert.notEqual(ultima.url, una.url);
  sesion().pago = 'succeeded';
  const [pagada] = await Promise.all([orden(), orden()]);
  assert.equal(pagada.porPagar, null);
  // Aunque se consulte dos veces a la vez, al proveedor le llega un solo comprobante, y dice que es de prueba.
  const { pagos } = await orden();
  assert.deepEqual(pagos!.map((x) => [x.tipo, x.monto, x.avisado, x.medio]), [['anticipo', p.anticipo, true, 'fintoc_prueba']]);
  assert.equal(p.comprobantes.length, 1);
  const [texto] = await textoDePdf(new Uint8Array(await p.comprobantes[0]!.archivo!.arrayBuffer()));
  assert.match(texto!, /no se transfirió dinero/);

  proveedor.confirmaPago(p);
  const saldo = (await orden()).porPagar!;
  assert.deepEqual(saldo, { tipo: 'saldo', monto: total - p.anticipo });
  await assert.rejects(ana.pedir('POST', `/cotizaciones/${id}/recepcion`, { nota: null }), /después del pago/);
  ultima = await enLinea(saldo.monto);
  sesion().pago = 'succeeded';
  // Cerró la página: el servidor lo confirma solo.
  await app.get(Vigia).revisar();
  assert.equal(p.comprobantes.length, 2);
  proveedor.confirmaPago(p);
  assert.equal((await orden()).pagado, total);
  await ana.recibir(id, obra);
});

test('primero el plano y después la especificación: reconoce lo mismo', async () => {
  const ana = await contratista();
  const { id: obra } = await ana.crear('Edificio');
  assert.deepEqual((await ana.subirPlanos(obra)).planos!.cruces, []);
  await ana.subirDocumento(obra, crearPdf([...LARGA, ['Otra versión']]));
  // Mientras lee la especificación también se puede subir el plano, sin perder ninguna de las dos cosas.
  await ana.subirPlanos(obra);
  const o = await ana.leida(obra);
  assert.deepEqual(codigos(o), PARTIDAS);
  assert.ok(o.mensajes.some((m) => m.texto === 'Leí tu especificación: 5 partidas.'));
  assert.deepEqual(o.planos!.cruces.map((c) => c.partida), ['2.1.1', '2.1.2', '3.1', '3.2']);
});
