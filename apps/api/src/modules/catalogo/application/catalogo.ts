import type { BuscarProductos, Producto, ProductoNuevo } from '@aswo/contracts';
import { consulta } from '../domain/busqueda.ts';

const POR_PAGINA = 20;

export interface RepositorioCatalogo {
  buscar(consulta: string, filtro: { tienda?: string | undefined; desde: number; limite: number }): Promise<Producto[]>;
  /** Deja en el catálogo exactamente estos productos. */
  reemplazar(productos: ProductoNuevo[]): Promise<void>;
}

export class Catalogo {
  readonly #repo: RepositorioCatalogo;

  constructor(repo: RepositorioCatalogo) {
    this.#repo = repo;
  }

  async buscar({ q, tienda, pagina }: BuscarProductos): Promise<{ productos: Producto[]; hayMas: boolean }> {
    const c = consulta(q);
    if (!c) return { productos: [], hayMas: false };
    const filas = await this.#repo.buscar(c, { tienda, desde: (pagina - 1) * POR_PAGINA, limite: POR_PAGINA + 1 });
    return { productos: filas.slice(0, POR_PAGINA), hayMas: filas.length > POR_PAGINA };
  }

  cargar(productos: ProductoNuevo[]): Promise<void> {
    return this.#repo.reemplazar(productos);
  }
}
