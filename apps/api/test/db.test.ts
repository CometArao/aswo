import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { abrirDb } from '../src/shared/db.ts';

test('los datos siguen ahí al reiniciar y las migraciones corren una sola vez', async () => {
  const carpeta = await mkdtemp(join(tmpdir(), 'aswo-db-'));
  try {
    const id = '00000000-0000-4000-8000-000000000001';
    let db = await abrirDb({ carpeta });
    await db.sql('insert into empresas (id, nombre) values ($1, $2)', [id, 'Uno']);
    await assert.rejects(
      db.transaccion(async (sql) => {
        await sql('update empresas set nombre = $1', ['Dos']);
        throw new Error('falla');
      }),
    );
    await db.cerrar();
    db = await abrirDb({ carpeta });
    assert.deepEqual(await db.sql('select nombre from empresas', []), [{ nombre: 'Uno' }]);
    await db.cerrar();
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
});
