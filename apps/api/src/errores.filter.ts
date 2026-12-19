import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { ErrorIA } from './modules/agente/application/modelo-ia.ts';
import { ErrorObra } from './modules/especificacion/application/obras.ts';

const ESTADOS = { no_existe: 404, invalido: 422, ya_respondida: 409 } as const;

@Catch(ErrorObra, ErrorIA)
export class ErroresFilter implements ExceptionFilter {
  catch(error: ErrorObra | ErrorIA, host: ArgumentsHost) {
    const statusCode = error instanceof ErrorObra ? ESTADOS[error.codigo] : 502;
    host.switchToHttp().getResponse().status(statusCode).json({ statusCode, message: error.message });
  }
}
