/** Carga el directorio: pnpm --filter @aswo/api ferreterias:cargar datos-locales/ferreterias.json */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FerreteriaNueva } from '@aswo/contracts';
import { z } from 'zod';
import { FerreteriasSql } from '../src/modules/cotizacion/infrastructure/ferreterias-sql.ts';
import { abrirDb } from '../src/shared/db.ts';

const ruta = process.argv[2];
if (!ruta) throw new Error('Falta la ruta del archivo.');
const lista = z.array(FerreteriaNueva).min(1).parse(JSON.parse(await readFile(ruta, 'utf8')));

const url = process.env.DATABASE_URL;
console.log(url ? `Destino: ${new URL(url).hostname}` : 'Destino: base local');
const db = await abrirDb({ url, carpeta: process.env.DATOS_DIR || join(import.meta.dirname, '../.datos') });
try {
  await new FerreteriasSql(db).reemplazar(lista);
  console.log(`${lista.length} ferreterías cargadas.`);
} finally {
  await db.cerrar();
}
