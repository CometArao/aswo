import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consumoDe, baseDe } from '@aswo/core';
import { pideObraCompleta, type Ficha, type VistaLicitacion } from '@aswo/contracts';
import type { ModeloIA } from '../src/modules/agente/application/modelo-ia.ts';
import { aplicarItemizado, capitulosDe, leerItemizado, reaplicarItemizado } from '../src/modules/especificacion/domain/itemizado.ts';
import { fichaVacia } from '../src/modules/especificacion/domain/ficha.ts';
import { sinObraCompleta } from '../src/modules/especificacion/domain/licitacion.ts';
import { armar } from './apoyo.ts';

const sinIa = { completar: () => { throw new Error('Sin IA.'); } } as unknown as ModeloIA;

/** Itemizado oficial con la cantidad en blanco. Datos inventados. */
const HOJA = {
  nombre: 'Hoja1',
  filas: [
    ['ITEM', 'PARTIDA', 'UNIDAD', 'CANTIDAD', 'PRECIO', 'TOTAL'],
    ['1.0', 'OBRAS PRELIMINARES', null, null, null, null],
    ['1.1', 'Instalación de faena', 'mes', null, null, null],
    ['2.0', 'SSHH ', null, null, null, null],
    ['2.1', 'Terminaciones', null, null, null, null],
    ['2.1.1', 'Retiro de piso', 'm2', null, null, null],
    ['2.1.2', 'Revestimiento de piso antideslizante ', 'm2', null, null, null],
    ['2.1.3', 'Pintura de cielo', 'm2', null, null, null],
    ['2.1.4', 'Cerámica muro', 'm2', null, null, null],
    ['2.1.5', 'Llaves lavamanos', 'un', null, null, null],
    ['2.1.6', 'Preparación de piso', 'm2', null, null, null],
    ['3.0', 'CAMARINES', null, null, null, null],
    ['3.1', 'Revestimiento de piso antideslizante', 'm2', null, null, null],
    ['4.0', 'BAÑO FUNCIONARIOS', null, null, null, null],
    ['4.1', 'Revestimiento de piso antideslizante', 'm2', null, null, null],
    ['7.1', 'Aseo de obra', 'Gastos Generales', null, null, null],
    ['Subtotal', null, null, null, null, null],
  ],
};

const rotulo = (texto: string, formato = '\\pxqc;{\\fArial|b0;') => ['0', 'MTEXT', '8', 'TEXTOS', '1', `${formato}${texto}}`, '10', '1', '20', '1'];
const DXF = [
  '0', 'SECTION', '2', 'ENTITIES',
  ...rotulo('BAÑO \\PALUMNAS \\P40,5 m2'),
  ...rotulo('BAÑO \\PALUMNOS \\P40,5 m2'),
  ...rotulo('BAÑO \\PALUMNOS \\P40,5 m2'),
  ...rotulo('CAMARÍN \\PALUMNAS \\P20 m2'),
  ...rotulo('CAMARIN \\PALUMNAS \\P20 m2'),
  ...rotulo('BAÑO \\PFUNCIONARIAS \\P5,25 m2'),
  ...rotulo('COCINA \\P9 m2'),
  ...rotulo('ESCALA 1:50'),
  '0', 'ENDSEC', '0', 'EOF',
].join('\n');

const licitacion = {
  codigo: '7-7-LE26',
  nombre: 'RENOVACIÓN DE BAÑOS Y CAMARINES ESCUELA LOS AROMOS',
  descripcion: 'Renovación de baños',
  estado: 'Publicada',
  cierre: '2099-12-14T18:30:00.000Z',
  organismo: 'Municipalidad de Prueba', comuna: 'Paine', region: null, direccion: 'Calle Uno 1',
  items: [{ descripcion: 'Servicios de construcción de obras civiles', cantidad: 1, unidad: 'Unidad', categoria: null, detalle: 'RENOVACIÓN DE BAÑOS Y CAMARINES ESCUELA LOS AROMOS' }],
  documentos: { administrativos: [], tecnicos: [], economicos: [], contratar: [] },
} as unknown as VistaLicitacion;

