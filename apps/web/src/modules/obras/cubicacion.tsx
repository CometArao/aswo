import { CircleCheck, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Material, type Cubicacion } from '@aswo/contracts';
import { api } from '../../lib/api';
import { Aviso, Boton, Campo, Ventana } from '../../ui/piezas';
import { leerNumero, numero } from './numeros';
import { useCambiarObra } from './usar-obra';

function EditorMaterial({
  inicial,
  guardando,
  error,
  guardar,
  cerrar,
}: {
  inicial: Material | undefined;
  guardando: boolean;
  error: Error | null;
  guardar: (m: Material) => void;
  cerrar: () => void;
}) {
  const [problema, setProblema] = useState<string | null>(null);
  const [unidad, setUnidad] = useState(inicial?.unidad ?? '');
  const [envase, setEnvase] = useState(inicial?.envase ?? '');

  const alEnviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const n = (clave: string) => leerNumero(f[clave] ?? '') ?? Number.NaN;
    const r = Material.safeParse({
      nombre: f.nombre,
      unidad: f.unidad,
      envase: f.envase,
      rendimiento: n('rendimiento'),
      capas: n('capas'),
      perdidas: n('perdidas') / 100,
      contenidoEnvase: n('contenidoEnvase'),
    });
    if (r.success) guardar(r.data);
    setProblema(r.success ? null : (r.error.issues[0]?.message ?? 'Revisa los datos.'));
  };
  const decimal = { inputMode: 'decimal', required: true } as const;

  return (
    <Ventana titulo={inicial ? 'Cambiar material' : 'Nuevo material'} cerrar={cerrar}>
      <form onSubmit={alEnviar} className="space-y-4">
        <Campo etiqueta="Material" name="nombre" maxLength={200} defaultValue={inicial?.nombre} required />
        <div className="grid grid-cols-2 gap-3">
          <Campo
            etiqueta="Se mide en"
            name="unidad"
            maxLength={40}
            placeholder="kg, m², un"
            value={unidad}
            onChange={(e) => setUnidad(e.target.value)}
            required
          />
          <Campo
            etiqueta="Se vende por"
            name="envase"
            maxLength={40}
            placeholder="saco, plancha"
            value={envase}
            onChange={(e) => setEnvase(e.target.value)}
            required
          />
          <Campo
            etiqueta="Rendimiento"
            name="rendimiento"
            ayuda={`${unidad || 'Cantidad'} por cada unidad de la partida, por capa.`}
            defaultValue={inicial && numero(inicial.rendimiento, 10)}
            {...decimal}
          />
          <Campo
            etiqueta={`Contenido por ${envase || 'envase'}`}
            name="contenidoEnvase"
            ayuda={unidad ? `En ${unidad}.` : undefined}
            defaultValue={inicial && numero(inicial.contenidoEnvase, 10)}
            {...decimal}
          />
          <Campo
            etiqueta="Capas"
            name="capas"
            ayuda="1 si la cantidad ya las suma."
            defaultValue={inicial ? numero(inicial.capas) : '1'}
            {...decimal}
          />
          <Campo
            etiqueta="Pérdidas (%)"
            name="perdidas"
            ayuda="0 si la cantidad ya las incluye."
            defaultValue={inicial && numero(inicial.perdidas * 100)}
            {...decimal}
          />
        </div>
        <Aviso error={problema ?? error} />
        <Boton type="submit" cargando={guardando} className="w-full">
          Guardar
        </Boton>
      </form>
    </Ventana>
  );
}

const ICONO = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-tenue hover:bg-white hover:text-marca';

export function PanelCubicacion({ obra, cubicacion: c }: { obra: string; cubicacion: Cubicacion }) {
  /** Posición del material que se edita; la siguiente a la última es uno nuevo. */
  const [editando, setEditando] = useState<number | null>(null);
  const guardar = useCambiarObra(obra, (materiales: Material[]) =>
    api.guardarMateriales(obra, { partida: c.partida, materiales }),
  );
  const aprobar = useCambiarObra(obra, () => api.aprobarCubicacion(obra, { partida: c.partida, huella: c.huella }));

  return (
    <section className="space-y-3 rounded-b-xl border-t border-borde bg-suave p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-bold">Cubicación</h3>
        <Boton
          estilo="borde"
          onClick={() => {
            guardar.reset();
            setEditando(c.materiales.length);
          }}
        >
          <Plus size={16} aria-hidden />
          Material
        </Boton>
      </div>

      {c.materiales.length ? (
        <ul className="divide-y divide-borde">
          {c.materiales.map((m, i) => {
            const r = c.resultado?.[i];
            return (
              <li key={i} className="flex items-start gap-1 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold break-words">{m.nombre}</p>
                  {r ? (
                    <>
                      <p>
                        <strong>{numero(r.envases)}</strong> × {m.envase} de {numero(m.contenidoEnvase)} {m.unidad}
                      </p>
                      <p className="text-xs break-words text-tenue">{r.explicacion}</p>
                    </>
                  ) : (
                    <p className="text-xs text-tenue">Se calcula cuando la partida tenga cantidad y unidad.</p>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Cambiar ${m.nombre}`}
                  className={ICONO}
                  onClick={() => {
                    guardar.reset();
                    setEditando(i);
                  }}
                >
                  <Pencil size={16} />
                </button>
                <button
                  type="button"
                  aria-label={`Quitar ${m.nombre}`}
                  className={ICONO}
                  disabled={guardar.isPending}
                  onClick={() => guardar.mutate(c.materiales.filter((_, j) => j !== i))}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {c.aprobada ? (
        <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
          <CircleCheck size={16} aria-hidden />
          Aprobada por {c.aprobada.por} el {new Date(c.aprobada.fecha).toLocaleDateString('es-CL')}
        </p>
      ) : c.impedimento ? (
        <p className="text-sm text-acento-texto">
          {c.resultado?.length ? 'Es una estimación. ' : ''}
          {c.impedimento}
        </p>
      ) : (
        <Boton cargando={aprobar.isPending} onClick={() => aprobar.mutate(undefined)}>
          Aprobar cubicación
        </Boton>
      )}
      <Aviso error={aprobar.error ?? (editando === null ? guardar.error : null)} />

      {editando !== null ? (
        <EditorMaterial
          inicial={c.materiales[editando]}
          guardando={guardar.isPending}
          error={guardar.error}
          cerrar={() => setEditando(null)}
          guardar={(m) =>
            guardar.mutate([...c.materiales.slice(0, editando), m, ...c.materiales.slice(editando + 1)], {
              onSuccess: () => setEditando(null),
            })
          }
        />
      ) : null}
    </section>
  );
}
