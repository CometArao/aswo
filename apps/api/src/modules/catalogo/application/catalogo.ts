import type { BuscarProductos, Producto, ProductoNuevo, ResultadoCatalogo } from '@aswo/contracts';
import { consultas } from '../domain/busqueda.ts';

const POR_PAGINA = 20;

export interface RepositorioCatalogo {
  /** Los que tienen al menos `minimo` de las palabras; primero los que tienen más. */
  buscar(
    consultas: string[],
    filtro: { minimo: number; tienda?: string | undefined; desde: number; limite: number },
  ): Promise<Producto[]>;
  /** Busca productos puntuales por su identificador. */
  porIds(ids: number[]): Promise<Producto[]>;
  /** Deja en el catálogo exactamente estos productos. */
  reemplazar(productos: ProductoNuevo[]): Promise<void>;
}

export class Catalogo {
  readonly #repo: RepositorioCatalogo;

  constructor(repo: RepositorioCatalogo) {
    this.#repo = repo;
  }

  /** Si nada tiene todas las palabras, entrega los parecidos: las tiendas no escriben todas igual. */
  async buscar({ q, tienda, pagina }: BuscarProductos): Promise<ResultadoCatalogo> {
    const c = consultas(q);
    if (!c.length) return { productos: [], hayMas: false, parecidos: false };
    const exacta = { minimo: c.length, tienda };
    const parecidos = c.length > 1 && !(await this.#repo.buscar(c, { ...exacta, desde: 0, limite: 1 })).length;
    const filas = await this.#repo.buscar(c, {
      ...exacta,
      ...(parecidos ? { minimo: Math.ceil(c.length / 2) } : {}),
      desde: (pagina - 1) * POR_PAGINA,
      limite: POR_PAGINA + 1,
    });
    return { productos: filas.slice(0, POR_PAGINA), hayMas: filas.length > POR_PAGINA, parecidos };
  }

  porIds(ids: number[]): Promise<Producto[]> {
    const unicos = [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 100);
    return unicos.length ? this.#repo.porIds(unicos) : Promise.resolve([]);
  }

  cargar(productos: ProductoNuevo[]): Promise<void> {
    return this.#repo.reemplazar(productos);
  }
}
