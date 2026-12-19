import { z } from 'zod';

export const PedirCotizacion = z
  .object({
    /** Lo genera la pantalla: un doble clic o un reintento no envía dos veces. */
    id: z.uuid(),
    partidas: z
      .array(z.object({ partida: z.string(), huella: z.string() }))
      .min(1, 'Elige al menos una partida.')
      .max(300),
    proveedores: z.array(z.uuid()).min(1, 'Elige al menos un proveedor.').max(15, 'Máximo 15 proveedores.'),
    /** null = se retira en tienda. */
    direccion: z.string().trim().min(5, 'Escribe la dirección de entrega.').max(300).nullable(),
    fecha: z.iso.date('Revisa la fecha.').nullable(),
    horas: z.literal([4, 24, 48]),
    notas: z.string().trim().max(2000).nullable(),
  })
  .refine((p) => new Set(p.proveedores).size === p.proveedores.length, 'Hay un proveedor repetido.')
  .refine((p) => new Set(p.partidas.map((x) => x.partida)).size === p.partidas.length, 'Hay una partida repetida.');
export type PedirCotizacion = z.infer<typeof PedirCotizacion>;

export interface Proveedor {
  id: string;
  nombre: string;
  rubros: string[];
  /** Vacío = no informó dónde despacha. */
  zonas: string[];
  despacha: boolean;
  /** Ferretería de práctica: no es una empresa real. */
  practica: boolean;
}

export interface ItemCotizado {
  partida: string;
  nombre: string;
  unidad: string;
  cantidad: number;
  nota: string;
}

export interface PartidaCotizable {
  partida: string;
  nombre: string;
  huella: string;
  items: ItemCotizado[];
  /** Por qué todavía no se puede cotizar; null = se puede. */
  impedimento: string | null;
}

export interface Cotizacion {
  id: string;
  estado: 'enviando' | 'enviada' | 'error';
  error: string | null;
  creada: string;
  creadaPor: string;
  items: ItemCotizado[];
  proveedores: Array<Pick<Proveedor, 'id' | 'nombre' | 'practica'>>;
}

export interface VistaCotizaciones {
  partidas: PartidaCotizable[];
  cotizaciones: Cotizacion[];
}

export interface Oferta {
  id: string;
  proveedor: string;
  practica: boolean;
  neto: number;
  iva: number;
  total: number;
  /** Materiales que este proveedor no tiene. */
  faltan: string[];
  dias: number | null;
  anticipo: number | null;
  condiciones: string | null;
  validaHasta: string | null;
  vigente: boolean;
}

export interface Comparacion {
  ofertas: Oferta[];
  pendientes: Array<{ proveedor: string; vence: string }>;
  items: Array<{
    nombre: string;
    cantidad: number;
    unidad: string;
    /** Precio neto por unidad; null = no lo tiene. */
    precios: Array<{ oferta: string; precio: number | null; alternativa: string | null }>;
  }>;
  /** Solo entre ofertas completas y vigentes. */
  masBarata: string | null;
  masRapida: string | null;
  ahorro: number | null;
}
