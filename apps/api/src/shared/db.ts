import { readFileSync } from 'node:fs';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

/** Sin `valores` acepta varias sentencias juntas (migraciones). */
export type Sql = <T>(texto: string, valores?: unknown[]) => Promise<T[]>;

export interface Db {
  sql: Sql;
  transaccion<T>(tarea: (sql: Sql) => Promise<T>): Promise<T>;
  cerrar(): Promise<void>;
}

const MIGRACIONES = join(import.meta.dirname, '../../migraciones');

/** Supabase firma con su propia autoridad: se verifica contra ella en vez de aceptar cualquiera. */
function conexion(texto: string): pg.PoolConfig {
  const url = new URL(texto);
  if (!/\.supabase\.(com|co)$/.test(url.hostname)) return { connectionString: texto };
  url.searchParams.delete('sslmode');
  const ca = readFileSync(join(import.meta.dirname, '../../certificados/supabase-raiz-2021.crt'), 'utf8');
  return { connectionString: url.href, ssl: { ca } };
}

/** Postgres del servidor (Supabase u otro). */
function postgres(url: string): Db {
  const pool = new pg.Pool({ ...conexion(url), max: 10, connectionTimeoutMillis: 15_000 });
  // Una conexión inactiva que se corta no debe botar el servidor.
  pool.on('error', (e) => console.error('Conexión a Postgres perdida:', e.message));
  const con = (c: pg.Pool | pg.PoolClient): Sql => async (texto, valores) =>
    (await c.query(texto, valores)).rows;
  return {
    sql: con(pool),
    async transaccion(tarea) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const r = await tarea(con(c));
        await c.query('commit');
        return r;
      } catch (e) {
        await c.query('rollback').catch(() => {});
        throw e;
      } finally {
        c.release();
      }
    },
    cerrar: () => pool.end(),
  };
}

/** Postgres embebido: guarda en una carpeta y no necesita instalar nada. */
async function local(carpeta?: string): Promise<Db> {
  if (carpeta) await mkdir(carpeta, { recursive: true });
  const db = await PGlite.create(carpeta);
  const con = (c: Pick<PGlite, 'query' | 'exec'>): Sql => async <T>(texto: string, valores?: unknown[]) =>
    (valores ? (await c.query(texto, valores)).rows : ((await c.exec(texto)).at(-1)?.rows ?? [])) as T[];
  return {
    sql: con(db),
    transaccion: (tarea) => db.transaction((tx) => tarea(con(tx))),
    cerrar: () => db.close(),
  };
}

async function migrar(db: Db): Promise<void> {
  await db.sql('create table if not exists migraciones (nombre text primary key)');
  await db.sql('alter table migraciones enable row level security');
  const hechas = new Set((await db.sql<{ nombre: string }>('select nombre from migraciones')).map((m) => m.nombre));
  const archivos = (await readdir(MIGRACIONES)).filter((a) => a.endsWith('.sql')).sort();
  for (const nombre of archivos.filter((a) => !hechas.has(a))) {
    const texto = await readFile(join(MIGRACIONES, nombre), 'utf8');
    await db.transaccion(async (sql) => {
      await sql(texto);
      await sql('insert into migraciones (nombre) values ($1)', [nombre]);
    });
  }
}

/** Con `url` usa ese Postgres; si no, el embebido (en memoria si no hay carpeta). */
export async function abrirDb(config: { url?: string | undefined; carpeta?: string | undefined } = {}): Promise<Db> {
  const db = config.url ? postgres(config.url) : await local(config.carpeta);
  await migrar(db);
  return db;
}
