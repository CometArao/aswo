import assert from 'node:assert/strict';
import { test } from 'node:test';
import { puntuarLectura } from '../scripts/evaluacion/puntuar.ts';

test('la evaluación de la lectura cuenta aciertos y explica cada falla', () => {
  const leido = (valor: string | number) => ({ estado: 'leido', valor, unidad: null, origen: { tipo: 'documento', pagina: 1, cita: '' } });
  const ficha = {
    obra: {},
    partidas: [
      { codigo: '10.8', nombre: 'Tablero', tipo: 'definida', datos: { cantidad: leido(2), materiales: leido('Tablero 300x250x200 mm') } },
      { codigo: '11.2', nombre: 'Señal', tipo: 'definida', datos: { cantidad: leido(1), materiales: { estado: 'falta' } } },
      { codigo: '13', nombre: 'Aseo', tipo: 'definida', datos: { cantidad: { estado: 'falta' }, materiales: { estado: 'falta' } } },
    ],
  } as never;
  const { puntajes, total } = puntuarLectura(ficha, {
    documento: 'prueba',
    conCompra: ['10.8', '11.2', '6.4'],
    sinCompra: ['13', '3.7'],
    cantidades: { '10.8': 2, '11.2': 2 },
    materiales: { '10.8': '300 ?x ?250', '11.2': 'io-3' },
  });
  assert.deepEqual(puntajes.map((p) => [p.aciertos, p.total]), [[2, 3], [1, 2], [1, 2], [1, 2]]);
  assert.deepEqual(puntajes[2]!.fallas, ['11.2: leyó 1, esperaba 2']);
  assert.equal(Math.round(total * 100), 54);
});
