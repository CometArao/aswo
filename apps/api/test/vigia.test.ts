/** El agente avisa solo: se simula ASWO y se miran los mensajes que quedan en la conversación. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import type { Comparacion, Compra, EstadoOrden, Oferta, Usuario } from '@aswo/contracts';
import { Agente } from '../src/modules/agente/application/agente.ts';
import type { CotizacionGuardada } from '../src/modules/cotizacion/application/cotizaciones.ts';
import { Vigia } from '../src/modules/cotizacion/application/vigia.ts';
import { CotizacionesSql } from '../src/modules/cotizacion/infrastructure/cotizaciones-sql.ts';
import { CuentasSql } from '../src/modules/cuentas/infrastructure/cuentas-sql.ts';
import { Obras } from '../src/modules/especificacion/application/obras.ts';
import { ObrasSql } from '../src/modules/especificacion/infrastructure/obras-sql.ts';
import { abrirDb } from '../src/shared/db.ts';

const oferta = (o: Partial<Oferta> = {}): Oferta => ({
  id: 'of1',
  proveedor: 'Don Raúl',
  practica: true,
  neto: 1000,
  iva: 190,
  total: 1190,
  faltan: [],
  dias: 0,
  anticipo: null,
  condiciones: null,
  validaHasta: '2099-01-01',
  vigente: true,
  ...o,
});
const ORDEN: EstadoOrden = {
  estado: 'enviada',
  motivo: null,
  factura: null,
  porPagar: null,
  pagado: 0,
  banco: [],
  entrega: null,
};
const MANANA = new Date(Date.now() + 86_400_000).toISOString();
const AYER = new Date(Date.now() - 86_400_000).toISOString();

/** Cada prueba parte con su propia base vacía, en memoria. */
async function escena(t: TestContext) {
  const db = await abrirDb();
  t.after(() => db.cerrar());
  const repo = new CotizacionesSql(db);
  const sinIa = new Agente({ completar: () => Promise.reject(new Error()) });
  const obras = new Obras(new ObrasSql(db), sinIa, async () => [], { buscar: () => Promise.reject(new Error()) });
  const id = randomUUID();
  const ana: Usuario = {
    id,
    nombre: 'Ana',
    correo: `${id}@prueba.cl`,
    rol: 'dueno',
    empresa: { id: randomUUID(), nombre: 'Capo', rut: null, giro: null, direccion: null },
  };
  await new CuentasSql(db).crearEmpresa(ana, 'sin-clave');
  const obra = (await obras.crear(ana, 'Baño')).id;

  const cuadros = new Map<string, Pick<Comparacion, 'ofertas' | 'pendientes'>>();
  const estado = { orden: ORDEN };
  const aswo = {
    comparar: async (a: string) => ({ ...cuadros.get(a)!, items: [], masBarata: null, masRapida: null, ahorro: null }),
    estadoOrden: async () => estado.orden,
  };
  const nueva = async (tipo: 'rapido' | 'calzada') => {
    const c: CotizacionGuardada = {
      id: randomUUID(),
      empresaId: ana.empresa.id,
      obraId: obra,
      nombre: 'Baño',
      aswoId: null,
      estado: 'enviando',
      error: null,
      creada: new Date().toISOString(),
      creadaPor: 'Ana',
      items: [],
      proveedores: [],
      direccion: null,
      fecha: null,
      pago: 'contado',
      tipo,
      compra: null,
      cancelada: null,
    };
    const aswoId = randomUUID();
    await repo.crear(c);
    await repo.terminar(c.id, { aswoId, proveedores: [] });
    cuadros.set(aswoId, { ofertas: [], pendientes: [{ proveedor: 'Norte', vence: MANANA, vista: false }] });
    return { id: c.id, aswoId };
  };
  const vigia = (avisar = obras.avisar.bind(obras)) => new Vigia(repo, aswo, avisar);
  const avisos = async () => (await obras.ver(ana, obra)).mensajes.filter((m) => m.avisado);
  const enInicio = async () => (await obras.listar(ana)).find((o) => o.id === obra)!.aviso;
  return { db, repo, cuadros, estado, nueva, vigia, avisos, enInicio };
}

