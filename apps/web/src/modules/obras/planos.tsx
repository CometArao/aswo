import { ArrowRight, Check, Layers, ListChecks, Ruler, TriangleAlert, Undo2, Upload } from 'lucide-react';
import { useState } from 'react';
import { MAX_PLANOS, type CrucePlano, type ParametroPlano, type PartidaPlano, type TipoLamina, type VistaObra, type VistaPlanos } from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero } from '../../ui/formato';
import { Aviso, Boton, Pestanas, TARJETA } from '../../ui/piezas';
import { useCambiarObra } from './usar-obra';

/** Si los planos fallan al crear la obra, el motivo se muestra al llegar a ella. */
export const planosFallidos = new Map<string, string>();

const MAX_DXF = 20 * 1024 * 1024;
const MAX_DWG = 10 * 1024 * 1024;

export function revisarPlanos(archivos: File[]): string | null {
  if (archivos.length > MAX_PLANOS) return `Máximo ${MAX_PLANOS} planos.`;
  const malo = archivos.find((a) => !/\.(dxf|dwg|pdf)$/i.test(a.name));
  if (malo) return `${malo.name} no es un plano DXF, DWG ni PDF. Expórtalo desde AutoCAD o Revit.`;
  const pesado = archivos.find((a) => a.size > (/\.dwg$/i.test(a.name) ? MAX_DWG : MAX_DXF));
  if (!pesado) return null;
  return /\.dwg$/i.test(pesado.name)
    ? `${pesado.name} pesa más de 10 MB. Sube solo las láminas que se miden, o expórtalas a DXF.`
    : `${pesado.name} pesa más de 20 MB.`;
}

const TIPOS: Record<TipoLamina, string> = {
  planta: 'Planta de arquitectura',
  estructura: 'Estructura',
  corte: 'Corte',
  sanitaria: 'Sanitaria',
  electrica: 'Eléctrica',
  otra: 'No se usa todavía',
};

const n = (v: number) => numero(v, 2);

/** Unidades de compra: «placa» → «placas», «bidón» → «bidones»; m³, kg y lt no cambian. */
const plural = (unidad: string, cantidad: number) =>
  cantidad === 1 || unidad.length <= 3 ? unidad : unidad.endsWith('ón') ? `${unidad.slice(0, -2)}ones` : `${unidad}s`;

function SubirPlanos({ obra, hay }: { obra: string; hay: boolean }) {
  const subir = useCambiarObra(obra, (archivos: File[]) => api.subirPlanos(obra, archivos));
  const [problema, setProblema] = useState<string | null>(null);
  const elegir = (lista: FileList | null) => {
    const archivos = [...(lista ?? [])];
    if (!archivos.length) return;
    const falla = revisarPlanos(archivos);
    setProblema(falla);
    if (!falla) subir.mutate(archivos);
  };
  return (
    <div className="space-y-2">
      <label
        className={`relative inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-4 text-sm font-semibold has-focus-visible:outline-3 has-focus-visible:outline-acento ${
          hay ? 'border border-borde bg-white hover:bg-suave' : 'bg-marca text-white hover:bg-marca-claro'
        } ${subir.isPending ? 'pointer-events-none opacity-60' : ''}`}
      >
        <Upload size={16} aria-hidden />
        {subir.isPending ? 'Midiendo los planos…' : hay ? 'Reemplazar planos' : 'Subir planos DXF, DWG o PDF'}
        <input
          type="file"
          accept=".dxf,.dwg,.pdf"
          multiple
          className="sr-only"
          disabled={subir.isPending}
          onChange={(e) => {
            elegir(e.target.files);
            e.target.value = '';
          }}
        />
      </label>
      <Aviso error={problema ?? subir.error} />
    </div>
  );
}

const ORIGEN: Record<ParametroPlano['origen'], { texto: string; clase: string }> = {
  plano: { texto: 'Plano', clase: 'bg-acento-fondo text-acento-texto' },
  persona: { texto: 'Corregido', clase: 'bg-amber-100 text-amber-800' },
  supuesto: { texto: 'Supuesto', clase: 'bg-borde/70 text-tenue' },
  falta: { texto: 'Falta', clase: 'bg-red-100 text-red-700' },
};

