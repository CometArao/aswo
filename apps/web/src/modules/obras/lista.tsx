import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, FileUp, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { ResumenObra } from '@aswo/contracts';
import { api } from '../../lib/api';
import { Aviso, Boton, Campo, Cargando, Ventana } from '../../ui/piezas';

const LISTA = { cubicar: 'Lista para cubicar', cotizar: 'Lista para cotizar', comprar: 'Lista para comprar' };

function Estado({ obra }: { obra: ResumenObra }) {
  const [texto, color] =
    obra.estado === 'leyendo'
      ? ['Leyendo documento', 'bg-borde text-texto']
      : obra.estado === 'error'
        ? ['No se pudo leer', 'bg-red-50 text-red-700']
        : obra.listaPara
          ? [LISTA[obra.listaPara], 'bg-emerald-50 text-emerald-800']
          : ['Faltan datos', 'bg-acento-fondo text-acento-texto'];
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>{texto}</span>;
}

function NuevaObra({ cerrar }: { cerrar: () => void }) {
  const ir = useNavigate();
  const cache = useQueryClient();
  const [archivo, setArchivo] = useState<File | null>(null);
  const crear = useMutation({
    mutationFn: (nombre: string) => api.crearObra(nombre, archivo),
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
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-borde bg-suave p-6 text-center text-sm hover:border-marca has-focus-visible:outline-3 has-focus-visible:outline-acento">
          <FileUp size={28} className="text-tenue" aria-hidden />
          <span className="font-semibold break-all">{archivo?.name ?? 'Sube la especificación técnica (opcional)'}</span>
          <span className="text-xs text-tenue">
            PDF de hasta 20 MB. Si no la tienes, completa los datos a mano y súbela después.
          </span>
          <input
            type="file"
            accept="application/pdf"
            className="sr-only"
            onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
          />
        </label>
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
                    {o.partidas} {o.partidas === 1 ? 'partida' : 'partidas'} · {o.pendientes} datos por completar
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
