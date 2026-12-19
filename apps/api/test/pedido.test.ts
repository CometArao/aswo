import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  comunaEn,
  comunaMasCercana,
  DatosEmpresa,
  decidirTipo,
  leerCarga,
  PEDIDO_VACIO,
  rutValido,
  separarFilas,
} from '@aswo/contracts';
import { elegirNuevos } from '../src/modules/cotizacion/domain/armar-envio.ts';
import { FERRETERIAS_DEMO_SANTIAGO } from '../src/modules/cotizacion/domain/ubicaciones-santiago.ts';

test('el RUT se comprueba y se guarda con un solo formato', () => {
  assert.ok(rutValido('76.086.428-5') && rutValido('760864285') && rutValido('10.000.013-k'));
  for (const malo of ['76.086.428-6', '1-9', '', '76086428']) assert.ok(!rutValido(malo), malo);
  const datos = { nombre: 'Capo', rut: ' 760864285 ', giro: 'Construcción', direccion: 'Calle 1' };
  assert.equal(DatosEmpresa.parse(datos).rut, '76.086.428-5');
});

test('prefiere el pedido rápido y por descarte la compra calzada', () => {
  const pedido = { ...PEDIDO_VACIO, comuna: 'Arica', calle: 'Calle 1', pago: 'contado' as const };
  const exacto = { clave: 'p12', nombre: 'OSB', nota: '' };
  const suelto = { clave: 'f0c1', nombre: 'Ventana', nota: '' };
  assert.deepEqual([decidirTipo(pedido, [exacto], 0).tipo, decidirTipo(pedido, [exacto], 0).horas], ['rapido', 4]);
  assert.equal(decidirTipo(pedido, [{ ...suelto, nota: '1,2 x 1 m, termopanel' }], 0).tipo, 'rapido');
  assert.equal(decidirTipo({ ...pedido, calle: null, despacho: false }, [exacto], 0).tipo, 'rapido');
  const d = decidirTipo({ ...pedido, pago: null }, [exacto, suelto], 1);
  assert.deepEqual([d.tipo, d.horas], ['calzada', 24]);
  for (const falta of [/forma de pago/, /«Ventana»/, /especificación/]) assert.match(d.motivo, falta);
});

test('lee listas pegadas, de Excel y CSV sin inventar lo que falta', () => {
  const leer = (t: string) => {
    const { materiales, omitidas } = leerCarga(separarFilas(t));
    return [materiales.map((m) => [m.nombre, m.cantidad, m.unidad, m.nota]), omitidas];
  };
  assert.deepEqual(leer('20 sacos de cemento\n- 1.250,5 m2 de OSB 11,1 mm\n3 Ventanas\nhola\n'), [
    [['cemento', 20, 'sacos', ''], ['OSB 11,1 mm', 1250.5, 'm2', ''], ['Ventanas', 3, 'un', '']],
    ['hola'],
  ]);
  assert.deepEqual(leer('Lista obra\t\t\nMaterial\tCantidad\tUnidad\tDetalle\nFierro 8 mm\t40\ttira\tA630\nClavos\t\tcaja\t'), [
    [['Fierro 8 mm', 40, 'tira', 'A630']],
    ['Clavos · caja'],
  ]);
  assert.deepEqual(leer('descripción,cantidad,unidad\n"Pino 2x4"", seco",10,un'), [[['Pino 2x4", seco', 10, 'un', '']], []]);
  assert.deepEqual(leer('1;Cemento especial;25;saco'), [[['Cemento especial', 1, 'saco', '']], []]);
});

test('reconoce la comuna aunque venga sin tilde o dentro de una frase', () => {
  assert.deepEqual(['nunoa', 'Comuna de Natales, Magallanes', 'nada'].map(comunaEn), ['Ñuñoa', 'Natales', '']);
});

test('ubica la comuna más cercana por GPS y prioriza ferreterías de Santiago según modalidad y distancia', () => {
  assert.equal(comunaMasCercana(-33.45, -70.66), 'Santiago');
  assert.equal(comunaMasCercana(-33.515, -70.82), 'Maipú');
  const maipu = { lat: -33.5105, lon: -70.7574 };
  const rapido = elegirNuevos(FERRETERIAS_DEMO_SANTIAGO, maipu, [], true, { despacho: true, tipo: 'rapido' });
  assert.equal(rapido[0]!.id, 'demo-stgo-maipu');
  assert.equal(rapido[0]!.mejorOpcion, true);
  assert.ok(rapido[0]!.km < 2);

  const calzada = elegirNuevos(FERRETERIAS_DEMO_SANTIAGO, maipu, [], true, { despacho: true, tipo: 'calzada' });
  assert.ok(['a_pedido', 'ambas'].includes(calzada[0]!.modalidad!));
  assert.equal(calzada[0]!.mejorOpcion, true);
});
