import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { Aviso, Boton, Cargando, TARJETA } from '../../ui/piezas';

/** Separa el PDF en partidas en este equipo. Es el mismo código que usa el servidor antes de llamar a la IA. */
async function separar(archivo: Blob) {
  const [{ extractText, getDocumentProxy }, { segmentarDocumento }] = await Promise.all([
    import('unpdf'),
    import('@aswo/core'),
  ]);
  const pdf = await getDocumentProxy(new Uint8Array(await archivo.arrayBuffer()));
  const { text } = await extractText(pdf, { mergePages: false });
  const conTexto = text.filter((p) => p.trim().length >= 60).length;
  const capitulos: Array<{ nombre: string; partidas: Array<{ orden: number; codigo: string; titulo: string; pagina: number }> }> = [];
  const { partidas } = segmentarDocumento(text);
  for (const p of partidas) {
    const nombre = [p.capituloCodigo, p.capituloTitulo].filter(Boolean).join('. ') || 'Partidas';
    if (capitulos.at(-1)?.nombre !== nombre) capitulos.push({ nombre, partidas: [] });
    capitulos.at(-1)!.partidas.push({ orden: p.orden, codigo: p.codigo, titulo: p.titulo, pagina: p.paginaInicio });
  }
  return { paginas: text.length, escaneado: conTexto < text.length / 2, total: partidas.length, capitulos };
}

/** Un PDF que espera internet, con lo que se puede adelantar sin señal. */
export function PdfEnEspera({ id, archivo, quitar }: { id: string; archivo: File; quitar?: () => void }) {
  const { data, error } = useQuery({
    queryKey: ['lectura-local', id],
    queryFn: () => separar(archivo),
    staleTime: Infinity,
    retry: false,
  });
  return (
    <section className={`${TARJETA} space-y-3 p-4 text-sm`}>
      <div className="flex items-start gap-3">
        <FileText size={20} className="mt-0.5 shrink-0 text-acento-texto" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{archivo.name}</p>
          <p className="text-tenue">Guardado en este equipo. Se sube solo cuando vuelva internet.</p>
        </div>
        {quitar ? (
          <Boton estilo="borde" onClick={quitar}>
            Quitar
          </Boton>
        ) : null}
      </div>
      {error ? <Aviso error="No pude leer el PDF en este equipo. Lo leo completo cuando se suba." /> : null}
      {!data && !error ? <Cargando texto="Separando las partidas en este equipo…" /> : null}
      {data && !data.total ? (
        <p>
          {data.escaneado
            ? 'Es un PDF escaneado: para leerlo necesito internet.'
            : `Tiene ${data.paginas} páginas, pero no encontré partidas numeradas. Lo leo completo cuando vuelva internet.`}
        </p>
      ) : null}
      {data?.total ? (
        <>
          <p>
            <strong>
              Encontré {data.total} {data.total === 1 ? 'partida' : 'partidas'} en {data.paginas}{' '}
              {data.paginas === 1 ? 'página' : 'páginas'}.
            </strong>{' '}
            Es una lectura previa: los materiales, las cantidades y las alertas los saco cuando vuelva internet.
          </p>
          <div className="space-y-2">
            {data.capitulos.map((c, i) => (
              <details key={i} open={i === 0} className="rounded-xl border border-borde">
                <summary className="min-h-11 cursor-pointer px-3 py-2.5 font-semibold">
                  {c.nombre} ({c.partidas.length})
                </summary>
                <ul className="divide-y divide-borde border-t border-borde">
                  {c.partidas.map((p) => (
                    <li key={p.orden} className="flex justify-between gap-3 px-3 py-2">
                      <span className="min-w-0 break-words">
                        <span className="font-semibold">{p.codigo}</span> {p.titulo}
                      </span>
                      <span className="shrink-0 text-tenue">pág. {p.pagina}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
