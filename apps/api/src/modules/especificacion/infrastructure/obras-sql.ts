import type { Db } from '../../../shared/db.ts';
import type { Obra, RepositorioObras } from '../application/obras.ts';

type Fila = Omit<Obra, 'empresaId' | 'creadaPor' | 'creada'> & { empresa_id: string; creada_por: string; creada: Date };

const aObra = ({ empresa_id, creada_por, creada, ...f }: Fila): Obra => ({
  ...f,
  empresaId: empresa_id,
  creadaPor: creada_por,
  creada: creada.toISOString(),
});

/** Columnas que cambian después de crear la obra. */
const contenido = (o: Obra) => [
  o.estado,
  o.error,
  ...[o.ficha, o.descartes, o.turnos, o.propuestas, o.cubicaciones, o.paginas, o.lista].map((v) => JSON.stringify(v)),
];

export class ObrasSql implements RepositorioObras {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  async crear(o: Obra): Promise<void> {
    await this.#db.sql(
      `insert into obras (estado, error, ficha, descartes, turnos, propuestas, cubicaciones, paginas, lista, id, empresa_id, creada_por, nombre, creada)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [...contenido(o), o.id, o.empresaId, o.creadaPor, o.nombre, o.creada],
    );
  }

  async listar(empresaId: string) {
    const filas = await this.#db.sql<Pick<Fila, 'id' | 'nombre' | 'estado' | 'creada' | 'ficha' | 'lista'>>(
      'select id, nombre, estado, creada, ficha, lista from obras where empresa_id = $1 order by creada desc',
      [empresaId],
    );
    return filas.map((f) => ({ ...f, creada: f.creada.toISOString() }));
  }

  async buscar(empresaId: string, id: string): Promise<Obra | null> {
    const [f] = await this.#db.sql<Fila>('select * from obras where id = $1 and empresa_id = $2', [id, empresaId]);
    return f ? aObra(f) : null;
  }

  actualizar(empresaId: string, id: string, cambio: (obra: Obra) => Obra): Promise<Obra | null> {
    return this.#db.transaccion(async (sql) => {
      const [f] = await sql<Fila>('select * from obras where id = $1 and empresa_id = $2 for update', [id, empresaId]);
      if (!f) return null;
      const nueva = cambio(aObra(f));
      await sql(
        `update obras set estado = $1, error = $2, ficha = $3, descartes = $4, turnos = $5, propuestas = $6,
         cubicaciones = $7, paginas = $8, lista = $9 where id = $10`,
        [...contenido(nueva), id],
      );
      return nueva;
    });
  }

  async cortarLecturas(motivo: string): Promise<void> {
    await this.#db.sql("update obras set estado = 'error', error = $1 where estado = 'leyendo'", [motivo]);
  }
}
