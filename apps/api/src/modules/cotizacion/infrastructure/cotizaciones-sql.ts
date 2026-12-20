import { MAX_INTENTOS_RETIRO, type Compra, type Destinatario, type EstadoOrden, type Pago, type Recepcion, type Retiro } from '@aswo/contracts';
import type { Db } from '../../../shared/db.ts';
import type { Cobro, CotizacionGuardada, CotizacionVigilada, RepositorioCotizaciones } from '../application/cotizaciones.ts';

type Fila = Omit<CotizacionGuardada, 'creada'> & { creada: Date };

const COLUMNAS = `c.id, empresa_id as "empresaId", obra_id as "obraId", c.nombre, aswo_id as "aswoId", estado, error, creada,
  creada_por as "creadaPor", c.items, proveedores, direccion, to_char(c.fecha, 'YYYY-MM-DD') as fecha, c.pago, c.tipo, c.cancelada,
  case when k.id is not null then
    jsonb_build_object('id', k.id, 'oferta', k.oferta, 'items', k.items, 'aprobadaPor', k.aprobada_por, 'fecha', k.fecha,
      'enviada', k.enviada, 'pagos', k.pagos, 'recibida', k.recibida, 'respaldo', k.respaldo, 'retiro', k.retiro)
  end as compra, k.cobro`;
const DESDE = 'from cotizaciones c left join compras k on k.cotizacion_id = c.id and k.anulada is null';
const aCotizacion = (f: Fila): CotizacionGuardada => ({ ...f, creada: f.creada.toISOString() });

