import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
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

/** Una base como la de Supabase, con una tabla de ASWO y los permisos que trae la clave pública. */
const COMO_ASWO = `
  create role anon; create role authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  create table public.products (id int primary key, name text);
  insert into public.products values (1, 'Cemento');`;
const PERMISOS = `select table_name, grantee, privilege_type from information_schema.role_table_grants
  where table_schema = 'public' order by 1, 2, 3`;

test('en la base compartida, el usuario de la hackatón solo alcanza su esquema', async () => {
  const db = await PGlite.create();
  try {
    await db.exec(COMO_ASWO);
    const antes = (await db.query(PERMISOS)).rows;
    const guion = await readFile(join(import.meta.dirname, '../supabase/hackaton.sql'), 'utf8');
    await assert.rejects(db.exec(guion), /Escribe una clave/);
    const listo = guion.replace("clave text := ''", `clave text := '${'a1'.repeat(12)}'`);
    await db.exec(listo);
    await db.exec(listo); // Repetirlo no hace daño.

    await db.exec('set role hackaton_app; set search_path to hackaton');
    for (const n of ['001', '002', '003', '004', '005']) {
      const carpeta = join(import.meta.dirname, '../migraciones');
      const archivo = (await readdir(carpeta)).find((a) => a.startsWith(n))!;
      await db.exec(await readFile(join(carpeta, archivo), 'utf8'));
    }
    for (const q of ['select * from public.products', 'drop table public.products', 'create table public.x (a int)']) {
      await assert.rejects(db.exec(q), /permission denied|must be owner/, q);
    }

    await db.exec('reset role; set role anon');
    await assert.rejects(db.exec('select * from hackaton.productos'), /permission denied/);
    await db.exec('reset role');
    // ASWO queda igual que antes.
    assert.deepEqual((await db.query(PERMISOS)).rows, antes);
    assert.deepEqual((await db.query('select * from public.products')).rows, [{ id: 1, name: 'Cemento' }]);
    const enPublic = await db.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'");
    assert.deepEqual(enPublic.rows, [{ relname: 'products' }]);
  } finally {
    await db.close();
  }
});

test('no parte con un usuario que puede tocar las tablas de ASWO', async () => {
  const carpeta = await mkdtemp(join(tmpdir(), 'aswo-db-'));
  try {
    const previa = await PGlite.create(carpeta);
    await previa.exec(COMO_ASWO);
    await previa.close();
    await assert.rejects(abrirDb({ carpeta }), /products.*hackaton_app/);
    const despues = await PGlite.create(carpeta);
    const { rows } = await despues.query("select 1 from pg_namespace where nspname = 'hackaton'");
    await despues.close();
    assert.equal(rows.length, 0);
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
});
