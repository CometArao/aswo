import { dehydrate, hydrate, type DehydratedState, type QueryClient } from '@tanstack/react-query';
import { guardar, leer, vaciar } from './guardado';

/** Lo que se puede ver sin internet. El catálogo no: son miles de productos y cambian los precios. */
const CLAVES = ['sesion', 'obras', 'obra', 'cotizaciones', 'comparacion', 'estado-orden'];
const DIA = 24 * 60 * 60_000;
/** Cambia con cada publicación: una copia con la forma antigua podría romper las pantallas. */
const VERSION = import.meta.url;

interface Copia {
  version: string;
  fecha: number;
  estado: DehydratedState;
}

let espera: ReturnType<typeof setTimeout> | undefined;

/** Trae la copia al abrir la app y la mantiene al día. */
export async function mantenerCopia(cache: QueryClient) {
  for (const k of CLAVES) cache.setQueryDefaults([k], { gcTime: 7 * DIA });
  try {
    const copia = await leer<Copia>('datos', 'consultas');
    if (copia?.version === VERSION && Date.now() - copia.fecha < 7 * DIA) hydrate(cache, copia.estado);
  } catch (e) {
    console.warn('No se pudo leer la copia de este equipo', e);
  }
  cache.getQueryCache().subscribe((e) => {
    if (e.type !== 'updated' || !CLAVES.includes(String(e.query.queryKey[0]))) return;
    clearTimeout(espera);
    espera = setTimeout(() => void copiar(cache), 800);
  });
}

async function copiar(cache: QueryClient) {
  // Con la sesión cerrada no se guarda nada.
  if (!cache.getQueryData(['sesion'])) return;
  const estado = dehydrate(cache, {
    shouldDehydrateMutation: () => false,
    shouldDehydrateQuery: (q) => CLAVES.includes(String(q.queryKey[0])) && q.state.data != null,
  });
  // Una consulta que falló por falta de señal conserva sus datos: se guardan sin el error.
  for (const q of estado.queries) {
    q.state = { ...q.state, status: 'success', fetchStatus: 'idle', error: null, fetchFailureReason: null, fetchFailureCount: 0 };
  }
  const copia: Copia = { version: VERSION, fecha: Date.now(), estado };
  await guardar('datos', 'consultas', copia).catch((e: unknown) => console.warn('No se pudo guardar la copia', e));
}

export function borrarCopia() {
  clearTimeout(espera);
  return vaciar('datos').catch(() => undefined);
}
