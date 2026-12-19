import type { FerreteriaNueva, ModalidadFerreteria, Proveedor, TipoPedido } from '@aswo/contracts';
import { km, type Punto } from './distancia.ts';

interface UbicacionSantiago {
  comuna: string;
  direccion: string;
  lat: number;
  lon: number;
  modalidad: ModalidadFerreteria;
  rubros: string[];
}

/**
 * Ubicaciones de práctica repartidas en el Gran Santiago para las ferreterías sandbox de ASWO
 * (conservan su ID real de ASWO para que el envío por correo/WhatsApp funcione completo).
 */
const SEDES_PRACTICA_SANTIAGO: UbicacionSantiago[] = [
  {
    comuna: 'Maipú',
    direccion: 'Av. Pajaritos 3190, Maipú',
    lat: -33.5105,
    lon: -70.7574,
    modalidad: 'inmediata',
    rubros: ['Obra gruesa', 'Ferretería general', 'Stock inmediato'],
  },
  {
    comuna: 'Santiago',
    direccion: 'Av. Manuel Antonio Matta 940, Santiago',
    lat: -33.4618,
    lon: -70.6425,
    modalidad: 'ambas',
    rubros: ['Terminaciones', 'Tabiquería', 'Despacho exprés y a pedido'],
  },
  {
    comuna: 'Quilicura',
    direccion: 'Av. Américo Vespucio Norte 2480, Quilicura',
    lat: -33.3682,
    lon: -70.7185,
    modalidad: 'a_pedido',
    rubros: ['Fierro y acero', 'Volumen industrial', 'Compra calzada'],
  },
  {
    comuna: 'Ñuñoa',
    direccion: 'Av. Irarrázaval 2840, Ñuñoa',
    lat: -33.4543,
    lon: -70.6022,
    modalidad: 'inmediata',
    rubros: ['Eléctrico y gasfitería', 'Pinturas', 'Retiro en 1 hora'],
  },
  {
    comuna: 'La Florida',
    direccion: 'Av. Vicuña Mackenna Oriente 7110, La Florida',
    lat: -33.5218,
    lon: -70.5983,
    modalidad: 'ambas',
    rubros: ['Maderas y tableros', 'Techumbre', 'Despacho RM'],
  },
  {
    comuna: 'San Bernardo',
    direccion: 'Av. Colón 680, San Bernardo',
    lat: -33.5924,
    lon: -70.7016,
    modalidad: 'a_pedido',
    rubros: ['Áridos y cemento', 'Hormigón y albañilería', 'A pedido'],
  },
];

export interface FerreteriaDemo extends FerreteriaNueva {
  modalidad: ModalidadFerreteria;
  rubros: string[];
  despacha: boolean;
  practica: true;
}

/**
 * Ferreterías de demostración en Santiago para mostrar cobertura inmediata y a pedido
 * cuando el directorio local no tiene ferreterías cargadas en la Región Metropolitana.
 */
