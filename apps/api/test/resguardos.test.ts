/** Los casos que más daño harían: un precio mal escrito, una cuenta cambiada, un proveedor que no cumple y un cero de más. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { cantidadRara, mejorOferta, type Comparacion, type Compra, type EstadoOrden, type Oferta } from '@aswo/contracts';
import { alertaCuenta } from '../src/modules/cotizacion/domain/cuenta.ts';
import { consejo, hechosDeCompra, hechosDeOfertas } from '../src/modules/cotizacion/domain/novedades.ts';
import { evaluar, segundaOferta } from '../src/modules/cotizacion/domain/recomendar.ts';
import { AswoPartner } from '../src/modules/cotizacion/infrastructure/aswo-partner.ts';

const HOY = '2026-12-19';
const oferta = (id: string, total: number, o: Partial<Oferta> = {}): Oferta => ({
  id,
  proveedor: id,
  practica: true,
  neto: total / 1.19,
  iva: total - total / 1.19,
  total,
  faltan: [],
  dias: 2,
  anticipo: null,
  condiciones: null,
  validaHasta: '2099-01-01',
  vigente: true,
  ...o,
});
/** Cada oferta, con su precio neto por saco de cemento. */
const cuadro = (ofertas: Array<[Oferta, number]>): Omit<Comparacion, 'recomendacion'> => ({
  ofertas: ofertas.map(([o]) => o),
  pendientes: [],
  items: [
    {
      nombre: 'Cemento',
      cantidad: 100,
      unidad: 'saco',
      precios: ofertas.map(([o, precio]) => ({ oferta: o.id, precio, alternativa: null })),
    },
  ],
  masBarata: ofertas.reduce((a, b) => (b[0].total < a[0].total ? b : a))[0].id,
  masRapida: null,
  ahorro: 1,
});
const pedido = (referencia: number | null = null) => ({
  fecha: null,
  items: [{ partida: null, nombre: 'Cemento', unidad: 'saco', cantidad: 100, nota: '', referencia }],
});

test('una oferta con un cero menos no se recomienda y se explica por qué', () => {
  const c = evaluar(cuadro([[oferta('Norte', 59_500), 500], [oferta('Centro', 595_000), 5_000], [oferta('Sur', 620_000), 5_200]]), pedido(), HOY);
  assert.match(c.ofertas[0]!.sospecha!, /\$500 por Cemento y los demás cerca de \$5\.100/);
  assert.deepEqual([c.recomendacion!.oferta, c.masBarata, c.ahorro], ['Centro', null, null]);
  assert.ok(c.recomendacion!.avisos.some((a) => /No recomiendo Norte/.test(a)));
  const envio = [{ cotizacion: { id: 'c', tipo: 'rapido' as const }, comparacion: c, avisados: [] }];
  assert.match(hechosDeOfertas(envio, HOY, 0)[0]!.texto, /Puede ser un error/);
  assert.match(consejo(envio)!, /Te recomiendo Centro/);
});

test('un buen precio no es una alerta', () => {
  const c = evaluar(cuadro([[oferta('Norte', 420_000), 3_530], [oferta('Centro', 595_000), 5_000]]), pedido(6_000), HOY);
  assert.ok(c.ofertas.every((o) => !o.sospecha));
  assert.deepEqual([c.recomendacion!.oferta, c.masBarata], ['Norte', 'Norte']);
});

test('si hay una sola oferta, se compara con el precio de tienda', () => {
  const una = (precio: number, referencia: number | null) =>
    evaluar(cuadro([[oferta('Norte', precio * 119), precio]]), pedido(referencia), HOY);
  const rara = una(500, 5_950);
  assert.match(rara.ofertas[0]!.sospecha!, /en tiendas cuesta cerca de \$5\.000/);
  // Es la única: se muestra, pero pidiendo llamar antes.
  assert.match(rara.recomendacion!.avisos[0]!, /Llámalo antes de aprobar/);
  assert.match(consejo([{ comparacion: rara }])!, /No apruebes todavía/);
  assert.match(una(50_000, 5_950).ofertas[0]!.sospecha!, /\$50\.000/);
  assert.equal(una(500, null).ofertas[0]!.sospecha, undefined);
  // Entre los dos pedidos, gana la creíble aunque cueste más.
  assert.equal(mejorOferta([rara, evaluar(cuadro([[oferta('Sur', 600_000), 5_040]]), pedido(), HOY)])!.oferta.id, 'Sur');
});

const cuenta = (titular: string, numero = '123456', rut = '76.086.428-5') => [
  { nombre: 'Titular', valor: titular },
  { nombre: 'Número de cuenta', valor: numero },
  { nombre: 'RUT', valor: rut },
];

