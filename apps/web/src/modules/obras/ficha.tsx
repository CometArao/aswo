import { CircleAlert, CircleCheck, CircleDashed, FileText, Landmark, Pencil, Plus, Sheet, TriangleAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  CAMPOS_OBRA,
  CAMPOS_PARTIDA,
  NIVELES,
  type Alternativa,
  type Avance,
  type Campo as CampoFicha,
  type Cubicacion,
  type Dato,
  type DatoPersona,
  type Nivel,
  type Partida,
  type VistaObra,
} from '@aswo/contracts';
import { leerNumero } from '@aswo/contracts';
import { api } from '../../lib/api';
import { Aviso, Boton, CAJA, Campo, Ventana } from '../../ui/piezas';
import { PanelCubicacion } from './cubicacion';
import { useCambiarObra } from './usar-obra';

type Clave = DatoPersona['campo'];
interface Editando {
  partida: string | null;
  campo: Clave;
  nombre: string;
  dato: Dato;
}

const ACCION: Record<Nivel, string> = { cubicar: 'Cubicar', cotizar: 'Cotizar', comprar: 'Comprar' };

const texto = ({ valor, unidad }: Pick<Alternativa, 'valor' | 'unidad'>) =>
  `${typeof valor === 'number' ? valor.toLocaleString('es-CL') : valor}${unidad ? ` ${unidad}` : ''}`;