export const FERRETERIAS_DEMO_SANTIAGO: FerreteriaDemo[] = [
  {
    id: 'demo-stgo-maipu',
    nombre: 'Ferretería Central Pajaritos (Demo)',
    comuna: 'Maipú',
    direccion: 'Av. Pajaritos 4210, Maipú',
    lat: -33.5042,
    lon: -70.7551,
    correo: 'demo.pajaritos@aswo.cl',
    telefono: '+56 2 2531 4400',
    web: null,
    modalidad: 'inmediata',
    rubros: ['Obra gruesa', 'Fijaciones', 'Stock en tienda'],
    despacha: true,
    practica: true,
  },
  {
    id: 'demo-stgo-nunoa',
    nombre: 'Ferretería Cordillera Irarrázaval (Demo)',
    comuna: 'Ñuñoa',
    direccion: 'Av. Irarrázaval 3420, Ñuñoa',
    lat: -33.4552,
    lon: -70.5941,
    correo: 'demo.cordillera@aswo.cl',
    telefono: '+56 2 2274 8810',
    web: null,
    modalidad: 'inmediata',
    rubros: ['Terminaciones', 'Pinturas', 'Eléctrico'],
    despacha: true,
    practica: true,
  },
  {
    id: 'demo-stgo-quilicura',
    nombre: 'Distribuidora Industrial Norte (Demo)',
    comuna: 'Quilicura',
    direccion: 'Panamericana Norte 8450, Quilicura',
    lat: -33.3624,
    lon: -70.7131,
    correo: 'demo.norte@aswo.cl',
    telefono: '+56 2 2623 9100',
    web: null,
    modalidad: 'a_pedido',
    rubros: ['Acero estructural', 'Tableros OSB', 'Volumen a pedido'],
    despacha: true,
    practica: true,
  },
  {
    id: 'demo-stgo-centro',
    nombre: 'Barraca y Materiales Matta (Demo)',
    comuna: 'Santiago',
    direccion: 'Av. Santa Rosa 1480, Santiago',
    lat: -33.4658,
    lon: -70.6442,
    correo: 'demo.matta@aswo.cl',
    telefono: '+56 2 2555 1920',
    web: null,
    modalidad: 'ambas',
    rubros: ['Maderas', 'Tabiquería', 'Inmediata y a pedido'],
    despacha: true,
    practica: true,
  },
  {
    id: 'demo-stgo-florida',
    nombre: 'Constructora Sur La Florida (Demo)',
    comuna: 'La Florida',
    direccion: 'Av. Walker Martínez 1890, La Florida',
    lat: -33.5245,
    lon: -70.5872,
    correo: 'demo.florida@aswo.cl',
    telefono: '+56 2 2285 6300',
    web: null,
    modalidad: 'ambas',
    rubros: ['Techumbre', 'Aislación', 'Cerámicas'],
    despacha: true,
    practica: true,
  },
  {
    id: 'demo-stgo-lascondes',
    nombre: 'Ferretería Oriente Apoquindo (Demo)',
    comuna: 'Las Condes',
    direccion: 'Av. Apoquindo 5400, Las Condes',
    lat: -33.4096,
    lon: -70.5735,
    correo: 'demo.oriente@aswo.cl',
    telefono: '+56 2 2246 7700',
    web: null,
    modalidad: 'inmediata',
    rubros: ['Terminaciones', 'Grifería', 'Despacho el mismo día'],
    despacha: true,
    practica: true,
  },
  {
    id: 'demo-stgo-sanbernardo',
    nombre: 'Aceros y Áridos San Bernardo (Demo)',
    comuna: 'San Bernardo',
    direccion: 'Av. Portales Oriente 1650, San Bernardo',
    lat: -33.5961,
    lon: -70.6952,
    correo: 'demo.sanbernardo@aswo.cl',
    telefono: '+56 2 2859 3210',
    web: null,
    modalidad: 'a_pedido',
    rubros: ['Áridos', 'Cemento por pallet', 'Compra calzada'],
    despacha: true,
    practica: true,
  },
  {
    id: 'demo-stgo-puentealto',
    nombre: 'Ferretería El Volcán Puente Alto (Demo)',
    comuna: 'Puente Alto',
    direccion: 'Av. Concha y Toro 2450, Puente Alto',
    lat: -33.6062,
    lon: -70.5754,
    correo: 'demo.puentealto@aswo.cl',
    telefono: '+56 2 2850 4800',
    web: null,
    modalidad: 'ambas',
    rubros: ['Obra gruesa', 'Gasfitería', 'Despacho zona sur'],
    despacha: true,
    practica: true,
  },
];

export const redondearKm = (d: number) => Math.round(d * 10) / 10;

/** Tiempo referencial según distancia urbana y modalidad. */
export function tiempoEstimado(dKm: number, modalidad: ModalidadFerreteria, despacho: boolean): string {
  if (modalidad === 'a_pedido') return '24 a 48 h (a pedido)';
  const min = Math.max(8, Math.round(dKm * 2.4 + (despacho ? 12 : 4)));
  if (min < 60) return `~${min} min`;
  const h = Math.round((min / 60) * 10) / 10;
  return `~${h.toLocaleString('es-CL')} h`;
}

/** Determina si la modalidad de la ferretería calza bien con el tipo de pedido elegido. */
export function calzaConTipo(modalidad: ModalidadFerreteria, tipo: TipoPedido | undefined): boolean {
  if (!tipo || modalidad === 'ambas') return true;
  return tipo === 'rapido' ? modalidad === 'inmediata' : modalidad === 'a_pedido';
}

/** Infiera modalidad razonable para una ferretería pública de OpenStreetMap. */
export function modalidadPublica(nombre: string, dKm: number): ModalidadFerreteria {
  const n = nombre.toLowerCase();
  if (/(distribuidor|industrial|barraca|acero|hormig[oó]n|mayorista|importadora|constructora)/.test(n)) {
    return dKm <= 10 ? 'ambas' : 'a_pedido';
  }
  return dKm <= 14 ? 'inmediata' : 'ambas';
}

/** Asigna una sede fija en Santiago a proveedores de práctica o sin coordenadas en la RM. */
export function ubicarProveedor(
  p: Proveedor,
  indice: number,
  desde: Punto,
  despacho: boolean,
  esMetropolitana: boolean,
): Proveedor {
  if (p.lat != null && p.lon != null) {
    const d = redondearKm(km(desde, { lat: p.lat, lon: p.lon }));
    const mod = p.modalidad ?? 'ambas';
    return { ...p, km: d, modalidad: mod, tiempoEstimado: tiempoEstimado(d, mod, despacho) };
  }
  if (!p.practica && !esMetropolitana) return p;
  // Si es de práctica, siempre le damos una sede real de Santiago para demostrar mapa y distancias.
  const sede = SEDES_PRACTICA_SANTIAGO[indice % SEDES_PRACTICA_SANTIAGO.length]!;
  const d = redondearKm(km(desde, { lat: sede.lat, lon: sede.lon }));
  return {
    ...p,
    comuna: sede.comuna,
    direccion: sede.direccion,
    lat: sede.lat,
    lon: sede.lon,
    km: d,
    modalidad: sede.modalidad,
    tiempoEstimado: tiempoEstimado(d, sede.modalidad, despacho),
    rubros: p.rubros.length ? p.rubros : sede.rubros,
  };
}
