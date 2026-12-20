import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Ficha } from '@aswo/contracts';
import { calcularCierre } from '../src/modules/especificacion/domain/cierre.ts';

const partidas: Array<[string, string, string]> = [
  ['1.2.1', 'Replanteo, trazado y niveles', 'm'],
  ['2.2', 'Cimiento G-20', 'm3'],
  ['3.1.1', 'Poste acero galv. 60x60x1,5mm x2,6m verde', 'un'],
  ['3.1.3', 'Malla electrosoldada 2,5x2,08m, e=5mm verde', 'm2'],
  ['3.1.5', 'Tapa PVC para poste 60x60mm', 'un'],
  ['3.2.1', 'Poste acero galv. 60x60x1,5mm, verde c/ esparrago y tapa PVC', 'un'],
  ['3.2.5', 'Fijacion doble, e=5mm verde c/ remache porton', 'un'],
];
const ficha = { partidas: partidas.map(([codigo, nombre]) => ({ codigo, nombre, datos: { cantidad: { estado: 'falta' } } })) } as unknown as Ficha;
const unidades = new Map(partidas.map(([c, , u]) => [c, u]));
const documento =
  'Se solicita la construcción de 442,9 metros lineales de cierre perimetral. Los cimientos proyectados corresponden a dados de hormigón de 45x45cm y altura 70cm.';

test('con un plano en PDF, el cierre se calcula con las medidas escritas y deja fuera el portón', () => {
  const r = calcularCierre(ficha, unidades, documento, 'CIERRE PERIMETRAL PROY. H=2.08', {});
  const por = Object.fromEntries(r.cruces.map((c) => [c.partida, c.cantidad]));
  assert.deepEqual(por, { '1.2.1': 442.9, '2.2': 25.37, '3.1.1': 179, '3.1.3': 921.23, '3.1.5': 179 });
  assert.ok(!('3.2.1' in por), 'los postes del portón no se calculan con el largo');
});

test('si la persona corrige el largo, se recalcula; sin largo no inventa cantidades', () => {
  const corregido = calcularCierre(ficha, unidades, documento, '', { largo_cierre: 100 });
  assert.equal(corregido.cruces.find((c) => c.partida === '3.1.1')?.cantidad, 41);
  assert.equal(corregido.parametros.find((p) => p.clave === 'largo_cierre')?.origen, 'persona');
  const sinLargo = calcularCierre(ficha, unidades, '', '', {});
  assert.deepEqual(sinLargo.cruces, []);
  assert.equal(sinLargo.parametros.find((p) => p.clave === 'largo_cierre')?.origen, 'falta');
});
