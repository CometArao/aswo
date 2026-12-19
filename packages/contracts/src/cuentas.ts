import { z } from 'zod';
import type { Empresa } from './empresa.ts';

const nombre = z.string().trim().min(2, 'Escribe al menos 2 letras.').max(80, 'Máximo 80 letras.');
const correo = z.string().trim().toLowerCase().pipe(z.email('Revisa el correo.').max(254));
const clave = z.string().min(10, 'Usa al menos 10 caracteres.').max(128, 'Máximo 128 caracteres.');

export const Registro = z.object({ empresa: nombre, nombre, correo, clave });
export type Registro = z.infer<typeof Registro>;

export const Ingreso = z.object({ correo, clave: z.string().min(1, 'Escribe tu contraseña.').max(128) });
export type Ingreso = z.infer<typeof Ingreso>;

export const Invitar = z.object({ correo });
export type Invitar = z.infer<typeof Invitar>;

/** El correo y la empresa salen de la invitación, no de lo que escribe la persona. */
export const AceptarInvitacion = z.object({ token: z.string().min(20).max(100), nombre, clave });
export type AceptarInvitacion = z.infer<typeof AceptarInvitacion>;

/** El dueño administra el equipo; los demás permisos son iguales. */
export type Rol = 'dueno' | 'miembro';

export interface Usuario {
  id: string;
  nombre: string;
  correo: string;
  rol: Rol;
  empresa: Empresa;
}

export interface Equipo {
  usuarios: Array<Pick<Usuario, 'id' | 'nombre' | 'correo' | 'rol'>>;
  invitaciones: Array<{ correo: string; vence: string }>;
}
