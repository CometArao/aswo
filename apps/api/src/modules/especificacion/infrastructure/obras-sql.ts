import type { Db } from '../../../shared/db.ts';
import type { ObraListada, Obra, RepositorioObras } from '../application/obras.ts';

type Fila = Omit<Obra, 'empresaId' | 'creadaPor' | 'creada'> & { empresa_id: string; creada_por: string; creada: Date };

const aObra = ({ empresa_id, creada_por, creada, ...f }: Fila): Obra => ({
  ...f,
  empresaId: empresa_id,
  creadaPor: creada_por,
  creada: creada.toISOString(),
});

/** Columnas que cambian después de crear la obra. */
const contenido = (o: Obra) => [
  o.nombre,
  o.estado,
  o.error,
  ...[o.ficha, o.descartes, o.turnos, o.propuestas, o.cubicaciones, o.paginas, o.lista, o.pedido].map((v) => JSON.stringify(v)),
];

export class ObrasSql implements RepositorioObras {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  async crear(o: Obra): Promise<void> {
    await this.#db.sql(
      `insert into obras (nombre, estado, error, ficha, descartes, turnos, propuestas, cubicaciones, paginas, lista, pedido,
         id, empresa_id, creada_por, creada)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [...contenido(o), o.id, o.empresaId, o.creadaPor, o.creada],
    );
  }

  async listar(empresaId: string) {
    const filas = await this.#db.sql<Omit<ObraListada, 'creada'> & { creada: Date }>(
      `select o.id, o.nombre, o.estado, o.creada, o.ficha, o.lista, (
         select case when k.recibida is not null then 'recibida' when k.id is not null then 'comprada' else 'cotizada' end
         from cotizaciones c left join compras k on k.cotizacion_id = c.id and k.anulada is null
         where c.obra_id = o.id and c.estado = 'enviada' order by c.creada desc limit 1
       ) as compra
       from obras o where o.empresa_id = $1 order by o.creada desc`,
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
        `update obras set nombre = $1, estado = $2, error = $3, ficha = $4, descartes = $5, turnos = $6, propuestas = $7,
         cubicaciones = $8, paginas = $9, lista = $10, pedido = $11 where id = $12`,
        [...contenido(nueva), id],
      );
      return nueva;
    });
  }

  async cortarLecturas(motivo: string): Promise<void> {
    await this.#db.sql("update obras set estado = 'error', error = $1 where estado = 'leyendo'", [motivo]);
  }
}
