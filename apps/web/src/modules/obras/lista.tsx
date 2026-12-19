import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, FileUp, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { ResumenObra } from '@aswo/contracts';
import { api } from '../../lib/api';
import { Aviso, Boton, Campo, Cargando, Ventana } from '../../ui/piezas';

const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

const TIPOS = {
  materiales: { nombre: 'Elegir los materiales', texto: 'Del catálogo, a mano o con ayuda del agente.' },
  especificacion: { nombre: 'Tengo especificación técnica', texto: 'La IA la lee y prepara la ficha.' },
} as const;

const LISTA = { cubicar: 'Lista para cubicar', cotizar: 'Lista para cotizar', comprar: 'Lista para comprar' };

function Estado({ obra }: { obra: ResumenObra }) {
  const [texto, color] =
    obra.estado === 'leyendo'
      ? ['Leyendo documento', 'bg-borde text-texto']
      : obra.estado === 'error'
        ? ['No se pudo leer', 'bg-red-50 text-red-700']
        : !obra.partidas
          ? obra.materiales
            ? ['Lista para cotizar', 'bg-emerald-50 text-emerald-800']
            : ['Elige los materiales', 'bg-acento-fondo text-acento-texto']
          : obra.listaPara
            ? [LISTA[obra.listaPara], 'bg-emerald-50 text-emerald-800']
            : ['Faltan datos', 'bg-acento-fondo text-acento-texto'];
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>{texto}</span>;
}

function NuevaObra({ cerrar }: { cerrar: () => void }) {
  const ir = useNavigate();
  const cache = useQueryClient();
  const [tipo, setTipo] = useState<keyof typeof TIPOS>('materiales');
  const [archivo, setArchivo] = useState<File | null>(null);
  const crear = useMutation({
    mutationFn: (nombre: string) => api.crearObra(nombre, tipo === 'especificacion' ? archivo : null),
    onSuccess: (obra) => {
      cache.setQueryData(['obra', obra.id], obra);
      void cache.invalidateQueries({ queryKey: ['obras'] });
      void ir(`/obras/${obra.id}`);
    },
  });
  return (
    <Ventana titulo="Nueva obra" cerrar={cerrar}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          crear.mutate(String(new FormData(e.currentTarget).get('nombre')));
        }}
      >
        <Campo etiqueta="Nombre de la obra" name="nombre" minLength={3} maxLength={120} required />
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-texto">¿Cómo quieres partir?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(TIPOS).map(([clave, { nombre, texto }]) => (
              <label
                key={clave}
                className="cursor-pointer rounded-xl border-2 border-borde p-3 text-sm has-checked:border-marca has-checked:bg-suave has-focus-visible:outline-3 has-focus-visible:outline-acento"
              >
                <input
                  type="radio"
                  name="tipo"
                  className="sr-only"
                  checked={tipo === clave}
                  onChange={() => setTipo(clave as keyof typeof TIPOS)}
                />
                <span className="block font-semibold">{nombre}</span>
                <span className="text-xs text-tenue">{texto}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {tipo === 'especificacion' ? (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-borde bg-suave p-6 text-center text-sm hover:border-marca has-focus-visible:outline-3 has-focus-visible:outline-acento">
            <FileUp size={28} className="text-tenue" aria-hidden />
            <span className="font-semibold break-all">{archivo?.name ?? 'Sube la especificación técnica'}</span>
            <span className="text-xs text-tenue">
              PDF de hasta 20 MB.
            </span>
            <input
              type="file"
              accept="application/pdf"
              required
              className="sr-only"
              onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
            />
          </label>
        ) : null}
        <Aviso error={crear.error} />
        <Boton type="submit" cargando={crear.isPending} className="h-12 w-full">
          Crear obra
        </Boton>
      </form>
    </Ventana>
  );
}

export function PaginaObras() {
  const [creando, setCreando] = useState(false);
  const obras = useQuery({
    queryKey: ['obras'],
    queryFn: api.obras,
    refetchInterval: (q) => (q.state.data?.some((o) => o.estado === 'leyendo') ? 4000 : false),
  });
  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Obras</h1>
        <Boton onClick={() => setCreando(true)}>
          <Plus size={18} aria-hidden />
          Nueva obra
        </Boton>
      </div>
      <Aviso error={obras.error} />
      {obras.isPending ? <Cargando /> : null}
      {obras.data?.length === 0 ? (
        <p className="rounded-xl border border-dashed border-borde bg-white p-10 text-center text-sm text-tenue">
          Todavía no tienes obras. Crea la primera; la especificación técnica puedes subirla ahora o después.
        </p>
      ) : null}
      {obras.data?.length ? (
        <ul className="divide-y divide-borde overflow-hidden rounded-xl border border-borde bg-white">
          {obras.data.map((o) => (
            <li key={o.id}>
              <Link to={`/obras/${o.id}`} className="flex items-center gap-3 p-4 -outline-offset-2 hover:bg-suave">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{o.nombre}</span>
                  <span className="text-sm text-tenue">
                    {[
                      o.materiales || !o.partidas ? contar(o.materiales, 'material', 'materiales') : null,
                      o.partidas ? contar(o.partidas, 'partida', 'partidas') : null,
                      o.partidas && o.pendientes ? `${contar(o.pendientes, 'dato', 'datos')} por completar` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <Estado obra={o} />
                <ChevronRight size={18} className="shrink-0 text-tenue" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {creando ? <NuevaObra cerrar={() => setCreando(false)} /> : null}
    </main>
  );
}
