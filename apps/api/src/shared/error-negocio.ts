export type CodigoError =
  | 'invalido'
  | 'sin_sesion'
  | 'sin_permiso'
  | 'no_existe'
  | 'repetido'
  | 'ocupado'
  | 'demasiados_intentos'
  | 'servicio_externo';

/** Regla de negocio incumplida. El mensaje se muestra; `codigo` lo traduce la capa HTTP. */
export class ErrorNegocio extends Error {
  readonly codigo: CodigoError;

  constructor(codigo: CodigoError, mensaje: string) {
    super(mensaje);
    this.codigo = codigo;
  }
}
