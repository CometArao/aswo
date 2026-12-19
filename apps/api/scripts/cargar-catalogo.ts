/** Carga el catálogo: pnpm --filter @aswo/api catalogo:cargar datos-locales/catalogo.json */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ProductoNuevo } from '@aswo/contracts';
import { z } from 'zod';
import { Catalogo } from '../src/modules/catalogo/application/catalogo.ts';
import { CatalogoSql } from '../src/modules/catalogo/infrastructure/catalogo-sql.ts';
import { abrirDb } from '../src/shared/db.ts';

const ruta = process.argv[2];
if (!ruta) throw new Error('Falta la ruta del archivo.');
const productos = z.array(ProductoNuevo).min(1).parse(JSON.parse(await readFile(ruta, 'utf8')));

const url = process.env.DATABASE_URL;
console.log(url ? `Destino: ${new URL(url).hostname}` : 'Destino: base local');
const db = await abrirDb({ url, carpeta: process.env.DATOS_DIR || join(import.meta.dirname, '../.datos') });
try {
  await new Catalogo(new CatalogoSql(db)).cargar(productos);
  console.table(
    await db.sql(
      `select tienda, count(*)::int as productos, count(precio)::int as con_precio
       from productos group by tienda order by tienda`,
      [],
    ),
  );
} finally {
  await db.cerrar();
}
