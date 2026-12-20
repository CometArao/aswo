import { useQuery } from '@tanstack/react-query';
import { Check, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import { NOMBRE_TIENDA, type Producto, type SugerenciaParecido, type VistaObra } from '@aswo/contracts';
import { api } from '../../lib/api';
import { pesos } from '../../ui/formato';
import { Aviso, Boton, TARJETA } from '../../ui/piezas';
import { FotoProducto } from '../catalogo/buscador';
import { useCambiarObra } from './usar-obra';

/** Lo que la persona dijo que no: en este equipo no se le vuelve a proponer. */
const claveNo = (obra: string) => `aswo:parecidos-no:${obra}`;
const leerNo = (obra: string): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(claveNo(obra)) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

/** Una línea del producto parecido: foto, precio, tienda y en qué se parece. */
export function Parecido({
  producto,
  coincide,
  falta,
  exacto = false,
}: {
  producto: Producto;
  coincide: string[];
  falta: string[];
  exacto?: boolean;
}) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      <FotoProducto url={producto.imagen} alt={producto.nombre} />
      <span className="min-w-0 text-sm">
        <span className="line-clamp-2 font-medium">{producto.nombre}</span>
        <span className="block">
          <strong>{producto.precio ? pesos(producto.precio) : 'Sin precio'}</strong>
          <span className="text-tenue"> · {NOMBRE_TIENDA[producto.tienda]}</span>
        </span>
        {exacto ? (
          <span className="block text-xs text-emerald-800">Es el mismo producto</span>
        ) : (
          <span className="block text-xs text-tenue">
            {coincide.length ? `Coincide en: ${coincide.join(', ')}` : null}
            {falta.length ? `${coincide.length ? ' · ' : ''}No dice: ${falta.join(', ')}` : null}
          </span>
        )}
      </span>
    </span>
  );
}

/**
 * Para lo que está en la lista sin producto del catálogo, el agente propone uno real, con foto,
 * que se le parezca. La persona decide: lo usa o deja el suyo.
 */
export function PanelParecidos({ obra }: { obra: VistaObra }) {
  const sueltas = obra.lista.filter((l) => !/^p\d+$/.test(l.clave));
  const firma = sueltas.map((l) => `${l.clave}:${l.nombre}`).join('|');
  const { data } = useQuery({
    queryKey: ['parecidos', obra.id, firma],
    queryFn: () => api.parecidos(obra.id),
    enabled: sueltas.length > 0,
    staleTime: 5 * 60_000,
  });
  const usar = useCambiarObra(obra.id, (s: SugerenciaParecido) => api.usarParecido(obra.id, s.clave, s.producto.id));
  const [no, setNo] = useState<string[]>(() => leerNo(obra.id));
  const id = (s: SugerenciaParecido) => `${s.clave}:${s.producto.id}`;
  const enLista = new Set(obra.lista.map((l) => l.clave));
  const visibles = (data ?? []).filter((s) => enLista.has(s.clave) && !no.includes(id(s)));
  if (!visibles.length) return null;

  const descartar = (s: SugerenciaParecido) => {
    const nuevos = [...no, id(s)].slice(-200);
    setNo(nuevos);
    localStorage.setItem(claveNo(obra.id), JSON.stringify(nuevos));
  };

  return (
    <section className={`${TARJETA} overflow-hidden`} aria-label="Productos parecidos del catálogo">
      <div className="flex items-start gap-3 border-b border-borde bg-acento-fondo px-4 py-3">
        <Sparkles size={18} className="mt-0.5 shrink-0 text-acento-texto" aria-hidden />
        <div className="text-sm">
          <p className="font-semibold">
            {visibles.length === 1
              ? 'Encontré un producto del catálogo para un material que no estaba'
              : `Encontré productos del catálogo para ${visibles.length} materiales que no estaban`}
          </p>
          <p className="text-tenue">Son productos reales, con foto y precio de referencia. Tú decides si los usas.</p>
        </div>
      </div>
      <ul className="divide-y divide-borde">
        {visibles.map((s) => (
          <li key={id(s)} className="space-y-2 px-4 py-3">
            <p className="text-xs text-tenue">
              Pediste: <span className="font-semibold text-texto">{s.pedido}</span>
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Parecido producto={s.producto} coincide={s.coincide} falta={s.falta} exacto={s.exacto} />
              <div className="flex w-full gap-2 sm:w-auto">
                <Boton
                  estilo="marca"
                  className="flex-1 sm:flex-none"
                  cargando={usar.isPending && usar.variables?.clave === s.clave}
                  onClick={() => usar.mutate(s)}
                >
                  <Check size={16} aria-hidden /> Usar este
                </Boton>
                <Boton estilo="borde" className="flex-1 sm:flex-none" onClick={() => descartar(s)}>
                  <X size={16} aria-hidden /> Dejar el mío
                </Boton>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Aviso error={usar.error} />
    </section>
  );
}
