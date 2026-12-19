import { FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { leerCarga, separarFilas, type Carga, type LineaLista } from '@aswo/contracts';
import { leerPlanilla, TIPOS_PLANILLA } from '../../lib/planilla';
import { numero } from '../../ui/formato';
import { Aviso, Boton, CAJA, Ventana } from '../../ui/piezas';

/** Con esto basta para tratar un mensaje como una lista y no como una pregunta. */
const MINIMO = 3;

/** Lista pegada en la conversación. null = es un mensaje normal. */
export function listaPegada(texto: string): Carga | null {
  const filas = separarFilas(texto);
  if (filas.length < MINIMO) return null;
  const carga = leerCarga(filas);
  return carga.materiales.length >= MINIMO && carga.materiales.length > carga.omitidas.length ? carga : null;
}

/** Muchos materiales de una vez. Se revisan antes de sumarlos a la lista. */
export function VentanaCarga({
  inicial,
  agregar,
  cerrar,
}: {
  inicial: Carga | null;
  agregar: (lineas: LineaLista[]) => void;
  cerrar: () => void;
}) {
  const [carga, setCarga] = useState(inicial);
  const [problema, setProblema] = useState<string | null>(null);
  const revisar = async (leer: () => Carga | Promise<Carga>) => {
    try {
      const c = await leer();
      setCarga(c.materiales.length ? c : null);
      setProblema(c.materiales.length ? null : 'No encontramos materiales con su cantidad. Revisa las columnas.');
    } catch (e) {
      setProblema((e as Error).message);
    }
  };

  return (
    <Ventana titulo="Cargar una lista" cerrar={cerrar}>
      {carga ? (
        <div className="space-y-4 text-sm">
          <ul className="max-h-72 divide-y divide-borde overflow-y-auto rounded-lg border border-borde">
            {carga.materiales.map((m, i) => (
              <li key={i} className="flex justify-between gap-3 px-3 py-2">
                <span className="min-w-0 break-words">
                  <span className="font-semibold">{m.nombre}</span>
                  {m.nota ? <span className="block text-xs text-tenue">{m.nota}</span> : null}
                </span>
                <span className="shrink-0 text-tenue">
                  {numero(m.cantidad)} {m.unidad}
                </span>
              </li>
            ))}
          </ul>
          {carga.omitidas.length ? (
            <details className="rounded-lg bg-acento-fondo p-3">
              <summary className="font-semibold">
                {carga.omitidas.length === 1 ? '1 fila no se cargó' : `${carga.omitidas.length} filas no se cargaron`}:
                falta el nombre o la cantidad
              </summary>
              <ul className="mt-2 list-disc pl-5">
                {carga.omitidas.slice(0, 20).map((o, i) => (
                  <li key={i} className="break-words">
                    {o}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Boton
              onClick={() => {
                agregar(carga.materiales.map((m) => ({ ...m, clave: crypto.randomUUID(), referencia: null })));
                cerrar();
              }}
            >
              Agregar {carga.materiales.length === 1 ? '1 material' : `${carga.materiales.length} materiales`}
            </Boton>
            <Boton estilo="borde" onClick={() => setCarga(null)}>
              Cambiar la lista
            </Boton>
          </div>
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const texto = String(new FormData(e.currentTarget).get('lista'));
            void revisar(() => leerCarga(separarFilas(texto)));
          }}
        >
          <label className="block text-sm font-semibold text-texto">
            <span className="mb-1.5 block">Pega tu lista</span>
            <textarea
              name="lista"
              rows={6}
              required
              placeholder={'20 sacos de cemento\n15 planchas OSB 11,1 mm\n3 cajas de tornillos'}
              className={`${CAJA} py-2.5 font-normal`}
            />
          </label>
          <Aviso error={problema} />
          <div className="flex flex-wrap gap-2">
            <Boton type="submit">Revisar</Boton>
            <label className="relative inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-borde px-4 text-sm font-semibold hover:bg-suave has-focus-visible:outline-3 has-focus-visible:outline-acento">
              <FileSpreadsheet size={16} aria-hidden />
              Subir Excel o CSV
              <input
                type="file"
                accept={TIPOS_PLANILLA}
                className="sr-only"
                onChange={(e) => {
                  const archivo = e.target.files?.[0];
                  e.target.value = '';
                  if (archivo) void revisar(() => leerPlanilla(archivo));
                }}
              />
            </label>
          </div>
          <p className="text-xs text-tenue">
            En una planilla, usa las columnas Material, Cantidad y Unidad. También puedes copiar y pegar las celdas.
          </p>
        </form>
      )}
    </Ventana>
  );
}
