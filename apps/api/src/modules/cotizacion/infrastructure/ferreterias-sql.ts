import type { FerreteriaNueva } from '@aswo/contracts';
import type { Db } from '../../../shared/db.ts';
import type { Directorio } from '../application/cotizaciones.ts';
import type { Punto } from '../domain/distancia.ts';

const COLUMNAS = 'id, nombre, comuna, direccion, lat, lon, correo, telefono, web';

export class FerreteriasSql implements Directorio {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  cerca({ lat, lon }: Punto, radioKm: number): Promise<FerreteriaNueva[]> {
    const alto = radioKm / 111;
    const ancho = alto / Math.cos((lat * Math.PI) / 180);
    return this.#db.sql<FerreteriaNueva>(
      `select ${COLUMNAS} from ferreterias where lat between $1 and $2 and lon between $3 and $4`,
      [lat - alto, lat + alto, lon - ancho, lon + ancho],
    );
  }

  buscar(ids: string[]): Promise<FerreteriaNueva[]> {
    return this.#db.sql<FerreteriaNueva>(`select ${COLUMNAS} from ferreterias where id = any($1::text[])`, [ids]);
  }

  /** Todo o nada: si falla a la mitad, queda el directorio anterior. */
  reemplazar(lista: FerreteriaNueva[]): Promise<void> {
    return this.#db.transaccion(async (sql) => {
      await sql('delete from ferreterias', []);
      await sql(
        `insert into ferreterias (${COLUMNAS})
         select ${COLUMNAS} from jsonb_populate_recordset(null::ferreterias, $1::jsonb)`,
        [JSON.stringify(lista)],
      );
    });
  }
}
