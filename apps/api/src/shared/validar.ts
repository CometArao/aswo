import type { ZodType } from 'zod';
import { ErrorNegocio } from './error-negocio.ts';

export function validar<T>(formato: ZodType<T>, datos: unknown): T {
  const r = formato.safeParse(datos);
  if (!r.success) throw new ErrorNegocio('invalido', r.error.issues[0]?.message ?? 'Revisa los datos.');
  return r.data;
}
