import type { Db } from '../../../shared/db.ts';
import type { CotizacionGuardada, RepositorioCotizaciones } from '../application/cotizaciones.ts';

type Fila = Omit<CotizacionGuardada, 'creada'> & { creada: Date };

const COLUMNAS = `id, empresa_id as "empresaId", obra_id as "obraId", aswo_id as "aswoId", estado, error, creada,
  creada_por as "creadaPor", items, proveedores`;
const aCotizacion = (f: Fila): CotizacionGuardada => ({ ...f, creada: f.creada.toISOString() });

export class CotizacionesSql implements RepositorioCotizaciones {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  async crear(c: CotizacionGuardada): Promise<boolean> {
    const filas = await this.#db.sql(
      `insert into cotizaciones (id, empresa_id, obra_id, estado, creada, creada_por, items, proveedores)
       values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict (id) do nothing returning id`,
      [c.id, c.empresaId, c.obraId, c.estado, c.creada, c.creadaPor, JSON.stringify(c.items), JSON.stringify(c.proveedores)],
    );
    return filas.length > 0;
  }

  async terminar(id: string, fin: { aswoId: string } | { error: string }): Promise<void> {
    const [estado, aswoId, error] = 'aswoId' in fin ? ['enviada', fin.aswoId, null] : ['error', null, fin.error];
    await this.#db.sql('update cotizaciones set estado = $1, aswo_id = $2, error = $3 where id = $4', [
      estado,
      aswoId,
      error,
      id,
    ]);
  }

  async listar(empresaId: string, obraId: string): Promise<CotizacionGuardada[]> {
    const filas = await this.#db.sql<Fila>(
      `select ${COLUMNAS} from cotizaciones where empresa_id = $1 and obra_id = $2 order by creada desc`,
      [empresaId, obraId],
    );
    return filas.map(aCotizacion);
  }

  async buscar(empresaId: string, id: string): Promise<CotizacionGuardada | null> {
    const [f] = await this.#db.sql<Fila>(`select ${COLUMNAS} from cotizaciones where empresa_id = $1 and id = $2`, [
      empresaId,
      id,
    ]);
    return f ? aCotizacion(f) : null;
  }

  async cortarEnvios(motivo: string): Promise<void> {
    await this.#db.sql("update cotizaciones set estado = 'error', error = $1 where estado = 'enviando'", [motivo]);
  }
}
