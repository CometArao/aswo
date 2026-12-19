import { CircleAlert, CircleCheck, CircleDashed, FileText, Pencil, Plus, TriangleAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  CAMPOS_OBRA,
  CAMPOS_PARTIDA,
  NIVELES,
  type Alternativa,
  type Avance,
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

function Fila({ nombre, dato, editar }: { nombre: string; dato: Dato; editar: () => void }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3 text-sm">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-tenue">{nombre}</p>
        {dato.estado === 'falta' ? (
          <p className="flex items-center gap-1.5 text-acento-texto">
            <CircleAlert size={14} aria-hidden /> Falta
          </p>
        ) : dato.estado === 'conflicto' ? (
          <div className="text-red-700">
            <p className="flex items-center gap-1.5 font-semibold">
              <TriangleAlert size={14} aria-hidden /> El documento da valores distintos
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
        {Object.entries(CAMPOS_PARTIDA).map(([clave, { nombre }]) => {
          const campo = clave as keyof typeof CAMPOS_PARTIDA;
          const dato = partida.datos[campo];
          return (
            <Fila
              key={campo}
              nombre={nombre}
              dato={dato}
              editar={() => editar({ partida: partida.codigo, campo, nombre, dato })}
            />
          );
        })}
      </ul>
      {cubicacion ? <PanelCubicacion obra={obra} cubicacion={cubicacion} /> : null}
    </details>
  );
}

export function Ficha({ obra }: { obra: VistaObra }) {
  const [editando, setEditando] = useState<Editando | null>(null);
  const [sumando, setSumando] = useState(false);
  const { ficha, avance, descartes } = obra;
  return (
    <div className="space-y-5">
      <Progreso avance={avance} />

      <section className="rounded-xl border border-borde bg-white">
        <h2 className="border-b border-borde px-4 py-3 font-bold">Datos de la obra</h2>
        <ul className="divide-y divide-borde">
          {Object.entries(CAMPOS_OBRA).map(([clave, { nombre }]) => {
            const campo = clave as keyof typeof CAMPOS_OBRA;
            const dato = ficha.obra[campo];
            return (
              <Fila
                key={campo}
                nombre={nombre}
                dato={dato}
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
