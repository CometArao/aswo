import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import {
  leerCarga,
  lineaDeProducto,
  separarFilas,
  type Carga,
  type CruceCatalogo,
  type LineaLista,
  type MaterialElegido,
} from '@aswo/contracts';
import { api } from '../../lib/api';
import { leerPlanilla, TIPOS_PLANILLA } from '../../lib/planilla';
import { numero, pesos } from '../../ui/formato';
import { Aviso, Boton, CAJA, Ventana } from '../../ui/piezas';
import { FotoProducto } from '../catalogo/buscador';

/** Con esto basta para tratar un mensaje como una lista y no como una pregunta. */
const MINIMO = 3;

/** Lista pegada en la conversación. null = es un mensaje normal. */
export function listaPegada(texto: string): Carga | null {
  const filas = separarFilas(texto);
  if (filas.length < MINIMO) return null;
  const carga = leerCarga(filas);
  return carga.materiales.length >= MINIMO && carga.materiales.length > carga.omitidas.length ? carga : null;
}

/** La cantidad y la unidad son las que pidió la persona; el resto viene del catálogo. */
function lineaCargada(m: MaterialElegido, cruce: CruceCatalogo): LineaLista {
  if (!cruce) return { ...m, clave: crypto.randomUUID(), referencia: null };
  const linea = lineaDeProducto(cruce.producto, m.cantidad);
  return { ...linea, unidad: m.unidad, nota: [m.nota, linea.nota].filter(Boolean).join('. ').slice(0, 1000) };
}

const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Cada fila con su producto del catálogo. Los que solo se parecen los confirma la persona. */
function Revision({
  carga,
  agregar,
  cambiar,
}: {
  carga: Carga;
  agregar: (lineas: LineaLista[]) => void;
  cambiar: () => void;
}) {
  const { materiales, omitidas } = carga;
  const nombres = materiales.map((m) => m.nombre);
  const { data: cruces, isPending, error, refetch } = useQuery({
    queryKey: ['cruce-catalogo', nombres],
    queryFn: () => api.cruzarCatalogo(nombres),
    staleTime: 10 * 60_000,
  });
  const [aceptados, setAceptados] = useState<ReadonlySet<number>>(new Set());
  const marcar = (filas: number[], usar: boolean) =>
    setAceptados((antes) => {
      const nuevos = new Set(antes);
      for (const i of filas) usar ? nuevos.add(i) : nuevos.delete(i);
      return nuevos;
    });
  const filas = materiales.map((m, i) => ({ m, i, cruce: cruces?.[i] ?? null }));
  const exactos = filas.filter((f) => f.cruce?.exacto).length;
  const parecidos = filas.filter((f) => f.cruce && !f.cruce.exacto);
  const fuera = filas.length - exactos - parecidos.length;
  const sinConfirmar = parecidos.filter((f) => !aceptados.has(f.i));

  return (
    <div className="space-y-4 text-sm">
      {isPending ? (
        <p role="status" className="flex items-center gap-2 text-tenue">
          <LoaderCircle size={16} className="animate-spin" aria-hidden />
          Buscando {contar(filas.length, 'material', 'materiales')} en el catálogo…
        </p>
      ) : error ? (
        <div className="space-y-2">
          <Aviso error={error} />
          <Boton estilo="borde" onClick={() => void refetch()}>
            Buscar de nuevo en el catálogo
          </Boton>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>
            <strong>{exactos} en el catálogo</strong>
            {parecidos.length ? `, ${contar(parecidos.length, 'parecido', 'parecidos')}` : ''}
            {fuera ? `, ${fuera} fuera del catálogo` : ''}
          </p>
          {sinConfirmar.length > 1 ? (
            <Boton estilo="borde" onClick={() => marcar(sinConfirmar.map((f) => f.i), true)}>
              Usar los {sinConfirmar.length} parecidos
            </Boton>
          ) : null}
        </div>
      )}
      <ul className="max-h-96 divide-y divide-borde overflow-y-auto rounded-lg border border-borde">
        {filas.map(({ m, i, cruce }) => {
          const usado = cruce && (cruce.exacto || aceptados.has(i)) ? cruce.producto : null;
          return (
            <li key={i} className="flex items-start gap-3 px-3 py-2.5">
              <FotoProducto url={usado?.imagen} />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-semibold break-words">{m.nombre}</p>
                {m.nota ? <p className="text-xs break-words text-tenue">{m.nota}</p> : null}
                {cruce?.exacto ? (
                  <p className="text-xs text-emerald-700">
                    En el catálogo
                    {cruce.producto.precio ? `, ${pesos(cruce.producto.precio)} de referencia` : ', sin precio de referencia'}
                    {cruce.producto.imagen ? '' : ', sin foto'}
                  </p>
                ) : cruce ? (
                  <label className="flex cursor-pointer items-start gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={aceptados.has(i)}
                      onChange={(e) => marcar([i], e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-marca"
                    />
                    <span className="min-w-0 break-words text-amber-800">
                      Usar el parecido: {cruce.producto.nombre}
                      {cruce.producto.precio ? `, ${pesos(cruce.producto.precio)}` : ''}
                    </span>
                  </label>
                ) : cruces ? (
                  <p className="text-xs text-tenue">Fuera del catálogo. Igual se cotiza con los proveedores.</p>
                ) : null}
              </div>
              <span className="shrink-0 text-tenue">
                {numero(m.cantidad)} {m.unidad}
              </span>
            </li>
          );
        })}
      </ul>
      {omitidas.length ? (
        <details className="rounded-lg bg-acento-fondo p-3">
          <summary className="font-semibold">
            {contar(omitidas.length, 'fila no se cargó', 'filas no se cargaron')}: falta el nombre o la cantidad
          </summary>
          <ul className="mt-2 list-disc pl-5">
            {omitidas.slice(0, 20).map((o, i) => (
              <li key={i} className="break-words">
                {o}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Boton
          disabled={isPending}
          onClick={() =>
            agregar(filas.map(({ m, i, cruce }) => lineaCargada(m, cruce?.exacto || aceptados.has(i) ? cruce : null)))
          }
        >
          Agregar {contar(filas.length, 'material', 'materiales')}
        </Boton>
        <Boton estilo="borde" onClick={cambiar}>
          Cambiar la lista
        </Boton>
      </div>
    </div>
  );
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
        <Revision
          carga={carga}
          agregar={(lineas) => {
            agregar(lineas);
            cerrar();
          }}
          cambiar={() => setCarga(null)}
        />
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
