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

/**
 * La base se comparte con ASWO: todo lo de la hackatón vive en este esquema y
 * ninguna consulta busca tablas fuera de él.
 */
export const ESQUEMA = 'hackaton';
const RUTA = `set search_path to ${ESQUEMA}`;

const MIGRACIONES = join(import.meta.dirname, '../../migraciones');

/** Supabase firma con su propia autoridad: se verifica contra ella en vez de aceptar cualquiera. */
function conexion(texto: string): pg.PoolConfig {
  const url = new URL(texto);
  if (!/\.supabase\.(com|co)$/.test(url.hostname)) return { connectionString: texto };
  // El puerto 6543 reparte cada consulta en otra conexión y se perdería el esquema.
  if (url.port === '6543') throw new Error('Usa la dirección de Session pooler (puerto 5432) en DATABASE_URL.');
  url.searchParams.delete('sslmode');
  const ca = readFileSync(join(import.meta.dirname, '../../certificados/supabase-raiz-2021.crt'), 'utf8');
  return { connectionString: url.href, ssl: { ca } };
}

/** Postgres del servidor (Supabase u otro). */
function postgres(url: string): Db {
  const pool = new pg.Pool({
    ...conexion(url),
    max: 10,
    connectionTimeoutMillis: 15_000,
    // La conexión no se entrega hasta que esto termina.
    onConnect: (c) => c.query(RUTA),
  });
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
  await db.exec(RUTA);
  const con = (c: Pick<PGlite, 'query' | 'exec'>): Sql => async <T>(texto: string, valores?: unknown[]) =>
    (valores ? (await c.query(texto, valores)).rows : ((await c.exec(texto)).at(-1)?.rows ?? [])) as T[];
  return {
    sql: con(db),
    transaccion: (tarea) => db.transaction((tx) => tarea(con(tx))),
    cerrar: () => db.close(),
  };
}

/** Con un usuario que alcanza tablas de ASWO, un error aquí podría dañarlas: mejor no partir. */
async function exigirAislada(db: Db): Promise<void> {
  const [ajena] = await db.sql<{ tabla: string }>(
    `select c.relname as tabla from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
       and has_table_privilege(c.oid, 'select, insert, update, delete, truncate') limit 1`,
    [],
  );
  if (ajena) {
    throw new Error(
      `Este usuario puede tocar tablas de ASWO (${ajena.tabla}). Usa hackaton_app: ver apps/api/supabase/hackaton.sql.`,
    );
  }
}

async function migrar(db: Db): Promise<void> {
  const [esquema] = await db.sql('select 1 from pg_namespace where nspname = $1', [ESQUEMA]);
  if (!esquema) await db.sql(`create schema ${ESQUEMA}`);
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
  try {
    await exigirAislada(db);
    await migrar(db);
  } catch (e) {
    await db.cerrar();
    throw e;
  }
  return db;
}