export class CotizacionesSql implements RepositorioCotizaciones {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  async crear(c: CotizacionGuardada): Promise<boolean> {
    const filas = await this.#db.sql(
      `insert into cotizaciones (id, empresa_id, obra_id, nombre, estado, creada, creada_por, items, proveedores, direccion, fecha, pago, tipo)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) on conflict (id) do nothing returning id`,
      [
        c.id,
        c.empresaId,
        c.obraId,
        c.nombre,
        c.estado,
        c.creada,
        c.creadaPor,
        JSON.stringify(c.items),
        JSON.stringify(c.proveedores),
        c.direccion,
        c.fecha,
        c.pago,
        c.tipo,
      ],
    );
    return filas.length > 0;
  }

  async terminar(id: string, fin: { aswoId: string; proveedores: Destinatario[] } | { error: string }): Promise<void> {
    const [estado, aswoId, error] = 'aswoId' in fin ? ['enviada', fin.aswoId, null] : ['error', null, fin.error];
    await this.#db.sql(
      `update cotizaciones set estado = $1, aswo_id = $2, error = $3, proveedores = coalesce($4, proveedores)
       where id = $5`,
      [estado, aswoId, error, 'aswoId' in fin ? JSON.stringify(fin.proveedores) : null, id],
    );
  }

  async listar(empresaId: string, obraId: string | null): Promise<CotizacionGuardada[]> {
    const filas = await this.#db.sql<Fila>(
      `select ${COLUMNAS} ${DESDE} where empresa_id = $1 and obra_id is not distinct from $2 order by creada desc`,
      [empresaId, obraId],
    );
    return filas.map(aCotizacion);
  }

  async buscar(empresaId: string, id: string): Promise<CotizacionGuardada | null> {
    const [f] = await this.#db.sql<Fila>(`select ${COLUMNAS} ${DESDE} where empresa_id = $1 and c.id = $2`, [
      empresaId,
      id,
    ]);
    return f ? aCotizacion(f) : null;
  }

  async comprar(cotizacion: string, c: Compra): Promise<boolean> {
    const filas = await this.#db.sql(
      `insert into compras (id, cotizacion_id, oferta, items, aprobada_por, fecha, respaldo) values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (cotizacion_id) where anulada is null do nothing returning id`,
      [c.id, cotizacion, JSON.stringify(c.oferta), JSON.stringify(c.items), c.aprobadaPor, c.fecha, c.respaldo ? JSON.stringify(c.respaldo) : null],
    );
    return filas.length > 0;
  }

  async marcarEnviada(compra: string, fecha: string): Promise<void> {
    await this.#db.sql('update compras set enviada = $1 where id = $2 and anulada is null', [fecha, compra]);
  }

  async anularCompra(compra: string, quien: string): Promise<void> {
    await this.#db.sql('update compras set anulada = now(), anulada_por = $1 where id = $2 and anulada is null', [
      quien,
      compra,
    ]);
  }

  async cancelar(id: string, quien: string): Promise<void> {
    // En una sola sentencia: no puede quedar cancelada con una compra vigente.
    await this.#db.sql(
      `with anuladas as (
         update compras set anulada = now(), anulada_por = $2 where cotizacion_id = $1 and anulada is null
       )
       update cotizaciones set estado = 'cancelada', cancelada = $3 where id = $1`,
      [id, quien, JSON.stringify({ por: quien, fecha: new Date().toISOString() })],
    );
  }

  async pagar(compra: string, pago: Pago): Promise<boolean> {
    const filas = await this.#db.sql(
      `update compras set pagos = pagos || $1::jsonb
       where id = $2 and anulada is null and not pagos @> $3::jsonb returning id`,
      [JSON.stringify([pago]), compra, JSON.stringify([{ tipo: pago.tipo }])],
    );
    return filas.length > 0;
  }

  async pagoAvisado(compra: string, tipo: Pago['tipo']): Promise<void> {
    await this.#db.sql(
      `update compras set pagos = (
         select jsonb_agg(case when p->>'tipo' = $2 then p || '{"avisado":true}' else p end) from jsonb_array_elements(pagos) p
       ) where id = $1 and pagos <> '[]'`,
      [compra, tipo],
    );
  }

  async abrirCobro(compra: string, cobro: Cobro): Promise<boolean> {
    const filas = await this.#db.sql(
      'update compras set cobro = $1 where id = $2 and anulada is null and cobro is null returning id',
      [JSON.stringify(cobro), compra],
    );
    return filas.length > 0;
  }

  async cerrarCobro(compra: string, id: string): Promise<void> {
    await this.#db.sql("update compras set cobro = null where id = $1 and cobro->>'id' = $2", [compra, id]);
  }

  async recibir(compra: string, r: Recepcion): Promise<void> {
    await this.#db.sql('update compras set recibida = $1 where id = $2 and anulada is null and recibida is null', [
      JSON.stringify(r),
      compra,
    ]);
  }

  async porOferta(oferta: string): Promise<CotizacionGuardada | null> {
    const [f] = await this.#db.sql<Fila>(`select ${COLUMNAS} ${DESDE} where k.oferta->>'id' = $1 limit 1`, [oferta]);
    return f ? aCotizacion(f) : null;
  }

  async guardarRetiro(compra: string, r: Retiro): Promise<void> {
    await this.#db.sql('update compras set retiro = $1 where id = $2 and anulada is null and recibida is null', [
      JSON.stringify(r),
      compra,
    ]);
  }

  async intentarRetiro(compra: string): Promise<string | null> {
    // Se cuenta antes de comparar y en una sola sentencia: probar varios a la vez no da más intentos.
    const [f] = await this.#db.sql<{ codigo: string }>(
      `update compras set retiro = jsonb_set(retiro, '{intentos}', to_jsonb((retiro->>'intentos')::int + 1))
       where id = $1 and anulada is null and recibida is null and (retiro->>'intentos')::int < $2
       returning retiro->>'codigo' as codigo`,
      [compra, MAX_INTENTOS_RETIRO],
    );
    return f?.codigo ?? null;
  }

  async cuentas(empresaId: string, proveedor: string, compra: string): Promise<EstadoOrden['banco'][]> {
    const filas = await this.#db.sql<{ cuenta: EstadoOrden['banco'] }>(
      `select k.cuenta from compras k join cotizaciones c on c.id = k.cotizacion_id
       where c.empresa_id = $1 and k.cuenta is not null and (k.id = $3 or k.oferta->>'proveedor' = $2)
       order by (k.id = $3) desc, k.fecha desc limit 2`,
      [empresaId, proveedor, compra],
    );
    return filas.map((f) => f.cuenta);
  }

  async guardarCuenta(compra: string, cuenta: EstadoOrden['banco']): Promise<void> {
    await this.#db.sql('update compras set cuenta = $1 where id = $2 and cuenta is null', [JSON.stringify(cuenta), compra]);
  }

  async cortarEnvios(motivo: string): Promise<void> {
    await this.#db.sql("update cotizaciones set estado = 'error', error = $1 where estado = 'enviando'", [motivo]);
  }

  async abiertas(): Promise<CotizacionVigilada[]> {
    const filas = await this.#db.sql<Fila & Pick<CotizacionVigilada, 'avisos'>>(
      `select ${COLUMNAS}, c.avisos ${DESDE}
       where c.estado = 'enviada' and c.obra_id is not null and c.aswo_id is not null and k.recibida is null
         and c.creada > now() - case when k.id is null then interval '15 days' else interval '60 days' end
         and (k.id is not null or not coalesce(c.avisos, '[]') @> '["nadie"]')
       order by c.creada desc limit 30`,
      [],
    );
    return filas.map((f) => ({ ...aCotizacion(f), avisos: f.avisos }));
  }

  async anotarAvisos(id: string, claves: string[]): Promise<boolean> {
    const filas = await this.#db.sql(
      `update cotizaciones set avisos = coalesce(avisos, '[]') || $2::jsonb
       where id = $1 and (avisos is null or not avisos @> $2::jsonb) returning id`,
      [id, JSON.stringify(claves)],
    );
    return filas.length > 0;
  }

  async olvidarAvisos(id: string, claves: string[]): Promise<void> {
    await this.#db.sql(
      `update cotizaciones set avisos = (
         select coalesce(jsonb_agg(a), '[]') from jsonb_array_elements_text(avisos) a where not $2::jsonb @> to_jsonb(a)
       ) where id = $1`,
      [id, JSON.stringify(claves)],
    );
  }
}