function FilaParametro({ obra, p }: { obra: string; p: ParametroPlano }) {
  const cambiar = useCambiarObra(obra, (valor: number | null) => api.cambiarParametroPlano(obra, { clave: p.clave, valor }));
  const [texto, setTexto] = useState(p.valor === null ? '' : String(p.valor).replace('.', ','));
  const guardar = () => {
    const limpio = texto.trim().replace(/\./g, '').replace(',', '.');
    const valor = limpio ? Number(limpio) : null;
    if (valor === p.valor || (valor !== null && !(valor > 0))) {
      setTexto(p.valor === null ? '' : String(p.valor).replace('.', ','));
      return;
    }
    cambiar.mutate(valor);
  };
  const origen = ORIGEN[p.origen];
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2.5 sm:grid-cols-[1fr_9rem_6rem]">
      <div className="min-w-0">
        <p className="text-sm font-semibold">{p.nombre}</p>
        <p className="truncate text-xs text-tenue" title={p.fuente ?? undefined}>
          {p.fuente ?? (p.origen === 'supuesto' ? 'Criterio del presupuesto tipo' : 'No está en los planos: escríbelo')}
        </p>
      </div>
      <label className="flex items-center gap-1.5">
        <span className="sr-only">{p.nombre}</span>
        <input
          inputMode="decimal"
          value={texto}
          disabled={cambiar.isPending}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={guardar}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="h-10 w-24 rounded-lg border border-borde bg-white px-2.5 text-right text-sm tabular-nums focus:border-marca focus:outline-none"
        />
        <span className="w-10 text-xs text-tenue">{p.unidad}</span>
      </label>
      <div className="col-span-2 flex items-center gap-1.5 sm:col-span-1 sm:justify-end">
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${origen.clase}`}>{origen.texto}</span>
        {p.origen === 'persona' && p.medido !== null ? (
          <button
            type="button"
            onClick={() => {
              setTexto(String(p.medido).replace('.', ','));
              cambiar.mutate(null);
            }}
            title={`Volver a lo medido: ${n(p.medido)} ${p.unidad}`}
            className="inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-tenue hover:text-marca"
          >
            <Undo2 size={13} aria-hidden /> {n(p.medido)}
          </button>
        ) : null}
      </div>
      {cambiar.error ? (
        <div className="col-span-full">
          <Aviso error={cambiar.error} />
        </div>
      ) : null}
    </li>
  );
}

function Partida({ p, nombres }: { p: PartidaPlano; nombres: Map<string, string> }) {
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="font-semibold">
          <span className="mr-1.5 text-xs font-bold text-tenue">{p.codigo}</span>
          {p.nombre}
        </p>
        {p.cantidad === null ? (
          <span className="text-sm font-semibold text-red-700">
            Falta: {p.faltan.map((c) => nombres.get(c) ?? c).join(', ').toLowerCase()}
          </span>
        ) : (
          <span className="text-base font-bold tabular-nums text-marca">
            {n(p.cantidad)} {p.unidad}
          </span>
        )}
      </div>
      <p className="text-xs text-tenue">
        {p.criterio}
        <span className="mt-0.5 block font-mono text-[11px]">{p.desarrollo}</span>
      </p>
      {p.materiales.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {p.materiales.map((m) => (
            <li key={m.nombre} className="rounded-lg bg-suave px-2 py-1 text-xs">
              {m.nombre}: <strong className="tabular-nums">{n(m.neto)} {m.unidad}</strong>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function Materiales({ planos }: { planos: VistaPlanos }) {
  const pct = `${planos.margen * 100} %`;
  return (
    <ul className="divide-y divide-borde/60">
      {planos.materiales.map((m) => (
        <li key={m.nombre} className="flex items-start justify-between gap-3 py-2.5">
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-semibold">{m.nombre}</p>
            <p className="text-xs text-tenue tabular-nums">
              Plano {n(m.neto)} {m.unidad} → con {pct} {n(m.conMargen)} {m.unidad}
              {m.envase ? ` · por ${m.envase}` : ''}
            </p>
          </div>
          <p className="shrink-0 text-right text-base font-bold whitespace-nowrap text-marca tabular-nums">
            {numero(m.pedir, 0)} {plural(m.unidadPedido, m.pedir)}
          </p>
        </li>
      ))}
    </ul>
  );
}

const CRUCE: Record<CrucePlano['estado'], { texto: string; clase: string }> = {
  falta: { texto: 'La especificación no dice cuánto', clase: 'text-tenue' },
  calza: { texto: 'Calza con la especificación', clase: 'text-emerald-700' },
  difiere: { texto: 'No calza con la especificación', clase: 'text-red-700' },
  revisar: { texto: 'Revisa cuál usar', clase: 'text-amber-800' },
};

/** La especificación dice qué y el plano cuánto: aquí se juntan. La persona decide si usa la medida. */
function Cruces({ obra, cruces, detalle = false }: { obra: string; cruces: CrucePlano[]; detalle?: boolean }) {
  const todas = useCambiarObra(obra, () => api.usarCantidadesDePlano(obra));
  const faltan = cruces.filter((c) => c.estado === 'falta').length;
  const usar = useCambiarObra(obra, (c: CrucePlano) =>
    api.guardarDato(obra, { partida: c.partida, campo: 'cantidad', valor: c.cantidad, unidad: c.unidad }),
  );
  return (
    <section className="space-y-2 rounded-xl border border-borde p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-marca">Coinciden con tu especificación</h4>
        {faltan > 1 ? (
          <Boton estilo="marca" cargando={todas.isPending} onClick={() => todas.mutate(undefined)}>
            Usar las {faltan} cantidades
          </Boton>
        ) : null}
      </div>
      <ul className="divide-y divide-borde/60">
        {cruces.map((c) => (
          <li key={`${c.partida}-${c.plano}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-semibold break-words">
                <span className="mr-1.5 text-xs font-bold text-tenue">{c.partida}</span>
                {c.nombre}
              </p>
              <p className={`text-xs ${CRUCE[c.estado].clase}`}>
                {CRUCE[c.estado].texto}
                {c.enFicha ? `: ${c.enFicha}` : ''}
              </p>
              {detalle ? <p className="text-xs text-tenue">{c.plano}</p> : null}
            </div>
            {c.estado === 'calza' ? (
              <strong className="whitespace-nowrap tabular-nums">
                {n(c.cantidad)} {c.unidad}
              </strong>
            ) : (
              <Boton estilo="borde" cargando={usar.isPending && usar.variables === c} onClick={() => usar.mutate(c)}>
                Usar {n(c.cantidad)} {c.unidad} del plano
              </Boton>
            )}
          </li>
        ))}
      </ul>
      <Aviso error={usar.error ?? todas.error} />
    </section>
  );
}