test('una licitación de un solo ítem global no se confunde con una partida ni con un material', async () => {
  assert.ok(pideObraCompleta(licitacion));
  const cemento = { descripcion: 'Cemento', cantidad: 1, unidad: 'Saco', categoria: null, detalle: 'Cemento 25 kg' };
  assert.ok(!pideObraCompleta({ nombre: 'COMPRA DE CEMENTO PARA BODEGA', items: [cemento] }));
  assert.ok(!pideObraCompleta({ ...licitacion, items: [...licitacion.items, cemento] }));

  const obras = await armar(sinIa, async () => []);
  const { id } = await obras.crearSinDocumento();
  const v = await obras.vincularLicitacion(id, licitacion, true);
  assert.equal(v.ficha.partidas.length, 0);
  assert.equal(v.avance.listaPara, null, 'sin partidas no dice «Datos completos»');
  await assert.rejects(obras.licitacionALista(id), /obra completa en un solo ítem/);

  // Las obras guardadas antes pierden la partida falsa; lo que confirmó una persona queda.
  const origen = { tipo: 'licitacion' as const, codigo: '7-7-LE26', item: 1, cita: 'x' };
  const base = aplicarItemizado(fichaVacia(), leerItemizado([HOJA]), 'x.xlsx', '').ficha.partidas[0]!;
  const falsa = { ...base, datos: { ...base.datos, cantidad: { estado: 'leido' as const, valor: 1, unidad: 'un', origen } } };
  const ficha: Ficha = { ...fichaVacia(), partidas: [falsa, base] };
  assert.deepEqual(sinObraCompleta(ficha, licitacion).partidas, [base]);
  assert.equal(sinObraCompleta(ficha, null), ficha);
});

test('del itemizado en blanco y las superficies del plano a la lista de materiales', async () => {
  const obras = await armar(sinIa, async () => []);
  const { id } = await obras.crearSinDocumento();
  await obras.vincularLicitacion(id, licitacion, true);
  const conItemizado = await obras.subirItemizado(id, 'itemizado.xlsx', [HOJA]);
  assert.equal(conItemizado.itemizado!.creadas, 10);
  assert.deepEqual(conItemizado.itemizado!.capitulos, { 1: 'OBRAS PRELIMINARES', 2: 'SSHH', 3: 'CAMARINES', 4: 'BAÑO FUNCIONARIOS' });
  assert.ok(conItemizado.itemizado!.asignadas.every((a) => a.resultado === 'sin_cantidad'));
  assert.equal(conItemizado.itemizado!.asignadas.find((a) => a.partida === '2.1.2')!.item.unidad, 'm²');

  const conPlano = await obras.subirPlanos(id, [{ nombre: 'planta.dwg', texto: DXF }]);
  assert.equal(conPlano.planos!.recintos!.length, 5, 'cada recinto una vez, aunque se repita o cambie la tilde');
  assert.deepEqual(
    conPlano.planos!.cruces.map((c) => [c.partida, c.cantidad, c.estado]),
    [['2.1.1', 81, 'falta'], ['2.1.2', 81, 'falta'], ['2.1.3', 81, 'falta'], ['2.1.6', 81, 'falta'], ['3.1', 20, 'falta'], ['4.1', 5.25, 'falta']],
  );
  // Lo que ya escribió la persona no se pisa.
  await obras.guardarDato(id, { partida: '4.1', campo: 'cantidad', valor: 6, unidad: 'm²' });
  const usada = await obras.usarCantidadesDePlano(id);
  const cantidad = (c: string) => usada.ficha.partidas.find((p) => p.codigo === c)!.datos.cantidad;
  assert.ok('valor' in cantidad('2.1.2') && 'valor' in cantidad('4.1'));
  assert.deepEqual(['2.1.2', '4.1'].map((c) => (cantidad(c) as { valor: number }).valor), [81, 6]);

  const material = (partida: string, valor: string, campo: 'materiales' | 'accesorios' | 'ejecucion' = 'materiales') =>
    obras.guardarDato(id, { partida, campo, valor, unidad: null });
  for (const p of ['2.1.2', '3.1']) {
    await material(p, 'Cerámica antideslizante 45x45 tipo Alfa o similar; Adhesivo cerámico impermeable tipo Beta');
    await material(p, 'Fragüe impermeable gris claro; Sistema de nivelación', 'accesorios');
  }
  await material('2.1.1', 'Retiro de piso existente');
  await material('2.1.3', 'Pintura para zinc marca Gama');
  await material('2.1.3', 'Mínimo tres (3) manos', 'ejecucion');
  await material('2.1.5', 'Llave de lavamanos temporizada');
  const v = await obras.ver(id);
  const e = v.especificados!;
  assert.deepEqual(
    e.materiales.map((m) => [m.nombre.split(' ')[0], m.cantidad, m.unidad, m.partidas.join()]),
    [
      ['Cerámica', 112, 'm²', '2.1.2,3.1'], // 101 m² + 10 % = 111,1
      ['Adhesivo', 23, 'saco', '2.1.2,3.1'], // 101 × 5 kg + 10 % = 555,5 kg
      ['Fragüe', 34, 'bolsa', '2.1.2,3.1'], // 101 × 0,3 kg + 10 % = 33,33 kg
      ['Pintura', 8, 'galón', '2.1.3'], // 81 × 0,1 L × 3 + 10 % = 26,73 L
    ],
  );
  assert.deepEqual(e.pendientes.map((p) => [p.partida, p.motivo]), [['2.1.5', 'cantidad']]);
  assert.deepEqual(e.porRevisar.map((m) => m.material), ['Sistema de nivelación', 'Sistema de nivelación']);
  assert.match(e.materiales[1]!.nombre, /saco de 25 kg/);

  const lista = (await obras.pasarEspecificacionALista(id)).lista;
  assert.equal(lista.length, 4);
  assert.match(lista[0]!.nota, /confirmar con la ficha técnica/);
  // Con otra cantidad se actualiza, sin duplicar.
  await obras.guardarDato(id, { partida: '3.1', campo: 'cantidad', valor: 40, unidad: 'm²' });
  assert.equal((await obras.ver(id)).especificados!.enLista, 1);
  const otra = await obras.pasarEspecificacionALista(id);
  assert.deepEqual([otra.lista.length, otra.lista[0]!.cantidad, otra.especificados!.enLista], [4, 134, 4]);
});

