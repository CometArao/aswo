import {
  createParamDecorator,
  Inject,
  Injectable,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Usuario } from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { Cuentas } from '../application/cuentas.ts';

const PUBLICO = 'publico';

export const COOKIE = 'aswo_sesion';

export interface Peticion {
  headers: Record<string, string | undefined>;
  ip?: string;
  usuario?: Usuario;
}

/** Ruta sin sesión. Todo lo demás la exige. */
export const Publico = () => SetMetadata(PUBLICO, true);

export const Quien = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Peticion>().usuario,
);

export function tokenDe(p: Peticion): string | undefined {
  const par = p.headers.cookie?.split(';').find((c) => c.trim().startsWith(`${COOKIE}=`));
  return par?.trim().slice(COOKIE.length + 1) || undefined;
}

@Injectable()
export class SesionGuard implements CanActivate {
  readonly cuentas: Cuentas;
  readonly reflector: Reflector;

  constructor(@Inject(Cuentas) cuentas: Cuentas, @Inject(Reflector) reflector: Reflector) {
    this.cuentas = cuentas;
    this.reflector = reflector;
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(PUBLICO, [ctx.getHandler(), ctx.getClass()])) return true;
    const peticion = ctx.switchToHttp().getRequest<Peticion>();
    const token = tokenDe(peticion);
    const usuario = token && (await this.cuentas.usuarioDe(token));
    if (!usuario) throw new ErrorNegocio('sin_sesion', 'Inicia sesión para continuar.');
    peticion.usuario = usuario;
    return true;
  }
}
