import type { AnalisisEett, Ficha, ProgresoLectura } from '@aswo/contracts';
import type { Db } from '../../../shared/db.ts';
import type { CacheEett, Obra, ObraListada, RepositorioObras } from '../application/obras.ts';
import type { VistaLicitacion } from '@aswo/contracts';
import type { ItemizadoGuardado } from '../domain/itemizado.ts';
import { sinObraCompleta } from '../domain/licitacion.ts';
import type { PlanosGuardados } from '../domain/planos.ts';

type Fila = Omit<
  Obra,
  'empresaId' | 'creadaPor' | 'creada' | 'documentoSha256' | 'lecturaProgreso' | 'analisis' | 'planos' | 'itemizado' | 'licitacion'
> & {
  empresa_id: string;
  creada_por: string;
  creada: Date;
  documento_sha256: string | null;
  lectura_progreso: ProgresoLectura | null;
  analisis: AnalisisEett | null;
  planos: PlanosGuardados | null;
  itemizado: ItemizadoGuardado | null;
  licitacion: VistaLicitacion | null;
  eliminada?: Date | null;
};

const aObra = ({
  empresa_id,
  creada_por,
  creada,
  documento_sha256,
  lectura_progreso,
  analisis,
  planos,
  itemizado,
  licitacion,
  eliminada: _eliminada,
  ...f
}: Fila): Obra => ({
  ...f,
  ficha: sinObraCompleta(f.ficha, licitacion),
  empresaId: empresa_id,
  creadaPor: creada_por,
  creada: creada.toISOString(),
  documentoSha256: documento_sha256 ?? null,
  lecturaProgreso: lectura_progreso ?? null,
  analisis: analisis ?? null,
  planos: planos ?? null,
  itemizado: itemizado ?? null,
  licitacion: licitacion ?? null,
});

/** Columnas que cambian después de crear la obra. */
const contenido = (o: Obra) => [
  o.nombre,
  o.estado,
  o.error,
  ...[o.ficha, o.descartes, o.turnos, o.propuestas, o.cubicaciones, o.paginas, o.lista, o.pedido].map((v) =>
    JSON.stringify(v),
  ),
  o.documentoSha256 ?? null,
  o.lecturaProgreso ? JSON.stringify(o.lecturaProgreso) : null,
  o.analisis ? JSON.stringify(o.analisis) : null,
  o.planos ? JSON.stringify(o.planos) : null,
  o.itemizado ? JSON.stringify(o.itemizado) : null,
  o.licitacion ? JSON.stringify(o.licitacion) : null,
];

export class ObrasSql implements RepositorioObras {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  async crear(o: Obra): Promise<void> {
    await this.#db.sql(
      `insert into obras (nombre, estado, error, ficha, descartes, turnos, propuestas, cubicaciones, paginas, lista, pedido,
         documento_sha256, lectura_progreso, analisis, planos, itemizado, licitacion, id, empresa_id, creada_por, creada)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
      [...contenido(o), o.id, o.empresaId, o.creadaPor, o.creada],
    );
  }

  async listar(empresaId: string) {
    const filas = await this.#db.sql<Omit<ObraListada, 'creada'> & { creada: Date }>(
      `select o.id, o.nombre, o.estado, o.creada, o.ficha, o.lista, o.turnos->-1 as "ultimoTurno", (
         select case when k.recibida is not null then 'recibida' when k.id is not null then 'comprada' else 'cotizada' end
         from cotizaciones c left join compras k on k.cotizacion_id = c.id and k.anulada is null
         where c.obra_id = o.id and c.estado = 'enviada' order by c.creada desc limit 1
       ) as compra
       from obras o where o.empresa_id = $1 and o.eliminada is null order by o.creada desc`,
      [empresaId],
    );
    return filas.map((f) => ({ ...f, creada: f.creada.toISOString() }));
  }

  async buscar(empresaId: string, id: string): Promise<Obra | null> {
    const [f] = await this.#db.sql<Fila>('select * from obras where id = $1 and empresa_id = $2 and eliminada is null', [id, empresaId]);
    return f ? aObra(f) : null;
  }

  /** Lo que pasa con la compra de la obra: null si nunca se pidió cotizar. */
  async estadoCompra(empresaId: string, id: string): Promise<'cotizada' | 'comprada' | 'recibida' | null> {
    const [f] = await this.#db.sql<{ compra: 'cotizada' | 'comprada' | 'recibida' | null }>(
      `select (
         select case when k.recibida is not null then 'recibida' when k.id is not null then 'comprada' else 'cotizada' end
         from cotizaciones c left join compras k on k.cotizacion_id = c.id and k.anulada is null
         where c.obra_id = o.id and c.estado = 'enviada' order by c.creada desc limit 1
       ) as compra
       from obras o where o.id = $1 and o.empresa_id = $2 and o.eliminada is null`,
      [id, empresaId],
    );
    return f?.compra ?? null;
  }

  /** Deja de mostrarla. No se borra la fila: sus datos quedan. */
  async eliminar(empresaId: string, id: string): Promise<boolean> {
    const filas = await this.#db.sql<{ id: string }>(
      'update obras set eliminada = now() where id = $1 and empresa_id = $2 and eliminada is null returning id',
      [id, empresaId],
    );
    return filas.length > 0;
  }

  actualizar(empresaId: string, id: string, cambio: (obra: Obra) => Obra): Promise<Obra | null> {
    return this.#db.transaccion(async (sql) => {
      const [f] = await sql<Fila>('select * from obras where id = $1 and empresa_id = $2 and eliminada is null for update', [id, empresaId]);
      if (!f) return null;
      const nueva = cambio(aObra(f));
      await sql(
        `update obras set nombre = $1, estado = $2, error = $3, ficha = $4, descartes = $5, turnos = $6, propuestas = $7,
         cubicaciones = $8, paginas = $9, lista = $10, pedido = $11, documento_sha256 = $12, lectura_progreso = $13,
         analisis = $14, planos = $15, itemizado = $16, licitacion = $17 where id = $18`,
        [...contenido(nueva), id],
      );
      return nueva;
    });
  }

  async cortarLecturas(motivo: string): Promise<void> {
    await this.#db.sql("update obras set estado = 'error', error = $1, lectura_progreso = null where estado = 'leyendo'", [
      motivo,
    ]);
  }

  async buscarCacheEett(sha256: string): Promise<CacheEett | null> {
    const [f] = await this.#db.sql<{
      paginas: string[];
      ficha: Ficha;
      descartes: string[];
      analisis: AnalisisEett;
    }>('select paginas, ficha, descartes, analisis from eett_cache where sha256 = $1', [sha256]);
    return f ?? null;
  }

  async guardarCacheEett(sha256: string, datos: CacheEett): Promise<void> {
    await this.#db.sql(
      `insert into eett_cache (sha256, paginas, ficha, descartes, analisis)
       values ($1, $2, $3, $4, $5)
       on conflict (sha256) do update set
         paginas = excluded.paginas,
         ficha = excluded.ficha,
         descartes = excluded.descartes,
         analisis = excluded.analisis,
         creada = now()`,
      [
        sha256,
        JSON.stringify(datos.paginas),
        JSON.stringify(datos.ficha),
        JSON.stringify(datos.descartes),
        JSON.stringify(datos.analisis),
      ],
    );
  }
}
