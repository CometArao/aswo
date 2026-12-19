import type { Cotizacion, Especificacion, FichaTecnica } from '../src/index.ts';

// DATOS SIMULADOS. Rendimientos, márgenes, precios y proveedores son
// ilustrativos: hay que reemplazarlos por fichas reales antes del demo.
const esp = (punto: string) => ({
  tipo: 'especificacion' as const,
  detalle: `Especificación simulada, punto ${punto}`,
});

export const especificacion: Especificacion = {
  sistema: 'aislacion_termica',
  superficieM2: 120,
  capas: [
    { capa: 'adhesivo_fijacion', fuente: esp('4.1') },
    { capa: 'aislante', espesorMm: 50, fuente: esp('4.2') },
    { capa: 'malla', fuente: esp('4.3') },
    { capa: 'adhesivo_base', fuente: esp('4.4') },
    { capa: 'terminacion', fuente: esp('4.5') },
  ],
};

export const fichas: FichaTecnica[] = [
  {
    id: 'adhesivo', producto: 'Adhesivo cementicio', capas: ['adhesivo_fijacion', 'adhesivo_base'],
    unidad: 'kg', rendimientoPorM2: 4, contenidoEnvase: 25, envase: 'saco de 25 kg',
    margen: 0.1, motivoMargen: 'superficie irregular', fuente: 'Ficha simulada A',
  },
  {
    id: 'plancha', producto: 'Plancha aislante 50 mm', capas: ['aislante'],
    unidad: 'm²', rendimientoPorM2: 1, contenidoEnvase: 0.5, envase: 'plancha de 0,5 m²',
    margen: 0.08, motivoMargen: 'cortes', espesorMm: 50, fuente: 'Ficha simulada B',
  },
  {
    id: 'malla', producto: 'Malla de fibra de vidrio', capas: ['malla'],
    unidad: 'm²', rendimientoPorM2: 1, contenidoEnvase: 50, envase: 'rollo de 50 m²',
    margen: 0.1, motivoMargen: 'traslapos', fuente: 'Ficha simulada C',
  },
  {
    id: 'grano', producto: 'Revestimiento de grano', capas: ['terminacion'],
    unidad: 'kg', rendimientoPorM2: 2.5, contenidoEnvase: 25, envase: 'tineta de 25 kg',
    margen: null, fuente: 'Ficha simulada D',
  },
];

export const cotizaciones: Cotizacion[] = [
  {
    proveedorId: 'p1', proveedor: 'Proveedor Norte (simulado)', distanciaKm: 8, incluyeIva: false,
    flete: 25000, plazoDias: 2, validaHasta: '2026-12-21', anticipo: 0, sujetaAAlza: false,
    items: [
      { fichaId: 'adhesivo', precioEnvase: 6900, envasesDisponibles: 100 },
      { fichaId: 'plancha', precioEnvase: 2600, envasesDisponibles: 400 },
      { fichaId: 'malla', precioEnvase: 39000, envasesDisponibles: 10 },
      { fichaId: 'grano', precioEnvase: 42000, envasesDisponibles: 40 },
    ],
  },
  {
    proveedorId: 'p2', proveedor: 'Proveedor Sur (simulado)', distanciaKm: 22, incluyeIva: true,
    flete: null, plazoDias: 4, validaHasta: '2027-01-05', anticipo: 0.5, sujetaAAlza: true,
    items: [
      { fichaId: 'plancha', precioEnvase: 2380, envasesDisponibles: 300 },
      { fichaId: 'grano', precioEnvase: 41650, envasesDisponibles: 20 },
    ],
  },
  {
    proveedorId: 'p3', proveedor: 'Proveedor Centro (simulado)', distanciaKm: 5, incluyeIva: false,
    flete: 30000, plazoDias: 1, validaHasta: '2027-01-10', anticipo: 0, sujetaAAlza: false,
    items: [{ fichaId: 'malla', precioEnvase: 34000, envasesDisponibles: 5 }],
  },
];

export const condiciones = { hoy: '2026-12-18', plazoMaximoDias: 7 };
export const tarifaFlete = { base: 15000, porKm: 900 };
