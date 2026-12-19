import { z } from 'zod';

const soloRut = (t: string) => t.replace(/[^\dkK]/g, '').toUpperCase();

/** Comprueba el dígito verificador. */
export function rutValido(texto: string): boolean {
  const rut = soloRut(texto);
  if (!/^\d{7,8}[\dK]$/.test(rut)) return false;
  const suma = [...rut.slice(0, -1)].reverse().reduce((s, d, i) => s + Number(d) * (2 + (i % 6)), 0);
  const digito = 11 - (suma % 11);
  return rut.at(-1) === (digito === 11 ? '0' : digito === 10 ? 'K' : String(digito));
}

/** 761234567 → 76.123.456-7 */
export function formatearRut(texto: string): string {
  const rut = soloRut(texto);
  return `${rut.slice(0, -1).replace(/\B(?=(\d{3})+$)/g, '.')}-${rut.slice(-1)}`;
}

/** Lo que el proveedor necesita para cotizar y facturar. */
export const DatosEmpresa = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre de la empresa.').max(80, 'Máximo 80 letras.'),
  rut: z.string().max(20).refine(rutValido, 'Revisa el RUT de la empresa.').transform(formatearRut),
  giro: z.string().trim().min(3, 'Escribe el giro.').max(120, 'Máximo 120 letras.'),
  direccion: z.string().trim().min(5, 'Escribe la dirección de la empresa.').max(200),
});
export type DatosEmpresa = z.infer<typeof DatosEmpresa>;

/** null = todavía no se completa. */
export type Empresa = { id: string; nombre: string } & { [K in 'rut' | 'giro' | 'direccion']: string | null };

/** Sin estos datos no se puede pedir una cotización. */
export const empresaCompleta = (e: Empresa) => Boolean(e.rut && e.giro && e.direccion);
