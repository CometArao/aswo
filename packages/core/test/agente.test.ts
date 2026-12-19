import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cubicar, cubicarConsumo, optimizar, puede, vistaObra, vistaProveedor,
  type Caso, type Cotizacion, type ItemCubicado,
} from '../src/index.ts';
import { condiciones, cotizaciones, especificacion, fichas, tarifaFlete } from '../demo/datos.ts';

const item = (fichaId: string, envases: number): ItemCubicado => ({
  fichaId, producto: fichaId, capas: [], unidad: 'u', envase: 'u', cantidadPlano: envases,
  margen: 0, cantidadConMargen: envases, envasesPlano: envases, envases, explicacion: '', fuentes: [],
});

/** precios: ítem → [precio, disponibles] */
const cot = (
  id: string,
  precios: Record<string, [number, number]>,
  extra: Partial<Cotizacion> = {},
): Cotizacion => ({
  proveedorId: id, proveedor: id, distanciaKm: 0, incluyeIva: false, flete: 0, plazoDias: 1,
  validaHasta: '2027-01-30', anticipo: 0, sujetaAAlza: false,
  items: Object.entries(precios).map(([fichaId, [precioEnvase, envasesDisponibles]]) => ({
    fichaId, precioEnvase, envasesDisponibles,
  })),
  ...extra,
});

const calcular = (items: ItemCubicado[], cots: Cotizacion[]) =>
  optimizar(items, cots, condiciones, tarifaFlete);
const codigos = (a: Array<{ codigo: string }>) => a.map((x) => x.codigo);

test('cubica cada material con margen y redondea al envase', () => {
  const { items, completa } = cubicar(especificacion, fichas);
  const envases = Object.fromEntries(items.map((i) => [i.fichaId, i.envases]));
  assert.deepEqual(envases, { adhesivo: 43, plancha: 260, malla: 3, grano: 14 });
  assert.equal(completa, true);
});

test('no compra un envase extra por error de punto flotante', () => {
  assert.ok(100 * 1.1 > 110); // el error que se quiere evitar
  const conEnvaseDe11 = fichas.map((f) => (f.id === 'malla' ? { ...f, contenidoEnvase: 11 } : f));
  const { items } = cubicar({ ...especificacion, superficieM2: 100 }, conEnvaseDe11);
  assert.equal(items.find((i) => i.fichaId === 'malla')?.envases, 10);
});

test('pregunta lo que falta en vez de inventarlo', () => {
  const sinSuperficie = cubicar({ ...especificacion, superficieM2: null }, fichas);
  assert.deepEqual(codigos(sinSuperficie.alertas), ['falta_superficie']);
  const capas = especificacion.capas.filter((c) => c.capa !== 'malla');
  const sinMalla = cubicar({ ...especificacion, capas }, fichas);
  assert.ok(codigos(sinMalla.alertas).includes('falta_capa'));
  assert.equal(sinMalla.completa, false);
  const sinFicha = cubicar(especificacion, fichas.slice(0, 3));
  assert.ok(codigos(sinFicha.alertas).includes('falta_ficha'));
});

test('detecta que el espesor de la ficha no cumple la especificación', () => {
  const delgada = fichas.map((f) => (f.id === 'plancha' ? { ...f, espesorMm: 30 } : f));
  const r = cubicar(especificacion, delgada);
  assert.ok(codigos(r.alertas).includes('espesor_distinto'));
  assert.equal(r.completa, false);
});

test('el margen supuesto se avisa y la corrección del contratista manda', () => {
  assert.ok(codigos(cubicar(especificacion, fichas).alertas).includes('margen_supuesto'));
  const r = cubicar(especificacion, fichas, { grano: 0 });
  assert.equal(r.items.find((i) => i.fichaId === 'grano')?.envases, 12);
  assert.ok(!codigos(r.alertas).includes('margen_supuesto'));
  assert.throws(() => cubicar(especificacion, fichas, { grano: -1 }), RangeError);
});

test('no divide el pedido si el flete se come el ahorro', () => {
  const items = [item('a', 1), item('b', 1)];
  const x = cot('x', { a: [100, 9], b: [100, 9] }, { flete: 10 });
  const caro = calcular(items, [x, cot('y', { b: [80, 9] }, { flete: 50 })]);
  assert.deepEqual(caro.plan.compras.map((c) => c.proveedorId), ['x']);
  const barato = calcular(items, [x, cot('y', { b: [80, 9] }, { flete: 5 })]);
  assert.equal(barato.plan.total, 195);
  assert.equal(barato.ahorro?.monto, 15);
});