export function Progreso({ avance }: { avance: Avance }) {
  const logrado = avance.listaPara ? NIVELES.indexOf(avance.listaPara) : -1;
  return (
    <ol className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-3" aria-label="Avance de la obra">
      {NIVELES.map((n, i) => {
        const faltan = avance.pendientes.filter((p) => NIVELES.indexOf(p.nivel) <= i).length;
        const lista = i <= logrado;
        return (
          <li
            key={n}
            className={`rounded-xl border p-2.5 sm:p-3 ${lista ? 'border-emerald-200 bg-emerald-50' : 'border-borde bg-white'}`}
          >
            <span className="flex items-center gap-1.5 text-sm font-bold">
              {lista ? (
                <CircleCheck size={16} className="text-emerald-700" aria-hidden />
              ) : (
                <CircleDashed size={16} className="text-tenue" aria-hidden />
              )}
              {ACCION[n]}
            </span>
            <span className="text-xs text-tenue">
              {lista ? 'Datos completos' : `${faltan === 1 ? 'Falta 1 dato' : `Faltan ${faltan} datos`}`}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Fila({
  nombre,
  dato,
  opcional,
  editar,
}: {
  nombre: string;
  dato: Dato;
  opcional: boolean;
  editar: () => void;
}) {
  return (
    <li className="flex items-start gap-3 px-4 py-3 text-sm">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-tenue">{nombre}</p>
        {dato.estado === 'falta' && opcional ? (
          <p className="text-tenue">El documento no lo indica (opcional)</p>
        ) : dato.estado === 'falta' ? (
          <p className="flex items-center gap-1.5 text-acento-texto">
            <CircleAlert size={14} aria-hidden /> Falta
          </p>
        ) : dato.estado === 'conflicto' ? (
          <div className="text-red-700">
            <p className="flex items-center gap-1.5 font-semibold">
              <TriangleAlert size={14} aria-hidden /> Los documentos dan valores distintos
            </p>
            <p>{dato.alternativas.map(texto).join(' · ')}</p>
          </div>
        ) : (
          <>
            <p className="break-words whitespace-pre-line">{texto(dato)}</p>
            {dato.origen.tipo === 'documento' ? (
              <details className="text-xs text-tenue">
                <summary className="inline-flex items-center gap-1 py-1 underline-offset-2 hover:underline">
                  <FileText size={12} aria-hidden /> Página {dato.origen.pagina}
                </summary>
                <blockquote className="border-l-2 border-acento pl-2 italic">{dato.origen.cita}</blockquote>
              </details>
            ) : dato.origen.tipo === 'itemizado' ? (
              <p className="flex items-center gap-1 text-xs text-tenue">
                <Sheet size={12} aria-hidden /> Itemizado, fila {dato.origen.fila}: {dato.origen.cita}
              </p>
            ) : dato.origen.tipo === 'licitacion' ? (
              <details className="text-xs text-tenue">
                <summary className="inline-flex items-center gap-1 py-1 underline-offset-2 hover:underline">
                  <Landmark size={12} aria-hidden /> Licitación {dato.origen.codigo}
                  {dato.origen.item ? `, ítem ${dato.origen.item}` : ''}
                </summary>
                <blockquote className="border-l-2 border-acento pl-2 italic">{dato.origen.cita}</blockquote>
              </details>
            ) : (
              <p className="text-xs text-emerald-800">Confirmado por tu equipo</p>
            )}
          </>
        )}
      </div>
      <button
        type="button"
        onClick={editar}
        aria-label={`${dato.estado === 'falta' ? 'Completar' : 'Cambiar'}: ${nombre}`}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-tenue hover:bg-suave hover:text-marca"
      >
        <Pencil size={16} />
      </button>
    </li>
  );
}

function Editor({ obra, editando, cerrar }: { obra: string; editando: Editando; cerrar: () => void }) {
  const { partida, campo, nombre, dato } = editando;
  const guardar = useCambiarObra(obra, (d: Pick<DatoPersona, 'valor' | 'unidad'>) =>
    api.guardarDato(obra, { partida, campo, ...d }),
  );
  const enviar = (d: Pick<DatoPersona, 'valor' | 'unidad'>) => guardar.mutate(d, { onSuccess: cerrar });
  const actual = 'valor' in dato ? dato : null;
  const conUnidad = campo === 'cantidad';
  const alEnviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const valor = String(f.get('valor'));
    enviar({ valor: conUnidad ? (leerNumero(valor) ?? valor) : valor, unidad: String(f.get('unidad') ?? '') || null });
  };
  return (
    <Ventana titulo={nombre} cerrar={cerrar}>
      {dato.estado === 'conflicto' ? (
        <div className="mb-4 space-y-2">
          <p className="text-sm text-tenue">Elige el valor correcto o escribe otro.</p>
          {dato.alternativas.map((a, i) => (
            <button
              key={i}
              type="button"
              disabled={guardar.isPending}
              onClick={() => enviar({ valor: a.valor, unidad: a.unidad })}
              className="w-full rounded-lg border border-borde p-3 text-left text-sm hover:border-marca"
            >
              <span className="font-semibold">{texto(a)}</span>
              {a.origen.tipo === 'documento' ? (
                <span className="block text-xs text-tenue">
                  Página {a.origen.pagina}: {a.origen.cita}
                </span>
              ) : a.origen.tipo === 'itemizado' ? (
                <span className="block text-xs text-tenue">
                  Itemizado, fila {a.origen.fila}: {a.origen.cita}
                </span>
              ) : a.origen.tipo === 'licitacion' ? (
                <span className="block text-xs text-tenue">
                  Licitación {a.origen.codigo}: {a.origen.cita}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
      <form onSubmit={alEnviar} className="space-y-4">
        {conUnidad ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
            <Campo
              etiqueta="Cantidad"
              name="valor"
              inputMode="decimal"
              defaultValue={actual ? texto({ valor: actual.valor, unidad: null }) : ''}
              required
            />
            <Campo
              etiqueta="Unidad"
              name="unidad"
              maxLength={20}
              placeholder="m²"
              defaultValue={actual?.unidad ?? ''}
              required
            />
          </div>
        ) : (
          <textarea
            name="valor"
            aria-label={nombre}
            rows={4}
            maxLength={2000}
            required
            defaultValue={actual ? texto(actual) : ''}
            className={`${CAJA} py-2.5`}
          />
        )}
        <Aviso error={guardar.error} />
        <Boton type="submit" cargando={guardar.isPending} className="w-full">
          Guardar
        </Boton>
      </form>
    </Ventana>
  );
}

function NuevaPartida({ obra, cerrar }: { obra: string; cerrar: () => void }) {
  const sumar = useCambiarObra(obra, (d: { codigo: string; nombre: string }) => api.sumarPartida(obra, d));
  return (
    <Ventana titulo="Nueva partida" cerrar={cerrar}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const datos = { codigo: String(f.get('codigo')), nombre: String(f.get('nombre')) };
          sumar.mutate(datos, { onSuccess: cerrar });
        }}
      >
        <Campo etiqueta="Código" name="codigo" maxLength={30} placeholder="C.5.1" required />
        <Campo etiqueta="Nombre" name="nombre" maxLength={200} placeholder="Aislación de cielo" required />
        <Aviso error={sumar.error} />
        <Boton type="submit" cargando={sumar.isPending} className="w-full">
          Agregar
        </Boton>
      </form>
    </Ventana>
  );
}

function TarjetaPartida({
  obra,
  partida,
  avance,
  cubicacion,
  abierta,
  editar,
}: {
  obra: string;
  partida: Partida;
  avance: Avance;
  cubicacion: Cubicacion | undefined;
  abierta: boolean;
  editar: (e: Editando) => void;
}) {
  const aprobar = useCambiarObra(obra, () => api.aprobarDiseno(obra, partida.codigo));
  const faltan = avance.pendientes.filter((p) => p.partida === partida.codigo).length;
  return (
    <details open={abierta} className="rounded-xl border border-borde bg-white">
      <summary className="flex min-h-14 items-center gap-3 px-4 py-3">
        <span className="min-w-0 flex-1">
          <span className="text-xs font-semibold text-tenue">{partida.codigo}</span>
          <span className="block font-semibold">{partida.nombre}</span>
        </span>
        <span className={`shrink-0 text-xs font-semibold ${faltan ? 'text-acento-texto' : 'text-emerald-800'}`}>
          {faltan ? `${faltan} por completar` : 'Completa'}
        </span>
      </summary>
      {partida.tipo === 'por_disenar' ? (
        <div className="mx-4 mb-3 space-y-2 rounded-lg bg-acento-fondo p-3 text-sm">
          <p>El documento pide que alguien proponga o confirme esta solución. Por ahora solo se puede estimar.</p>
          <Aviso error={aprobar.error} />
          <Boton estilo="marca" cargando={aprobar.isPending} onClick={() => aprobar.mutate(undefined)}>
            El diseño ya fue aprobado
          </Boton>
        </div>
      ) : null}
      <ul className="divide-y divide-borde border-t border-borde">
        {Object.entries<CampoFicha>(CAMPOS_PARTIDA).map(([clave, { nombre, opcional }]) => {
          const campo = clave as keyof typeof CAMPOS_PARTIDA;
          const dato = partida.datos[campo];
          return (
            <Fila
              key={campo}
              nombre={nombre}
              dato={dato}
              opcional={Boolean(opcional)}
              editar={() => editar({ partida: partida.codigo, campo, nombre, dato })}
            />
          );
        })}
      </ul>
      {cubicacion ? <PanelCubicacion obra={obra} cubicacion={cubicacion} /> : null}
    </details>
  );
}

/** Las cantidades suelen venir en los planos: se completan todas aquí, sin abrir cada partida. */
function Cantidades({ obra, partidas, unidades }: { obra: string; partidas: Partida[]; unidades: Map<string, string | null> }) {
  const guardar = useCambiarObra(obra, (d: DatoPersona) => api.guardarDato(obra, d));
  const [problema, setProblema] = useState<string | null>(null);
  if (!partidas.length) return null;
  return (
    <details open className="rounded-xl border border-borde bg-white">
      <summary className="px-4 py-3">
        <span className="font-bold">
          {partidas.length === 1 ? 'Falta 1 cantidad' : `Faltan ${partidas.length} cantidades`}
        </span>
        <span className="block text-sm text-tenue">
          El documento no las indica. Suelen estar en los planos o en el itemizado.
        </span>
      </summary>
      <div className="px-4">
        <Aviso error={problema ?? guardar.error} />
      </div>
      <ul className="max-h-96 divide-y divide-borde overflow-y-auto border-t border-borde">
        {partidas.map((p) => (
          <li key={p.codigo}>
            <form
              className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const valor = leerNumero(String(f.get('cantidad')));
                const unidad = String(f.get('unidad')).trim();
                if (!valor || !unidad) return setProblema('Escribe un número y su unidad.');
                setProblema(null);
                guardar.mutate({ partida: p.codigo, campo: 'cantidad', valor, unidad });
              }}
            >
              <span className="min-w-40 flex-1 break-words">
                <span className="text-tenue">{p.codigo}</span> {p.nombre}
              </span>
              <input
                name="cantidad"
                inputMode="decimal"
                aria-label={`Cantidad de ${p.nombre}`}
                placeholder="Cantidad"
                className={`${CAJA} h-11 w-24`}
              />
              <input
                name="unidad"
                maxLength={20}
                aria-label={`Unidad de ${p.nombre}`}
                placeholder="m²"
                defaultValue={unidades.get(p.codigo) ?? ''}
                className={`${CAJA} h-11 w-20`}
              />
              <Boton
                type="submit"
                estilo="borde"
                cargando={guardar.isPending && guardar.variables?.partida === p.codigo}
                disabled={guardar.isPending}
              >
                Guardar
              </Boton>
            </form>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Ficha({ obra }: { obra: VistaObra }) {
  const [editando, setEditando] = useState<Editando | null>(null);
  const [sumando, setSumando] = useState(false);
  const { ficha, avance, descartes } = obra;
  /** La unidad que pide el itemizado, aunque venga sin cantidad. */
  const unidades = new Map(obra.itemizado?.asignadas.map((a) => [a.partida, a.item.unidad]));
  return (
    <div className="space-y-5">
      <Progreso avance={avance} />

      <Cantidades obra={obra.id} unidades={unidades} partidas={ficha.partidas.filter((p) => p.datos.cantidad.estado === 'falta')} />

      <section className="rounded-xl border border-borde bg-white">
        <h2 className="border-b border-borde px-4 py-3 font-bold">Datos de la obra</h2>
        <ul className="divide-y divide-borde">
          {Object.entries<CampoFicha>(CAMPOS_OBRA).map(([clave, { nombre, opcional }]) => {
            const campo = clave as keyof typeof CAMPOS_OBRA;
            const dato = ficha.obra[campo];
            return (
              <Fila
                key={campo}
                nombre={nombre}
                dato={dato}
                opcional={Boolean(opcional)}
                editar={() => setEditando({ partida: null, campo, nombre, dato })}
              />
            );
          })}
        </ul>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-bold">Partidas</h2>
          <Boton estilo="borde" onClick={() => setSumando(true)}>
            <Plus size={16} aria-hidden />
            Agregar
          </Boton>
        </div>
        {ficha.partidas.length === 0 ? (
          <p className="rounded-xl border border-dashed border-borde bg-white p-6 text-center text-sm text-tenue">
            Agrega los trabajos que necesitan materiales.
          </p>
        ) : null}
        {ficha.partidas.map((p) => (
          <TarjetaPartida
            key={p.codigo}
            obra={obra.id}
            partida={p}
            avance={avance}
            cubicacion={obra.cubicaciones.find((c) => c.partida === p.codigo)}
            abierta={ficha.partidas.length === 1}
            editar={setEditando}
          />
        ))}
      </section>

      {descartes.length ? (
        <details className="rounded-xl border border-borde bg-white p-4 text-sm">
          <summary className="font-semibold">
            {descartes.length === 1 ? '1 dato descartado' : `${descartes.length} datos descartados`} por falta de
            respaldo
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-tenue">
            {descartes.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </details>
      ) : null}

      {editando ? <Editor obra={obra.id} editando={editando} cerrar={() => setEditando(null)} /> : null}
      {sumando ? <NuevaPartida obra={obra.id} cerrar={() => setSumando(false)} /> : null}
    </div>
  );
}