test('avisa si la cuenta no es del proveedor o si cambió', () => {
  const quien = 'Ferretería Don Raúl (Demo)';
  assert.equal(alertaCuenta([], quien, []), null);
  assert.equal(alertaCuenta(cuenta('COMERCIAL RAUL Y CIA. LTDA.'), quien, []), null);
  assert.match(alertaCuenta(cuenta('Pedro Soto'), quien, [])!, /a nombre de Pedro Soto, no de/);
  // Que los dos digan "Ferretería" no los hace la misma empresa.
  assert.match(alertaCuenta(cuenta('Ferretería Soto SpA'), quien, [])!, /no de/);
  assert.match(alertaCuenta(cuenta('Raúl', '1', '11.111.111-2'), quien, [])!, /RUT de la cuenta no es válido/);
  assert.match(alertaCuenta(cuenta('Raúl', '999888'), quien, [cuenta('Raúl')])!, /terminaba en 3456 y ahora en 9888/);
  assert.equal(alertaCuenta(cuenta('Raúl', '00-123456'), quien, [cuenta('Raúl')]), null);
});

test('la segunda oferta queda a mano y se ofrece cuando el proveedor falla', () => {
  const propia = evaluar(cuadro([[oferta('Norte', 500_000), 4_200], [oferta('Centro', 595_000), 5_000]]), pedido(), HOY);
  const otra = evaluar(cuadro([[oferta('Sur', 550_000), 4_600]]), pedido(), HOY);
  const elegida = propia.ofertas[0]!;
  const respaldo = segundaOferta([propia, otra], elegida, null, HOY);
  assert.deepEqual(respaldo, { proveedor: 'Centro', total: 595_000, dias: 2, disponible: true });
  const sola = evaluar(cuadro([[elegida, 4_200]]), pedido(), HOY);
  assert.deepEqual([segundaOferta([sola, otra], elegida, null, HOY)!.disponible, segundaOferta([sola], elegida, null, HOY)], [false, null]);

  const orden: EstadoOrden = { estado: 'aceptada', motivo: null, factura: 'F-1', porPagar: null, pagado: 0, banco: [], entrega: [] };
  const compra: Compra = { id: 'k', oferta: elegida, items: [], aprobadaPor: 'Ana', fecha: HOY, enviada: `${HOY}T12:00:00Z`, pagos: [], recibida: null, respaldo };
  const textos = (fecha: string | null, o: Partial<EstadoOrden> = {}, ahora = Date.parse(compra.enviada!)) =>
    hechosDeCompra({ id: 'c', fecha, pago: 'contado', compra }, { ...orden, ...o }, HOY, ahora).map((h) => h.texto).join('\n');
  assert.match(textos('2026-12-20'), /para mañana y Norte todavía no informa la entrega.*Centro por \$595\.000/);
  assert.match(textos('2026-12-18'), /era para el 18-12-2026.*segunda opción era Centro/);
  assert.doesNotMatch(textos('2026-12-25'), /Llámalo/);
  assert.doesNotMatch(textos('2026-12-20', { entrega: [{ nombre: 'Despachado', fecha: HOY, nota: null }] }), /Llámalo/);
  const enviada = { estado: 'enviada' as const, factura: null };
  assert.equal(textos(null, enviada), '');
  assert.match(textos(null, enviada, Date.parse(compra.enviada!) + 25 * 3_600_000), /más de un día sin aceptar/);
  assert.match(
    textos(null, { porPagar: { tipo: 'total', monto: 1 }, alertaCuenta: 'La cuenta de Norte cambió.' }),
    /cambió\. No transfieras sin llamar antes a Norte/,
  );
});

test('avisa las cantidades fuera de lo normal, sin molestar con las normales', () => {
  const rara = (cantidad: number, unidad: string, nombre = 'Cemento', referencia: number | null = null) =>
    cantidadRara({ nombre, unidad, cantidad, referencia });
  assert.match(rara(2_000, 'sacos')!, /2\.000 sacos es mucho/);
  assert.match(rara(300, 'm³', 'Hormigón')!, /es mucho/);
  assert.match(rara(2.5, 'plancha')!, /no es una cantidad entera/);
  assert.match(rara(400, 'saco', 'Cemento', 50_000)!, /Son cerca de \$20\.000\.000/);
  for (const normal of [rara(200, 'sacos'), rara(10_000, 'un', 'Tornillo drywall'), rara(12.5, 'm³'), rara(3, 'juego')]) {
    assert.equal(normal, null);
  }
});

test('si ASWO se cae, repite la consulta una vez, pero nunca un envío', async (t) => {
  const llamadas: string[] = [];
  let caidas = 1;
  const s = createServer((q, r) => {
    llamadas.push(q.method!);
    q.resume();
    r.writeHead(caidas-- > 0 ? 503 : 200, { 'content-type': 'application/json' }).end('{"data":{"sandbox_only":true}}');
  }).listen(0, '127.0.0.1');
  t.after(() => s.close());
  await new Promise((ok) => s.once('listening', ok));
  const aswo = new AswoPartner({ clave: 'x', url: `http://127.0.0.1:${(s.address() as AddressInfo).port}` });
  assert.equal(await aswo.soloPractica(), true);
  caidas = 9;
  await assert.rejects(aswo.soloPractica(), /Lo que ya enviaste sigue en pie/);
  llamadas.length = 0;
  await assert.rejects(aswo.cancelar('x'));
  assert.deepEqual(llamadas, ['POST']);
});
