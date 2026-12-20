import {
  FAMILIAS,
  type BuscarProductos,
  type CruceCatalogo,
  type Familia,
  type OrdenCatalogo,
  type PortadaCatalogo,
  type Producto,
  type ProductoNuevo,
  type ResultadoCatalogo,
} from '@aswo/contracts';
import { consultas } from '../domain/busqueda.ts';
import { soloMaterial } from '../domain/material.ts';
import { consultaCompleta, consultaParecida, elegirExacto, elegirParecido, elegirSugerencia, esParecido, sinEmpaque } from '../domain/cruce.ts';

const POR_PAGINA = 20;
const DESTACADOS = 4;
/** Entre cuántos se eligen los que son de verdad el material. */
const A_REVISAR = 80;

export interface FiltroCatalogo {
  tienda?: string | undefined;
  categorias?: readonly string[] | undefined;
  orden?: OrdenCatalogo | undefined;
  desde: number;
  limite: number;
}

export interface RepositorioCatalogo {
  /** Los que tienen al menos `minimo` de las palabras; primero los que tienen más. */
  buscar(
    consultas: string[],
    filtro: FiltroCatalogo & { minimo: number },
  ): Promise<Producto[]>;
  /** El catálogo completo, sin buscar palabras. */
  recorrer(filtro: FiltroCatalogo): Promise<Producto[]>;
  porSku(sku: string, tienda?: string): Promise<Producto[]>;
  /** Los que están en más listas, sin los que nadie ha elegido. */
  masUsados(limite: number): Promise<Producto[]>;
  porCategoria(): Promise<Array<{ categoria: string | null; total: number }>>;
  /** Busca productos puntuales por su identificador. */
  porIds(ids: number[]): Promise<Producto[]>;
  /** Para cada consulta, sus mejores productos. Incluye los que no tienen foto. */
  candidatos(consultas: string[]): Promise<Producto[][]>;
  /** Deja en el catálogo exactamente estos productos. */
  reemplazar(productos: ProductoNuevo[]): Promise<void>;
}

export class Catalogo {
  readonly #repo: RepositorioCatalogo;

  constructor(repo: RepositorioCatalogo) {
    this.#repo = repo;
  }

  /** Si nada tiene todas las palabras, entrega los parecidos: las tiendas no escriben todas igual. */
  /**
   * Lo que se le recomienda a la persona: solo productos que son el material, no sus accesorios.
   * Se busca con las palabras de la IA y, si no hay, con el nombre del material. Vacío = no está.
   */
  async recomendar(busqueda: string, nombre = busqueda): Promise<Producto[]> {
    for (const texto of new Set([busqueda, nombre])) {
      // Con la mitad de las palabras aparecen otras cosas: «fuente de sirena» no es una fuente cualquiera.
      const hallados = soloMaterial(texto, await this.#candidatosDe(texto)).filter((p) => esParecido(texto, p));
      if (hallados.length) return hallados;
    }
    return [];
  }

  async #candidatosDe(texto: string): Promise<Producto[]> {
    const c = consultas(texto);
    if (!c.length) return [];
    const filtro = { desde: 0, limite: A_REVISAR };
    const completos = await this.#repo.buscar(c, { ...filtro, minimo: c.length });
    if (completos.length || c.length === 1) return completos;
    return this.#repo.buscar(c, { ...filtro, minimo: Math.ceil(c.length / 2) });
  }