test('si la especificación llega después, manda su lista y conserva lo del itemizado', () => {
  const con = HOJA.filas.map((f) => (f[0] === '2.1.4' ? [f[0], f[1], f[2], 33, null, null] : f));
  const items = leerItemizado([{ ...HOJA, filas: con }]);
  const { ficha, itemizado } = aplicarItemizado(fichaVacia(), items, 'x.xlsx', '', capitulosDe([HOJA]));
  const r = reaplicarItemizado(ficha, itemizado);
  assert.equal(r.previa.partidas.length, 0);
  const leida: Ficha = { ...fichaVacia(), partidas: ficha.partidas.filter((p) => p.codigo === '2.1.4').map((p) => ({ ...p, datos: fichaVacia().partidas[0]?.datos ?? { ...p.datos, cantidad: { estado: 'falta' } } })) };
  const final = r.en(leida);
  const c = final.ficha.partidas[0]!.datos.cantidad;
  assert.ok(final.ficha.partidas.length === 1 && c.estado === 'leido' && c.valor === 33);
  assert.equal(final.itemizado.capitulos!['3'], 'CAMARINES');
});

test('los rendimientos dependen del producto y de cómo se mide la partida', () => {
  assert.deepEqual([baseDe('m²'), baseDe('ml '), baseDe('un'), baseDe('mes'), baseDe('gl')], ['m2', 'ml', 'un', null, null]);
  const c = (m: string, b: 'm2' | 'ml' | 'un', principal = true) => {
    const r = consumoDe(m, b, principal);
    return r && [r.rendimiento, r.envase, r.contenidoEnvase, r.capas];
  };
  assert.deepEqual(c('Panel de PVC imitación mármol 244 x 122 x 0,3 cm', 'm2'), [1, 'plancha', 2.98, 1]);
  assert.deepEqual(c('Guardapolvo blanco 13 × 58 × 2.000 mm', 'ml'), [1, 'tira', 2, 1]);
  assert.deepEqual(c('Papel vinílico autoadhesivo', 'm2'), [1, 'm²', 1, 1]);
  assert.deepEqual(c('Adhesivo de montaje', 'm2', false), [0.35, 'tubo', 1, 1]);
  assert.deepEqual(c('Anticorrosivo, dos (2) capas', 'm2'), [0.1, 'galón', 3.785, 2]);
  assert.deepEqual(c('Espejo 90x60 cm', 'un'), [1, 'un', 1, 1]);
  // Lo que el documento no dice cuánto lleva no se inventa.
  assert.equal(c('Mortero de reparación', 'm2'), null);
  assert.equal(c('Flexibles y sellos', 'un', false), null);
});
