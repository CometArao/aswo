import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Proveedor } from '@aswo/contracts';
import { elegirRegistrados, resumirEnvio } from '../src/modules/cotizacion/domain/armar-envio.ts';

const base = { rubros: [], zonas: [], despacha: true, practica: false, lat: -33.45, lon: -70.65 };
const destino = { comuna: 'Santiago', region: 'Metropolitana', despacho: true, desde: { lat: -33.45, lon: -70.65 } };

test('marca a lo más tres del reparto automático y deja lugar a la vitrina', () => {
  const automaticas: Proveedor[] = Array.from({ length: 5 }, (_, i) => ({
    ...base,
    id: `a${i}`,
    nombre: `Automática ${i}`,
    origen: 'automatica',
    precioLista: { total: 10_000 + i, cubiertos: 2, pedidos: 2, faltan: [] },
  }));
  const vitrina: Proveedor[] = [{ ...base, id: 'v1', nombre: 'Vitrina', origen: 'aswo' }];
  const r = elegirRegistrados([...automaticas, ...vitrina], destino);
  assert.deepEqual(
    r.filter((x) => x.elegido).map((x) => x.id),
    ['a0', 'a1', 'a2', 'v1'],
  );
  assert.match(resumirEnvio(r, [], 'Santiago'), /^Encontré 1 proveedor de ASWO para Santiago y 3 con precio de lista/);
});

test('crédito y pedido mínimo solo pesan si se sabe que no se cumplen', () => {
  const p: Proveedor[] = [
    { ...base, id: 'sin-dato', nombre: 'Sin dato' },
    { ...base, id: 'minimo', nombre: 'Mínimo alto', minimo: 500_000, credito: true },
  ];
  const r = elegirRegistrados(p, { ...destino, pago: 'credito', estimado: 100_000 });
  assert.deepEqual(
    r.map((x) => [x.id, x.elegido]),
    [
      ['sin-dato', true],
      ['minimo', true],
    ],
  );
  assert.match(r[1]!.motivo, /Pedido mínimo \$500\.000/);
  assert.doesNotMatch(r[0]!.motivo, /crédito|mínimo/);
});
