import { FAMILIAS, type OrdenCatalogo, type Producto, type ProductoNuevo } from '@aswo/contracts';
import type { Db } from '../../../shared/db.ts';
import type { FiltroCatalogo, RepositorioCatalogo } from '../application/catalogo.ts';
import { palabras } from '../domain/busqueda.ts';

const LOTE = 1000;
const COLUMNAS = 'tienda, sku, nombre, marca, categoria, unidad, precio, precio_al, url, imagen, grupo, busqueda';
/** Los productos sin imagen válida siguen en la BD, pero ocultos para el catálogo y el agente. */
const CON_IMAGEN = "imagen is not null and btrim(imagen) <> '' and imagen ~* '^https?://'";

const PRODUCTO = `id::int, tienda, sku, nombre, marca, categoria, unidad, precio,
              to_char(precio_al, 'YYYY-MM-DD') as "precioAl", url, imagen, grupo`;
/** En cuántas listas está cada producto. Las líneas del catálogo tienen la clave p<id>. */
const USOS = `select substr(l ->> 'clave', 2)::bigint as producto, count(*) as veces
              from obras cross join lateral jsonb_array_elements(lista) l
              where l ->> 'clave' ~ '^p[0-9]{1,15}$' group by 1`;
const ORDEN: Record<OrdenCatalogo, string> = {
  // Lo que nadie ha elegido va después, partiendo por los materiales de construcción.
  usados: 'coalesce(veces, 0) desc, coalesce(categoria = any($5::text[]), false) desc, precio is null, id',
  precio: 'precio is null, precio, id',
  nombre: 'lower(nombre), id',
};

export class CatalogoSql implements RepositorioCatalogo {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  buscar(
    consultas: string[],
    f: FiltroCatalogo & { minimo: number },
  ): Promise<Producto[]> {
    const todas = f.minimo === consultas.length;
    return this.#db.sql<Producto>(
      `select id::int, tienda, sku, nombre, marca, categoria, unidad, precio,
              to_char(precio_al, 'YYYY-MM-DD') as "precioAl", url, imagen, grupo
       from productos
       cross join lateral (
         select count(*) as tiene from unnest($5::text[]) p where vector @@ to_tsquery('simple', p)
       ) c
       where vector @@ to_tsquery('simple', $1) and ($2::text is null or tienda = $2) and tiene >= $6 and ${CON_IMAGEN}
         and ($8::text[] is null or categoria = any($8::text[]))
       -- Si el nombre parte con lo buscado, es el material y no un accesorio para usarlo.
       order by tiene desc, ${f.orden && f.orden !== 'usados' ? `${ORDEN[f.orden]}, ` : ''}precio is null,
         to_tsvector('simple', split_part(busqueda, ' ', 1)) @@ to_tsquery('simple', $9) desc,
         to_tsvector('simple', split_part(busqueda, ' ', 1)) @@ to_tsquery('simple', $7) desc,
         ts_rank(vector, to_tsquery('simple', $1), 1) desc, precio, id
       limit $3 offset $4`,
      [consultas.join(todas ? ' & ' : ' | '), f.tienda ?? null, f.limite, f.desde, consultas, f.minimo, consultas.join(' | '), f.categorias ?? null,
        consultas.find((x) => !/^'\d/.test(x)) ?? consultas[0]],
    );
  }

  recorrer(f: FiltroCatalogo): Promise<Producto[]> {
    const orden = f.orden ?? 'usados';
    return this.#db.sql<Producto>(
      `select ${PRODUCTO}
       from productos left join (${USOS}) u on u.producto = id
       where ($1::text is null or tienda = $1) and ($2::text[] is null or categoria = any($2::text[])) and ${CON_IMAGEN}
       order by ${ORDEN[orden]}
       limit $3 offset $4`,
      [
        f.tienda ?? null,
        f.categorias ?? null,
        f.limite,
        f.desde,
        ...(orden === 'usados' ? [FAMILIAS.construccion.categorias] : []),
      ],
    );
  }

  porSku(sku: string, tienda?: string): Promise<Producto[]> {
    return this.#db.sql<Producto>(
      `select ${PRODUCTO} from productos
       where sku = $1 and ($2::text is null or tienda = $2) and ${CON_IMAGEN} order by id`,
      [sku, tienda ?? null],
    );
  }

  masUsados(limite: number): Promise<Producto[]> {
    return this.#db.sql<Producto>(
      `select ${PRODUCTO} from productos join (${USOS}) u on u.producto = id
       where ${CON_IMAGEN} order by veces desc, id limit $1`,
      [limite],
    );
  }

  porCategoria(): Promise<Array<{ categoria: string | null; total: number }>> {
    return this.#db.sql(
      `select categoria, count(*)::int as total from productos where ${CON_IMAGEN} group by categoria`,
      [],
    );
  }

  porIds(ids: number[]): Promise<Producto[]> {
    return this.#db.sql<Producto>(
      `select id::int, tienda, sku, nombre, marca, categoria, unidad, precio,
              to_char(precio_al, 'YYYY-MM-DD') as "precioAl", url, imagen, grupo
       from productos
       where id = any($1::bigint[]) and ${CON_IMAGEN}`,
      [ids],
    );
  }

  /** Todo o nada: si falla a la mitad, queda el catálogo anterior. */
  reemplazar(productos: ProductoNuevo[]): Promise<void> {
    return this.#db.transaccion(async (sql) => {
      await sql('create temp table carga (like productos including defaults) on commit drop', []);
      await sql('alter table carga drop column id, drop column vector', []);
      for (let i = 0; i < productos.length; i += LOTE) {
        const filas = productos.slice(i, i + LOTE).map(({ precioAl, ...p }) => ({
          ...p,
          precio_al: precioAl,
          busqueda: palabras([p.nombre, p.marca, p.categoria].join(' ')).join(' '),
        }));
        await sql(
          `insert into carga (${COLUMNAS})
           select ${COLUMNAS} from jsonb_populate_recordset(null::carga, $1::jsonb)`,
          [JSON.stringify(filas)],
        );
      }
      await sql(
        `delete from productos p
         where not exists (select 1 from carga c where c.tienda = p.tienda and c.sku = p.sku)`,
        [],
      );
      await sql(
        `insert into productos (${COLUMNAS}) select ${COLUMNAS} from carga
         on conflict (tienda, sku) do update set
           nombre = excluded.nombre, marca = excluded.marca, categoria = excluded.categoria,
           unidad = excluded.unidad, precio = excluded.precio, precio_al = excluded.precio_al,
           url = excluded.url, imagen = excluded.imagen, grupo = excluded.grupo, busqueda = excluded.busqueda`,
        [],
      );
    });
  }
}
