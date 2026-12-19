import type { DatosEmpresa, Empresa, Equipo, Rol, Usuario } from '@aswo/contracts';
import type { Db, Sql } from '../../../shared/db.ts';
import type { Invitacion, RepositorioCuentas } from '../application/cuentas.ts';

interface Fila {
  id: string;
  nombre: string;
  correo: string;
  rol: Rol;
  empresa: Empresa;
  clave_hash: string;
}

const EMPRESA = `jsonb_build_object('id', e.id, 'nombre', e.nombre, 'rut', e.rut, 'giro', e.giro, 'direccion', e.direccion) as empresa`;
const USUARIO = `select u.id, u.nombre, u.correo, u.rol, u.clave_hash, ${EMPRESA}
  from usuarios u join empresas e on e.id = u.empresa_id`;

const aUsuario = (f: Fila): Usuario => ({
  id: f.id,
  nombre: f.nombre,
  correo: f.correo,
  rol: f.rol,
  empresa: f.empresa,
});

const insertar = (sql: Sql, u: Usuario, claveHash: string) =>
  sql('insert into usuarios (id, empresa_id, nombre, correo, clave_hash, rol) values ($1, $2, $3, $4, $5, $6)', [
    u.id,
    u.empresa.id,
    u.nombre,
    u.correo,
    claveHash,
    u.rol,
  ]);

const esRepetido = (e: unknown) => (e as { code?: string }).code === '23505';

export class CuentasSql implements RepositorioCuentas {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  crearEmpresa(dueno: Usuario, claveHash: string): Promise<boolean> {
    return this.#alta(async (sql) => {
      await sql('insert into empresas (id, nombre) values ($1, $2)', [dueno.empresa.id, dueno.empresa.nombre]);
      await insertar(sql, dueno, claveHash);
      return true;
    });
  }

  crearMiembro(usuario: Usuario, claveHash: string, invitacionHash: string): Promise<boolean> {
    return this.#alta(async (sql) => {
      const usada = await sql('delete from invitaciones where token_hash = $1 and vence > now() returning correo', [
        invitacionHash,
      ]);
      if (!usada.length) return false;
      await insertar(sql, usuario, claveHash);
      return true;
    });
  }

  async porCorreo(correo: string) {
    const [f] = await this.#db.sql<Fila>(`${USUARIO} where u.correo = $1`, [correo]);
    return f ? { usuario: aUsuario(f), claveHash: f.clave_hash } : null;
  }

  async abrirSesion(tokenHash: string, usuarioId: string, vence: Date): Promise<void> {
    await this.#db.sql('delete from sesiones where vence <= now()', []);
    await this.#db.sql('insert into sesiones (token_hash, usuario_id, vence) values ($1, $2, $3)', [
      tokenHash,
      usuarioId,
      vence,
    ]);
  }

  async porSesion(tokenHash: string): Promise<Usuario | null> {
    const [f] = await this.#db.sql<Fila>(
      `${USUARIO} join sesiones s on s.usuario_id = u.id where s.token_hash = $1 and s.vence > now()`,
      [tokenHash],
    );
    return f ? aUsuario(f) : null;
  }

  async cerrarSesion(tokenHash: string): Promise<void> {
    await this.#db.sql('delete from sesiones where token_hash = $1', [tokenHash]);
  }

  async invitar(tokenHash: string, empresaId: string, correo: string, vence: Date): Promise<void> {
    await this.#db.transaccion(async (sql) => {
      await sql('delete from invitaciones where empresa_id = $1 and correo = $2', [empresaId, correo]);
      await sql('insert into invitaciones (token_hash, empresa_id, correo, vence) values ($1, $2, $3, $4)', [
        tokenHash,
        empresaId,
        correo,
        vence,
      ]);
    });
  }

  async invitacion(tokenHash: string): Promise<Invitacion | null> {
    const [f] = await this.#db.sql<Invitacion>(
      `select ${EMPRESA}, i.correo from invitaciones i join empresas e on e.id = i.empresa_id
       where i.token_hash = $1 and i.vence > now()`,
      [tokenHash],
    );
    return f ?? null;
  }

  async guardarEmpresa(id: string, d: DatosEmpresa): Promise<void> {
    await this.#db.sql('update empresas set nombre = $1, rut = $2, giro = $3, direccion = $4 where id = $5', [
      d.nombre,
      d.rut,
      d.giro,
      d.direccion,
      id,
    ]);
  }

  async equipo(empresaId: string): Promise<Equipo> {
    const [usuarios, invitaciones] = await Promise.all([
      this.#db.sql<Equipo['usuarios'][number]>(
        'select id, nombre, correo, rol from usuarios where empresa_id = $1 order by creado',
        [empresaId],
      ),
      this.#db.sql<{ correo: string; vence: Date }>(
        'select correo, vence from invitaciones where empresa_id = $1 and vence > now() order by vence',
        [empresaId],
      ),
    ]);
    return { usuarios, invitaciones: invitaciones.map((i) => ({ ...i, vence: i.vence.toISOString() })) };
  }

  async #alta(tarea: (sql: Sql) => Promise<boolean>): Promise<boolean> {
    try {
      return await this.#db.transaccion(tarea);
    } catch (e) {
      if (esRepetido(e)) return false;
      throw e;
    }
  }
}