test('avisa una sola vez cuando responde un proveedor y dice cuál conviene', async (t) => {
  const e = await escena(t);
  const rapido = await e.nueva('rapido');
  const calzada = await e.nueva('calzada');
  await e.vigia().revisar();
  assert.equal((await e.avisos()).length, 0);

  const pendientes = [{ proveedor: 'Norte', vence: MANANA, vista: false }];
  e.cuadros.set(rapido.aswoId, { ofertas: [oferta()], pendientes });
  // Con dos servidores a la vez, avisa uno.
  await Promise.all([e.vigia().revisar(), e.vigia().revisar()]);
  await e.vigia().revisar();
  const [primero, ...mas] = await e.avisos();
  assert.equal(mas.length, 0);
  assert.equal(primero!.panel, 'ofertas');
  assert.match(
    primero!.texto,
    /Don Raúl respondió: \$1\.190 con IVA\. Tiene todos los materiales\. Entrega el mismo día\.\nEs la única/,
  );
  assert.match((await e.enInicio())!, /Don Raúl/);

  const sur = oferta({ id: 'of2', proveedor: 'Sur', total: 900, faltan: ['OSB'] });
  e.cuadros.set(calzada.aswoId, { ofertas: [sur], pendientes: [] });
  await e.vigia().revisar();
  assert.match(
    (await e.avisos()).at(-1)!.texto,
    /Sur respondió: \$900.*No tiene: OSB\..*\nTe recomiendo Don Raúl por \$1\.190\. Falta 1 respuesta\./,
  );

  e.cuadros.set(rapido.aswoId, { ofertas: [oferta({ total: 800 })], pendientes: [] });
  await e.vigia().revisar();
  assert.match((await e.avisos()).at(-1)!.texto, /Don Raúl cambió su oferta: \$800/);
});

test('avisa si nadie cotizó a tiempo', async (t) => {
  const e = await escena(t);
  const { aswoId } = await e.nueva('rapido');
  e.cuadros.set(aswoId, { ofertas: [], pendientes: [{ proveedor: 'Norte', vence: AYER, vista: false }] });
  await e.vigia().revisar();
  await e.vigia().revisar();
  const avisos = await e.avisos();
  assert.deepEqual([avisos.length, avisos[0]!.panel], [1, 'pedido']);
  assert.match(avisos[0]!.texto, /Nadie cotizó el pedido rápido/);
});

test('sigue la compra: aceptación, factura, pago y entrega', async (t) => {
  const e = await escena(t);
  const { id: cotizacion } = await e.nueva('rapido');
  const compra: Compra = {
    id: randomUUID(),
    oferta: oferta(),
    items: [],
    aprobadaPor: 'Ana',
    fecha: new Date().toISOString(),
    enviada: null,
    pagos: [],
    recibida: null,
  };
  await e.repo.comprar(cotizacion, compra);
  await e.repo.marcarEnviada(compra.id, compra.fecha);
  const ultimo = async (orden: Partial<EstadoOrden>) => {
    e.estado.orden = { ...e.estado.orden, ...orden };
    await e.vigia().revisar();
    return (await e.avisos()).at(-1)?.texto ?? '';
  };
  // Mientras espera la aceptación o la factura, la ronda pide volver a mirar pronto.
  assert.equal(await e.vigia().revisar(), true);
  assert.equal(await ultimo({}), '');
  assert.match(await ultimo({ estado: 'aceptada' }), /aceptó la orden/);
  assert.equal(await e.vigia().revisar(), true);
  assert.match(
    await ultimo({ factura: 'F-1', porPagar: { tipo: 'total', monto: 1190 } }),
    /factura F-1\. Toca pagar \$1\.190/,
  );
  assert.match(await ultimo({ porPagar: null, pagado: 1190 }), /^Don Raúl confirmó que recibió \$1\.190\.$/);
  assert.match(await ultimo({ entrega: [{ nombre: 'Listo para retiro', fecha: AYER, nota: null }] }), /listo para retiro/);
  assert.equal((await e.avisos()).length, 4);
  // Con la factura ya no hay nada urgente que esperar.
  assert.equal(await e.vigia().revisar(), false);
});

test('de lo anterior a los avisos no cuenta lo que ya pasó, y si no pudo escribir lo intenta de nuevo', async (t) => {
  const e = await escena(t);
  const { id: cotizacion, aswoId } = await e.nueva('rapido');
  await e.db.sql('update cotizaciones set avisos = null where id = $1', [cotizacion]);
  e.cuadros.set(aswoId, { ofertas: [oferta()], pendientes: [] });
  await e.vigia().revisar();
  await e.vigia().revisar();
  assert.equal((await e.avisos()).length, 0);

  e.cuadros.set(aswoId, { ofertas: [oferta({ total: 700 })], pendientes: [] });
  await e.vigia(() => Promise.reject(new Error('sin base'))).revisar();
  assert.equal((await e.avisos()).length, 0);
  await e.vigia().revisar();
  assert.equal((await e.avisos()).length, 1);
});
