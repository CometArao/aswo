import { randomUUID } from 'node:crypto';
import type { AceptarInvitacion, DatosEmpresa, Empresa, Equipo, Ingreso, Registro, Usuario } from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { cifrarClave, claveCorrecta, hashToken, nuevoToken } from '../domain/claves.ts';
import { Intentos } from '../domain/intentos.ts';

export interface Invitacion {
  empresa: Empresa;
  correo: string;
}

/** Puerto. Las altas devuelven false si el correo ya tiene cuenta. */
export interface RepositorioCuentas {
  crearEmpresa(dueno: Usuario, claveHash: string): Promise<boolean>;
  /** Usa la invitación y crea al miembro en un solo paso. */
  crearMiembro(usuario: Usuario, claveHash: string, invitacionHash: string): Promise<boolean>;
  porCorreo(correo: string): Promise<{ usuario: Usuario; claveHash: string } | null>;
  abrirSesion(tokenHash: string, usuarioId: string, vence: Date): Promise<void>;
  porSesion(tokenHash: string): Promise<Usuario | null>;
  cerrarSesion(tokenHash: string): Promise<void>;
  /** Reemplaza la invitación anterior del mismo correo en la empresa. */
  invitar(tokenHash: string, empresaId: string, correo: string, vence: Date): Promise<void>;
  invitacion(tokenHash: string): Promise<Invitacion | null>;
  equipo(empresaId: string): Promise<Equipo>;
  guardarEmpresa(id: string, datos: DatosEmpresa): Promise<void>;
}

const DIA_MS = 24 * 60 * 60_000;
export const DIAS_SESION = 30;
const DIAS_INVITACION = 7;

const REPETIDO = 'Ya existe una cuenta con ese correo.';

export class Cuentas {
  readonly #repo: RepositorioCuentas;
  readonly #intentos = new Intentos();
  /** Se compara contra esta clave cuando el correo no existe, para responder igual de lento. */
  readonly #claveFalsa = cifrarClave(nuevoToken());

  constructor(repo: RepositorioCuentas) {
    this.#repo = repo;
  }

  async registrar(r: Registro): Promise<{ usuario: Usuario; token: string }> {
    const usuario: Usuario = {
      id: randomUUID(),
      nombre: r.nombre,
      correo: r.correo,
      rol: 'dueno',
      empresa: { id: randomUUID(), nombre: r.empresa, rut: null, giro: null, direccion: null },
    };
    if (!(await this.#repo.crearEmpresa(usuario, await cifrarClave(r.clave)))) {
      throw new ErrorNegocio('repetido', REPETIDO);
    }
    return this.#abrir(usuario);
  }

  async ingresar({ correo, clave }: Ingreso, ip: string): Promise<{ usuario: Usuario; token: string }> {
    const quien = `${ip} ${correo}`;
    this.#intentos.revisar(quien);
    this.#intentos.anotar(quien);
    const cuenta = await this.#repo.porCorreo(correo);
    const correcta = await claveCorrecta(clave, cuenta?.claveHash ?? (await this.#claveFalsa));
    if (!cuenta || !correcta) throw new ErrorNegocio('sin_sesion', 'Correo o contraseña incorrectos.');
    this.#intentos.olvidar(quien);
    return this.#abrir(cuenta.usuario);
  }

  usuarioDe(token: string): Promise<Usuario | null> {
    return this.#repo.porSesion(hashToken(token));
  }

  salir(token: string): Promise<void> {
    return this.#repo.cerrarSesion(hashToken(token));
  }

  equipo(quien: Usuario): Promise<Equipo> {
    return this.#repo.equipo(quien.empresa.id);
  }

  /** Cualquiera del equipo puede completarlos: sin ellos no se puede cotizar. */
  async guardarEmpresa(quien: Usuario, datos: DatosEmpresa): Promise<Usuario> {
    await this.#repo.guardarEmpresa(quien.empresa.id, datos);
    return { ...quien, empresa: { id: quien.empresa.id, ...datos } };
  }

  /** Devuelve el token para armar el enlace. Solo se ve esta vez. */
  async invitar(quien: Usuario, correo: string): Promise<{ token: string }> {
    if (quien.rol !== 'dueno') throw new ErrorNegocio('sin_permiso', 'Solo el dueño de la cuenta puede invitar.');
    if (await this.#repo.porCorreo(correo)) throw new ErrorNegocio('repetido', REPETIDO);
    const token = nuevoToken();
    const vence = new Date(Date.now() + DIAS_INVITACION * DIA_MS);
    await this.#repo.invitar(hashToken(token), quien.empresa.id, correo, vence);
    return { token };
  }

  async invitacion(token: string): Promise<{ empresa: string; correo: string }> {
    const i = await this.#buscarInvitacion(token);
    return { empresa: i.empresa.nombre, correo: i.correo };
  }

  async aceptar(a: AceptarInvitacion): Promise<{ usuario: Usuario; token: string }> {
    const { empresa, correo } = await this.#buscarInvitacion(a.token);
    const usuario: Usuario = { id: randomUUID(), nombre: a.nombre, correo, rol: 'miembro', empresa };
    if (!(await this.#repo.crearMiembro(usuario, await cifrarClave(a.clave), hashToken(a.token)))) {
      throw new ErrorNegocio('repetido', REPETIDO);
    }
    return this.#abrir(usuario);
  }

  async #buscarInvitacion(token: string): Promise<Invitacion> {
    const i = await this.#repo.invitacion(hashToken(token));
    if (!i) throw new ErrorNegocio('no_existe', 'La invitación no existe o ya venció. Pide una nueva.');
    return i;
  }

  async #abrir(usuario: Usuario): Promise<{ usuario: Usuario; token: string }> {
    const token = nuevoToken();
    await this.#repo.abrirSesion(hashToken(token), usuario.id, new Date(Date.now() + DIAS_SESION * DIA_MS));
    return { usuario, token };
  }
}
