import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { ErrorIA } from './modules/agente/application/modelo-ia.ts';
import { ErrorNegocio, type CodigoError } from './shared/error-negocio.ts';

const ESTADOS: Record<CodigoError, number> = {
  invalido: 422,
  sin_sesion: 401,
  sin_permiso: 403,
  no_existe: 404,
  repetido: 409,
  ocupado: 409,
  demasiados_intentos: 429,
  servicio_externo: 502,
};

@Catch(ErrorNegocio, ErrorIA)
export class ErroresFilter implements ExceptionFilter {
  catch(error: ErrorNegocio | ErrorIA, host: ArgumentsHost) {
    const statusCode = error instanceof ErrorNegocio ? ESTADOS[error.codigo] : 502;
    host.switchToHttp().getResponse().status(statusCode).json({ statusCode, message: error.message });
  }
}