type Vista = 'partidas' | 'materiales' | 'datos';

export function PanelPlanos({ obra, seguir }: { obra: VistaObra; seguir?: () => void }) {
  const planos = obra.planos;
  const pasar = useCambiarObra(obra.id, () => api.pasarPlanosALista(obra.id));
  const [vista, setVista] = useState<Vista>('partidas');
  const fallo = planosFallidos.get(obra.id);

  if (!planos) {
    return (
      <section className={`${TARJETA} space-y-3 p-5`}>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca text-acento">
            <Ruler size={20} aria-hidden />
          </span>
          <div className="space-y-1 text-sm">
            <h3 className="font-bold text-marca">Cubica con los planos</h3>
            <p className="text-tenue">
              Sube la planta de arquitectura, la de estructura y el corte en DXF o DWG. Mido muros, losas, tabiques y recintos
              con código, sin IA, y calculo los materiales con un margen único de 5 %. Si el plano trae la superficie escrita en
              cada recinto, completo con ella las partidas de piso, radier, cielo y guardapolvos. Si solo tienes el plano en PDF,
              súbelo igual: en un cierre perimetral calculo postes, malla y hormigón con las medidas escritas.
            </p>
          </div>
        </div>
        {fallo ? <Aviso error={`No se pudieron medir los planos: ${fallo}`} /> : null}
        <SubirPlanos obra={obra.id} hay={false} />
      </section>
    );
  }

  if (planos.pdf) {
    return (
      <section className={`${TARJETA} space-y-4 p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca text-acento">
              <Ruler size={20} aria-hidden />
            </span>
            <div className="space-y-1">
              <h3 className="font-bold text-marca">{planos.parametros.length ? 'Cubicación con las medidas escritas' : 'Planos en PDF'}</h3>
              <p className="text-sm text-tenue">
                {planos.laminas.map((l) => l.nombre).join(' · ')}
                {planos.parametros.length ? '. Revisa los datos: si alguno no calza con el proyecto, corrígelo y las cantidades se recalculan.' : ''}
              </p>
            </div>
          </div>
          <SubirPlanos obra={obra.id} hay />
        </div>
        {planos.avisos.map((a) => (
          <p key={a} className="text-sm text-tenue">
            {a}
          </p>
        ))}
        {planos.parametros.length ? (
          <>
            <ul className="rounded-xl border border-borde px-3">
              {planos.parametros.map((p) => (
                <FilaParametro key={`${p.clave}-${p.valor}`} obra={obra.id} p={p} />
              ))}
            </ul>
            {planos.cruces.length ? (
              <Cruces obra={obra.id} cruces={planos.cruces} detalle />
            ) : (
              <p className="text-sm text-tenue">
                Sube el itemizado o la especificación para saber a qué partidas van estas cantidades.
              </p>
            )}
          </>
        ) : null}
      </section>
    );
  }

  if (planos.recintos) {
    return (
      <section className={`${TARJETA} space-y-4 p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca text-acento">
              <Ruler size={20} aria-hidden />
            </span>
            <div className="space-y-1">
              <h3 className="font-bold text-marca">Superficies del plano</h3>
              <p className="text-sm text-tenue">
                Leí {planos.recintos.length} recintos con su superficie escrita. Sirven para piso y cielo, medidos en planta;
                lo que no aparece abajo lo completas tú.
              </p>
            </div>
          </div>
          <SubirPlanos obra={obra.id} hay />
        </div>
        <ul className="flex flex-wrap gap-1.5" aria-label="Recintos">
          {planos.recintos.map((r, i) => (
            <li key={`${r.nombre}-${r.area}-${i}`} className="rounded-full border border-borde bg-suave px-2.5 py-1 text-xs">
              {r.nombre} <strong className="tabular-nums">{n(r.area)} m²</strong>
            </li>
          ))}
        </ul>
        {planos.avisos.map((a) => (
          <p key={a} className="text-sm text-tenue">
            {a}
          </p>
        ))}
        {planos.parametros.length ? (
          <ul className="rounded-xl border border-borde px-3">
            {planos.parametros.map((p) => (
              <FilaParametro key={`${p.clave}-${p.valor}`} obra={obra.id} p={p} />
            ))}
          </ul>
        ) : null}
        {planos.cruces.length ? (
          <Cruces obra={obra.id} cruces={planos.cruces} detalle />
        ) : (
          <p className="text-sm text-tenue">
            Sube la especificación o el itemizado para saber a qué partidas van estas superficies.
          </p>
        )}
      </section>
    );
  }

  const nombres = new Map(planos.parametros.map((p) => [p.clave, p.nombre]));
  const listas = planos.partidas.filter((p) => p.cantidad !== null).length;
  const corregidos = planos.parametros.filter((p) => p.origen === 'persona').length;
  const faltan = planos.parametros.filter((p) => p.origen === 'falta').length;
  const todo = planos.materiales.length > 0 && planos.enLista === planos.materiales.length;

  return (
    <section className={`${TARJETA} space-y-4 p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca text-acento">
            <Ruler size={20} aria-hidden />
          </span>
          <div className="space-y-1">
            <h3 className="font-bold text-marca">Cubicación desde planos</h3>
            <p className="text-sm text-tenue">
              {listas} de {planos.partidas.length} partidas medidas · {planos.materiales.length} materiales · margen{' '}
              {planos.margen * 100} % incluido
            </p>
          </div>
        </div>
        <SubirPlanos obra={obra.id} hay />
      </div>

      <ul className="flex flex-wrap gap-1.5" aria-label="Planos leídos">
        {planos.laminas.map((l) => (
          <li
            key={l.nombre}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
              l.tipo === 'otra' ? 'border-dashed border-borde text-tenue' : 'border-borde bg-suave'
            }`}
          >
            <Layers size={12} aria-hidden />
            <span className="font-semibold">{l.nombre.replace(/\.(dxf|dwg)$/i, '')}</span>
            <span className="text-tenue">· {TIPOS[l.tipo]}</span>
          </li>
        ))}
      </ul>

      {planos.avisos.length || faltan ? (
        <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {planos.avisos.map((a) => (
            <li key={a} className="flex gap-2">
              <TriangleAlert size={15} className="mt-0.5 shrink-0" aria-hidden />
              {a}
            </li>
          ))}
          {faltan ? (
            <li className="flex gap-2">
              <TriangleAlert size={15} className="mt-0.5 shrink-0" aria-hidden />
              Faltan {faltan} datos: escríbelos en «Datos del plano» para cubicar todas las partidas.
            </li>
          ) : null}
        </ul>
      ) : null}

      {planos.cruces.length ? <Cruces obra={obra.id} cruces={planos.cruces} /> : null}

      <Pestanas<Vista>
        nombre="Ver"
        opciones={{
          partidas: 'Partidas',
          materiales: 'Materiales',
          datos: corregidos ? `Datos del plano (${corregidos})` : 'Datos del plano',
        }}
        valor={vista}
        cambiar={setVista}
        className="w-full sm:w-auto"
      />

      {vista === 'partidas' ? (
        <ul className="divide-y divide-borde/60">
          {planos.partidas.map((p) => (
            <Partida key={p.codigo} p={p} nombres={nombres} />
          ))}
        </ul>
      ) : vista === 'materiales' ? (
        <Materiales planos={planos} />
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-tenue">
            Cada dato viene del plano y la capa que se indica. Si algo no calza con tu obra, corrígelo: las partidas se
            recalculan al instante.
          </p>
          <ul className="divide-y divide-borde/60">
            {planos.parametros.map((p) => (
              <FilaParametro key={`${p.clave}-${p.valor}`} obra={obra.id} p={p} />
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-suave p-3">
        <p className="flex items-center gap-2 text-sm">
          {todo ? (
            <>
              <Check size={16} className="text-acento-texto" aria-hidden />
              Los {planos.materiales.length} materiales están en la lista, por envase y con el {planos.margen * 100} %.
            </>
          ) : (
            <>
              <ListChecks size={16} className="text-tenue" aria-hidden />
              {planos.enLista
                ? 'Cambiaron los datos: actualiza la lista con las nuevas cantidades.'
                : 'Revisa las partidas y pasa los materiales a la lista.'}
            </>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          {todo ? null : (
            <Boton
              estilo={seguir ? 'borde' : 'principal'}
              cargando={pasar.isPending}
              disabled={!planos.materiales.length}
              onClick={() => pasar.mutate(undefined)}
            >
              {planos.enLista ? 'Actualizar la lista' : 'Pasar a la lista'}
            </Boton>
          )}
          {seguir ? (
            <Boton
              cargando={pasar.isPending}
              disabled={!planos.materiales.length}
              onClick={() => (todo ? seguir() : pasar.mutate(undefined, { onSuccess: seguir }))}
            >
              Seguir al pedido
              <ArrowRight size={16} aria-hidden />
            </Boton>
          ) : null}
        </div>
      </div>
      <Aviso error={pasar.error} />
    </section>
  );
}
