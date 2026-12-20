import { Sheet, TriangleAlert, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MAX_ITEMIZADO_MB, type Asignada, type VistaObra } from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero } from '../../ui/formato';
import { Aviso, TARJETA } from '../../ui/piezas';
import { useCambiarObra } from './usar-obra';

function revisar(a: File): string | null {
  if (/\.xls$/i.test(a.name)) return `${a.name} es un Excel antiguo (.xls). Ábrelo y guárdalo como .xlsx.`;
  if (!/\.xlsx$/i.test(a.name)) return `${a.name} no es un Excel (.xlsx).`;
  if (a.size > MAX_ITEMIZADO_MB * 1024 * 1024) return `${a.name} pesa más de ${MAX_ITEMIZADO_MB} MB.`;
  return null;
}

const RESULTADO: Record<Asignada['resultado'], { texto: string; clase: string }> = {
  nueva: { texto: 'Cantidad nueva', clase: 'bg-acento-fondo text-acento-texto' },
  igual: { texto: 'Igual al documento', clase: 'bg-borde/70 text-tenue' },
  conflicto: { texto: 'Distinta: elige en la ficha', clase: 'bg-amber-100 text-amber-800' },
  sin_cantidad: { texto: 'Falta la cantidad', clase: 'bg-amber-100 text-amber-800' },
  se_mantiene: { texto: 'Se mantiene la tuya', clase: 'bg-borde/70 text-tenue' },
};

/** Itemizado elegido al crear la obra mientras se lee la especificación: se sube cuando termina. */
export const itemizadoPorSubir = new Map<string, File>();

function Subir({ obra, hay }: { obra: string; hay: boolean }) {
  const subir = useCambiarObra(obra, (archivo: File) => api.subirItemizado(obra, archivo));
  const [problema, setProblema] = useState<string | null>(null);
  const { mutate } = subir;
  useEffect(() => {
    const archivo = itemizadoPorSubir.get(obra);
    if (!archivo) return;
    itemizadoPorSubir.delete(obra);
    mutate(archivo);
  }, [obra, mutate]);
  return (
    <div className="space-y-2">
      <label
        className={`relative inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-4 text-sm font-semibold has-focus-visible:outline-3 has-focus-visible:outline-acento ${
          hay ? 'border border-borde bg-white hover:bg-suave' : 'bg-marca text-white hover:bg-marca-claro'
        } ${subir.isPending ? 'pointer-events-none opacity-60' : ''}`}
      >
        <Upload size={16} aria-hidden />
        {subir.isPending ? 'Leyendo el itemizado…' : hay ? 'Subir otro itemizado' : 'Subir itemizado Excel'}
        <input
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          disabled={subir.isPending}
          onChange={(e) => {
            const archivo = e.target.files?.[0];
            e.target.value = '';
            if (!archivo) return;
            const falla = revisar(archivo);
            setProblema(falla);
            if (!falla) subir.mutate(archivo);
          }}
        />
      </label>
      <Aviso error={problema ?? subir.error} />
    </div>
  );
}

/** Cantidades por partida desde el itemizado o presupuesto en Excel. Se lee con código, sin IA. */
export function PanelItemizado({ obra }: { obra: VistaObra }) {
  const it = obra.itemizado;
  const nombres = new Map(obra.ficha.partidas.map((p) => [p.codigo, p.nombre]));

  if (!it) {
    return (
      <section className={`${TARJETA} space-y-3 p-5`}>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca text-acento">
            <Sheet size={20} aria-hidden />
          </span>
          <div className="space-y-1 text-sm">
            <h3 className="font-bold text-marca">Cantidades desde el itemizado</h3>
            <p className="text-tenue">
              Sube el itemizado o presupuesto en Excel. Leo cada ítem con su cantidad y la paso a la partida con el mismo
              código. Lo que ya confirmaste no se cambia.
            </p>
          </div>
        </div>
        <Subir obra={obra.id} hay={false} />
      </section>
    );
  }

  const nuevas = it.asignadas.filter((a) => a.resultado === 'nueva').length;
  const vacias = it.asignadas.filter((a) => a.resultado === 'sin_cantidad').length;
  const distintas = it.asignadas.filter((a) => a.resultado === 'conflicto').length;

  return (
    <section className={`${TARJETA} space-y-4 p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca text-acento">
            <Sheet size={20} aria-hidden />
          </span>
          <div className="min-w-0 space-y-1">
            <h3 className="font-bold text-marca">Itemizado: {it.archivo}</h3>
            <p className="text-sm text-tenue">
              {it.items} ítems leídos · {it.asignadas.length} calzan con partidas · {nuevas} cantidades nuevas
              {it.creadas ? ` · ${it.creadas} partidas creadas` : ''}
            </p>
          </div>
        </div>
        <Subir obra={obra.id} hay />
      </div>

      {vacias ? (
        <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
          El itemizado trae {vacias === 1 ? '1 partida' : `${vacias} partidas`} con la cantidad en blanco: la calcula quien
          oferta. Dejé la unidad de cada una; las de piso y cielo pueden salir del plano.
        </p>
      ) : null}

      {distintas ? (
        <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
          {distintas === 1 ? '1 partida tiene' : `${distintas} partidas tienen`} una cantidad distinta en la especificación y
          en el itemizado. Elige la correcta en la ficha.
        </p>
      ) : null}

      {it.asignadas.length ? (
        <details className="group">
          <summary className="cursor-pointer text-sm font-semibold text-marca">
            Ver las {it.asignadas.length} partidas del itemizado
          </summary>
          <ul className="mt-2 divide-y divide-borde text-sm">
            {it.asignadas.map((a) => (
              <li key={a.partida} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2">
                <div className="min-w-0">
                  <p className="font-medium break-words">
                    <span className="text-tenue">{a.partida}</span> {nombres.get(a.partida) ?? ''}
                  </p>
                  <p className="text-xs text-tenue break-words">
                    Ítem {a.item.codigo} {a.item.descripcion}
                    {a.por === 'nombre' ? ' · encontrado por el nombre, revisa que sea el mismo' : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-semibold tabular-nums">
                    {a.item.cantidad === null ? '' : numero(a.item.cantidad)} {a.item.unidad ?? ''}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${RESULTADO[a.resultado].clase}`}>
                    {RESULTADO[a.resultado].texto}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {it.sinPartida.length ? (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-tenue">
            {it.sinPartida.length} ítems del itemizado no calzan con ninguna partida
          </summary>
          <ul className="mt-2 divide-y divide-borde text-sm">
            {it.sinPartida.map((i) => (
              <li key={`${i.codigo}-${i.fila}`} className="flex justify-between gap-3 py-1.5">
                <span className="min-w-0 break-words">
                  <span className="text-tenue">{i.codigo}</span> {i.descripcion}
                </span>
                <span className="shrink-0 tabular-nums">
                  {i.cantidad === null ? '' : numero(i.cantidad)} {i.unidad ?? ''}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