  async buscar({ q, tienda, familia, orden, pagina }: BuscarProductos): Promise<ResultadoCatalogo> {
    const filtro = {
      tienda,
      categorias: familia && FAMILIAS[familia].categorias,
      orden,
      desde: (pagina - 1) * POR_PAGINA,
      limite: POR_PAGINA + 1,
    };
    const cortar = (filas: Producto[], parecidos = false) => ({
      productos: filas.slice(0, POR_PAGINA),
      hayMas: filas.length > POR_PAGINA,
      parecidos,
    });
    if (!q) return cortar(await this.#repo.recorrer(filtro));
    // Un código escrito tal cual lleva directo a su producto.
    if (pagina === 1 && /^\S*\d\S*$/.test(q)) {
      const exactos = await this.#repo.porSku(q, tienda);
      if (exactos.length) return cortar(exactos);
    }
    const c = consultas(q);
    if (!c.length) return { productos: [], hayMas: false, parecidos: false };
    const exacta = { ...filtro, minimo: c.length };
    const parecidos = c.length > 1 && !(await this.#repo.buscar(c, { ...exacta, desde: 0, limite: 1 })).length;
    const filas = await this.#repo.buscar(c, {
      ...exacta,
      ...(parecidos ? { minimo: Math.ceil(c.length / 2) } : {}),
    });
    return cortar(filas, parecidos);
  }

  async portada(): Promise<PortadaCatalogo> {
    const [categorias, usados] = await Promise.all([this.#repo.porCategoria(), this.#repo.masUsados(DESTACADOS)]);
    const sumar = (incluir: (categoria: string | null) => boolean) =>
      categorias.reduce((s, x) => (incluir(x.categoria) ? s + x.total : s), 0);
    return {
      total: sumar(() => true),
      familias: (Object.keys(FAMILIAS) as Familia[])
        .map((clave) => {
          const propias: readonly string[] = FAMILIAS[clave].categorias;
          return { clave, total: sumar((x) => x !== null && propias.includes(x)) };
        })
        .filter((f) => f.total),
      masUsados: usados.length === DESTACADOS ? usados : [],
    };
  }

  porIds(ids: number[]): Promise<Producto[]> {
    const unicos = [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 100);
    return unicos.length ? this.#repo.porIds(unicos) : Promise.resolve([]);
  }

  /** Busca juntas todas las filas de una lista cargada. Responde en el mismo orden. */
  async cruzar(nombres: string[]): Promise<CruceCatalogo[]> {
    const completas = await this.#repo.candidatos(nombres.map(consultaCompleta));
    const cruces = nombres.map((n, i) => elegirExacto(n, completas[i]!));
    const sueltas = nombres.flatMap((nombre, i) => {
      const consulta = cruces[i] || completas[i]!.length ? null : consultaParecida(nombre);
      return consulta ? [{ i, consulta }] : [];
    });
    const parecidos = sueltas.length ? await this.#repo.candidatos(sueltas.map((s) => s.consulta)) : [];
    sueltas.forEach(({ i }, n) => (completas[i] = parecidos[n]!));
    return cruces.map((c, i) => c ?? elegirParecido(nombres[i]!, completas[i]!));
  }

  /**
   * Para cada nombre, un producto real del catálogo con foto que se le parezca, o null.
   * Primero con todas las palabras; si no hay, con la mitad; y al final solo el material
   * y sus medidas. Nunca inventa: todo sale de la tabla de productos.
   */
  async sugerir(nombres: string[]): Promise<Array<ReturnType<typeof elegirSugerencia>>> {
    return Promise.all(
      nombres.map(async (pedido) => {
        const nombre = sinEmpaque(pedido);
        const c = consultas(nombre);
        if (!c.length) return null;
        const filtro = { desde: 0, limite: A_REVISAR };
        const intentos = [
          () => this.#repo.buscar(c, { ...filtro, minimo: c.length }),
          () => (c.length > 1 ? this.#repo.buscar(c, { ...filtro, minimo: Math.ceil(c.length / 2) }) : Promise.resolve([])),
          () => {
            const material = c.find((x) => !/^'\d/.test(x));
            const numeros = c.filter((x) => /^'\d/.test(x));
            return material ? this.#repo.buscar([material, ...numeros], { ...filtro, minimo: 1 }) : Promise.resolve([]);
          },
        ];
        for (const intento of intentos) {
          const hallados = await intento();
          const propios = soloMaterial(nombre, hallados);
          const elegido = elegirSugerencia(pedido, propios.length ? propios : hallados);
          if (elegido) return elegido;
        }
        return null;
      }),
    );
  }

  cargar(productos: ProductoNuevo[]): Promise<void> {
    return this.#repo.reemplazar(productos);
  }
}
