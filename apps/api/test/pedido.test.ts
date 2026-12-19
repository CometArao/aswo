import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  comunaEn,
  comunaMasCercana,
  DatosEmpresa,
  direccionDePunto,
  leerCarga,
  sumarLineas,
  puntoDeDireccion,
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

test('la ubicación actual se guarda como un punto del mapa y se recupera', () => {
  const calle = direccionDePunto(-33.51051, -70.75739);
  assert.deepEqual(puntoDeDireccion(calle), { lat: -33.51051, lon: -70.75739 });
  assert.deepEqual([puntoDeDireccion('Av. Pajaritos 1234'), puntoDeDireccion(null)], [null, null]);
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
  // Como lo deja Excel al abrir un CSV en UTF-8.
  assert.deepEqual(leer('CANTIDAD;DESCRIPCION ARTICULO;PRESENTACION DEL PRODUCTO\n3;Ã\x81cido rÃ\xadgido NÂ°10 FÃ“RMULA;caja'), [
    [['Ácido rígido N°10 FÓRMULA', 3, 'caja', '']],
    [],
  ]);
  const linea = (clave: string, cantidad: number) => ({ clave, cantidad, nombre: 'x', unidad: 'un', nota: '', referencia: null });
  assert.deepEqual(
    sumarLineas([linea('a', 2)], [linea('b', 1), linea('a', 3), linea('b', 4)]).map((l) => [l.clave, l.cantidad]),
    [['a', 5], ['b', 5]],
  );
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
