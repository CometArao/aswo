import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Cola, type EnEspera, type Tropiezo } from '../src/lib/cola.ts';

function armar() {
  const guardados = new Map<string, EnEspera>();
  const enviados: string[] = [];
  const m = { internet: false, error: null as null | ((id: string) => Tropiezo | null) };
  const nueva = () =>
    new Cola<EnEspera>({
      almacen: {
        todos: async () => [...guardados.values()],
        guardar: async (x) => guardados.set(x.id, x),
        borrar: async (id) => guardados.delete(id),
      },
      puede: () => m.internet,
      sale: (x) => x.tipo !== 'revisar',
      ejecutar: async (x) => {
        const e = m.error?.(x.id);
        if (e) throw new Error(e);
        enviados.push(x.id);
      },
      clasificar: (e) => (e as Error).message as Tropiezo,
      explicar: (x) => `falló ${x.id}`,
      reintentar: 5,
    });
  let orden = 0;
  const item = (id: string, tipo = 'edicion', obra: string | null = 'o') => ({ id, tipo, obra, orden: ++orden, intentos: 0 });
  return { m, nueva, item, enviados, guardados };
}

test('sin internet guarda; al volver envía en orden, primero los cambios, aunque se haya cerrado la app', async () => {
  const { m, nueva, item, enviados, guardados } = armar();
  const antes = nueva();
  await antes.guardar(item('mensaje', 'mensaje'));
  await antes.guardar(item('a'));
  await antes.guardar(item('b'));
  await antes.guardar(item('lista', 'revisar'));
  await antes.enviar();
  assert.deepEqual(enviados, []);

  const cola = nueva();
  await cola.cargar();
  m.internet = true;
  await Promise.all([cola.enviar(), cola.enviar()]);
  assert.deepEqual(enviados, ['a', 'b', 'mensaje']);
  // Lo que revisa la persona se queda.
  assert.deepEqual([...guardados.keys()], ['lista']);
});

test('si se corta a la mitad no se pierde nada y sabe que ya lo intentó', async () => {
  const { m, nueva, item, enviados, guardados } = armar();
  const cola = nueva();
  await cola.guardar(item('a'));
  await cola.guardar(item('b'));
  m.internet = true;
  m.error = (id) => {
    if (id !== 'b') return null;
    m.internet = false;
    return 'corte';
  };
  await cola.enviar();
  assert.deepEqual([enviados, guardados.get('b')?.intentos], [['a'], 1]);
  m.internet = true;
  m.error = null;
  await cola.enviar();
  assert.deepEqual([enviados, guardados.size], [['a', 'b'], 0]);
});

test('una compra ocupada espera sin frenar a las otras, y lo rechazado se avisa', async () => {
  const { m, nueva, item, enviados } = armar();
  const cola = nueva();
  await cola.guardar(item('ocupada', 'mensaje', 'x'));
  await cola.guardar(item('detras', 'mensaje', 'x'));
  await cola.guardar(item('mala', 'mensaje', 'y'));
  await cola.guardar(item('otra', 'mensaje', 'y'));
  m.internet = true;
  let veces = 0;
  m.error = (id) => (id === 'mala' ? 'falla' : id === 'ocupada' && ++veces < 3 ? 'espera' : null);
  await cola.enviar();
  assert.deepEqual([enviados, cola.ver().fallas], [['otra'], ['falló mala']]);
  // Vuelve a probar sola.
  await new Promise<void>((ok) => {
    const soltar = cola.suscribir(() => {
      if (cola.ver().items.length) return;
      soltar();
      ok();
    });
  });
  assert.deepEqual(enviados, ['otra', 'ocupada', 'detras']);
});

test('alDia espera solo mientras haya internet', async () => {
  const { m, nueva, item, enviados } = armar();
  const cola = nueva();
  await cola.guardar(item('a'));
  await cola.alDia((x) => x.tipo === 'edicion');
  assert.deepEqual(enviados, []);
  m.internet = true;
  await cola.alDia((x) => x.tipo === 'edicion');
  assert.deepEqual(enviados, ['a']);
});
