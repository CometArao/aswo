import type { Obra, RepositorioObras } from '../application/obras.ts';

/** Provisorio: los datos se pierden al reiniciar. Se reemplaza por Postgres. */
export class ObrasEnMemoria implements RepositorioObras {
  readonly #obras = new Map<string, Obra>();

  async buscar(id: string): Promise<Obra | null> {
    const obra = this.#obras.get(id);
    return obra ? structuredClone(obra) : null;
  }

  async guardar(obra: Obra): Promise<void> {
    this.#obras.set(obra.id, structuredClone(obra));
  }
}