test('coincide con una búsqueda por fuerza bruta en 200 casos', () => {
  let semilla = 7;
  const azar = (n: number) => (semilla = (semilla * 48271) % 2147483647) % n;
  for (let k = 0; k < 200; k += 1) {
    const items = [item('a', 1 + azar(3)), item('b', 1 + azar(3))];
    const cots = ['x', 'y', 'z'].map((id) =>
      cot(id, { a: [1 + azar(50), azar(5)], b: [1 + azar(50), azar(5)] }, { flete: azar(60) }),
    );
    const unidades = items.flatMap((i) => Array<string>(i.envases).fill(i.fichaId));
    let mejor: [number, number] = [Infinity, Infinity];

    const evaluar = (elegidos: number[]) => {
      let costo = 0;
      let falta = 0;
      const uso: Record<string, number> = {};
      elegidos.forEach((p, u) => {
        if (p < 0) { falta += 1; return; }
        const o = cots[p]!.items.find((i) => i.fichaId === unidades[u])!;
        const clave = `${p}${unidades[u]}`;
        uso[clave] = (uso[clave] ?? 0) + 1;
        costo += uso[clave]! > o.envasesDisponibles ? Infinity : o.precioEnvase;
      });
      for (const p of new Set(elegidos.filter((e) => e >= 0))) costo += cots[p]!.flete!;
      if (costo === Infinity) return;
      if (falta < mejor[0] || (falta === mejor[0] && costo < mejor[1])) mejor = [falta, costo];
    };
    // Cada envase va a un proveedor o a ninguno: se prueban todas las formas.
    const probar = (elegidos: number[]) => {
      if (elegidos.length === unidades.length) evaluar(elegidos);
      else for (let p = -1; p < 3; p += 1) probar([...elegidos, p]);
    };
    probar([]);

    const { plan } = calcular(items, cots);
    const falta = plan.faltantes.reduce((t, f) => t + f.envases, 0);
    assert.deepEqual([falta, plan.total], mejor, `caso ${k}`);
  }
});

test('compara precios netos aunque una cotización incluya IVA', () => {
  const r = calcular([item('a', 1)], [
    cot('con', { a: [1190, 1] }, { incluyeIva: true }),
    cot('sin', { a: [1100, 1] }),
  ]);
  assert.equal(r.plan.compras[0]?.proveedorId, 'con');
  assert.equal(Math.round(r.plan.total), 1000);
});

test('excluye ofertas vencidas, tardías y sustitutos sin aprobar', () => {
  const sustituto = cot('s', {}, {
    items: [{ fichaId: 'a', precioEnvase: 1, envasesDisponibles: 9, sustituto: { producto: 'otro', aprobado: false } }],
  });
  const r = calcular([item('a', 1)], [
    cot('vencida', { a: [1, 9] }, { validaHasta: '2026-12-17' }),
    cot('tarde', { a: [1, 9] }, { plazoDias: 30 }),
    sustituto,
    cot('ok', { a: [50, 9] }),
  ]);
  assert.deepEqual(r.plan.compras.map((c) => c.proveedorId), ['ok']);
  assert.deepEqual(codigos(r.alertas), ['vencida', 'plazo_excedido', 'sustituto_sin_aprobar']);
});

test('no promete ahorro si nadie puede entregar todo', () => {
  const r = calcular([item('a', 5)], [cot('x', { a: [10, 2] })]);
  assert.equal(r.ahorro, null);
  assert.ok(codigos(r.alertas).includes('sin_oferta'));
});

test('cada parte ve solo lo suyo, según quién compra', () => {
  const { items, alertas } = cubicar(especificacion, fichas);
  const caso: Caso = {
    obra: 'Obra', direccion: 'Calle 123', comuna: 'Maipú', modo: 'contratista_independiente',
    items, alertasCubicacion: alertas, cotizaciones, resultado: calcular(items, cotizaciones),
  };
  const proveedor = JSON.stringify(vistaProveedor(caso, 'p1'));
  assert.ok(proveedor.includes('Proveedor Norte'));
  assert.ok(!proveedor.includes('Proveedor Sur') && !proveedor.includes('Calle 123'));
  assert.equal(vistaObra(caso, 'constructora').compra, null);
  assert.ok(!JSON.stringify(vistaObra(caso, 'constructora')).includes('Proveedor'));

  const compraConstructora: Caso = { ...caso, modo: 'constructora_compra' };
  assert.equal(vistaObra(compraConstructora, 'contratista').compra, null);
  assert.equal(puede('contratista', 'aprobar_compra', 'constructora_compra'), false);
  assert.equal(puede('constructora', 'aprobar_compra', 'constructora_compra'), true);
  assert.equal(puede('contratista', 'corregir_cubicacion', 'constructora_compra'), true);
});

test('cubica cualquier material con capas, pérdidas y envase', () => {
  const osb = { unidad: 'm²', rendimiento: 1, capas: 2, perdidas: 0.1, envase: 'plancha', contenidoEnvase: 2.9768 };
  const r = cubicarConsumo({ cantidad: 640, unidad: 'm²' }, osb);
  assert.equal(r.envases, 473); // 1.408 / 2,9768 = 472,99
  assert.equal(r.explicacion, '640 m² × 1 m²/m² × 2 capas + 10 % de pérdidas = 1.408 m²');
  // 100 × 1,1 da 110,00000000000001: no debe sumar un envase.
  assert.equal(cubicarConsumo({ cantidad: 100, unidad: 'm²' }, { ...osb, capas: 1, contenidoEnvase: 11 }).envases, 10);
  assert.throws(() => cubicarConsumo({ cantidad: 0, unidad: 'm²' }, osb), RangeError);
});
