import {
  AlertTriangle,
  Check,
  Circle,
  Eye,
  FileText,
  FileUp,
  Layers,
  LoaderCircle,
  RotateCw,
  Search,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import type { AlertaAuditoriaEett, AnalisisEett, ProgresoLectura, VistaObra } from '@aswo/contracts';
import { api } from '../../lib/api';
import { cola } from '../../lib/pendientes';
import { useInternet } from '../../lib/red';
import { Mascota } from '../../ui/mascota';
import { Aviso, Boton, CAJA, Pestanas, TARJETA } from '../../ui/piezas';
import { Ficha } from './ficha';
import { PanelMateriales } from './materiales-especificacion';
import { PanelItemizado } from './itemizado';
import { PanelLicitacion } from './licitacion';
import { PanelPlanos } from './planos';
import { PdfEnEspera } from './lectura-local';
import { useCambiarObra, useSubirPdf } from './usar-obra';

const ETAPAS_LECTURA: Array<{ clave: ProgresoLectura['etapa']; nombre: string }> = [
  { clave: 'extrayendo', nombre: 'Extrayendo páginas del PDF' },
  { clave: 'ocr', nombre: 'OCR / Visión en páginas escaneadas o con tablas' },
  { clave: 'dividiendo', nombre: 'Dividiendo por capítulos y partidas' },
  { clave: 'analizando', nombre: 'Leyendo las partidas en paralelo' },
  { clave: 'auditando', nombre: 'Auditando inconsistencias y citas' },
];

function TarjetaProgreso({ paginas, progreso }: { paginas: number; progreso: ProgresoLectura | null | undefined }) {
  const actual = progreso?.etapa ?? 'extrayendo';
  const indice = Math.max(
    0,
    ETAPAS_LECTURA.findIndex((e) => e.clave === actual),
  );
  const pct = progreso?.porcentaje ?? 12;
  const internet = useInternet();

  return (
    <section className={`${TARJETA} anim-entrar space-y-4 p-5 text-sm`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-marca text-acento">
            <Mascota clara animo="piensa" className="h-7 w-7" />
          </span>
          <div>
            <h3 className="font-bold text-marca">Analizando especificación técnica</h3>
            <p className="text-xs text-tenue">
              {progreso?.detalle ??
                (paginas ? `Procesando ${paginas} páginas. Puedes salir y volver.` : 'Preparando documento…')}
            </p>
          </div>
        </div>
        <span className="rounded-full bg-acento-fondo px-2.5 py-1 text-xs font-bold text-acento-texto">{pct}%</span>
      </div>

      <div className="h-2 overflow-hidden rounded-full bg-borde/70">
        <div
          className="h-full rounded-full bg-acento transition-all duration-500 ease-out"
          style={{ width: `${Math.min(98, Math.max(8, pct))}%` }}
        />
      </div>

      <ol className="space-y-2">
        {ETAPAS_LECTURA.map((e, i) => {
          const hecha = i < indice;
          const enCurso = i === indice;
          return (
            <li key={e.clave} className={`flex items-center gap-2.5 text-xs ${!hecha && !enCurso ? 'opacity-50' : ''}`}>
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                  hecha
                    ? 'bg-emerald-600 text-white'
                    : enCurso
                      ? 'bg-marca text-white'
                      : 'border border-borde bg-white text-tenue'
                }`}
              >
                {hecha ? (
                  <Check size={12} aria-hidden />
                ) : enCurso ? (
                  <LoaderCircle size={12} className="animate-spin" aria-hidden />
                ) : (
                  <Circle size={6} aria-hidden />
                )}
              </span>
              <span className={enCurso ? 'font-semibold text-marca' : 'text-texto'}>{e.nombre}</span>
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-tenue">
        {internet
          ? 'Mientras termina, puedes seguir agregando materiales o conversando con el agente al costado.'
          : 'Estás sin internet, pero la lectura sigue en nuestro servidor. Verás el resultado cuando vuelva la señal.'}
      </p>
    </section>
  );
}

const COLOR_SEVERIDAD: Record<AlertaAuditoriaEett['severidad'], string> = {
  alta: 'border-red-200 bg-red-50/70 text-red-900',
  media: 'border-amber-200 bg-amber-50/70 text-amber-950',
  baja: 'border-borde bg-suave/80 text-texto',
};

const BADGE_SEVERIDAD: Record<AlertaAuditoriaEett['severidad'], string> = {
  alta: 'bg-red-100 text-red-800',
  media: 'bg-amber-100 text-amber-900',
  baja: 'bg-borde/80 text-texto',
};

function VistaResumen({ analisis }: { analisis: AnalisisEett }) {
  const { resumen } = analisis;
  const bloques: Array<{ titulo: string; items: string[]; vacio: string }> = [
    { titulo: 'Normativa aplicable', items: resumen.normas, vacio: 'No se detectaron códigos de normas explícitos.' },
    { titulo: 'Permisos y trámites', items: resumen.permisos, vacio: 'Sin permisos específicos detectados.' },
    { titulo: 'Plazos mencionados', items: resumen.plazos, vacio: 'Sin plazos detectados en el resumen automático.' },
    { titulo: 'Garantías exigidas', items: resumen.garantias, vacio: 'Sin cláusulas de garantía detectadas.' },
  ];

  return (
    <div className="grid gap-3 @lg:grid-cols-2">
      {bloques.map((b) => (
        <section key={b.titulo} className={`${TARJETA} space-y-2 p-4 text-sm`}>
          <h3 className="font-bold text-marca">{b.titulo}</h3>
          {b.items.length ? (
            <ul className="space-y-1.5 text-xs text-texto">
              {b.items.map((x, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-acento" />
                  <span className="break-words">{x}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-tenue">{b.vacio}</p>
          )}
        </section>
      ))}
    </div>
  );
}

function VistaPartidas({ analisis }: { analisis: AnalisisEett }) {
  const [busqueda, setBusqueda] = useState('');
  const [soloIto, setSoloIto] = useState(false);

  const q = busqueda.trim().toLowerCase();
  const filtradas = analisis.partidas.filter((p) => {
    if (soloIto && !p.requiereIto) return false;
    if (!q) return true;
    return [p.codigo, p.titulo, p.capituloTitulo ?? '', ...p.normas, ...p.materiales, p.cita ?? '']
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  // Agrupadas por capítulo manteniendo el orden real de aparición.
  const grupos = new Map<string, typeof filtradas>();
  for (const p of filtradas) {
    const clave = p.capituloTitulo
      ? `${p.capituloCodigo ?? ''}. ${p.capituloTitulo}`.trim()
      : p.capituloCodigo
        ? `Capítulo ${p.capituloCodigo}`
        : 'Partidas generales';
    const lista = grupos.get(clave) ?? [];
    lista.push(p);
    grupos.set(clave, lista);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[14rem] flex-1">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-tenue" aria-hidden />
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por código (10.2), material o norma (NCh)…"
            className={`${CAJA} h-10 pl-9 text-sm`}
          />
        </div>
        <button
          type="button"
          aria-pressed={soloIto}
          onClick={() => setSoloIto(!soloIto)}
          className={`min-h-10 rounded-xl border px-3 text-xs font-semibold transition-colors ${
            soloIto ? 'border-marca bg-marca text-white' : 'border-borde bg-white text-texto hover:bg-suave'
          }`}
        >
          Requiere aprobación ITO
        </button>
      </div>

      {filtradas.length === 0 ? (
        <p className="rounded-xl border border-dashed border-borde bg-white p-8 text-center text-sm text-tenue">
          No hay partidas que coincidan con ese filtro.
        </p>
      ) : (
        <div className="space-y-3">
          {[...grupos.entries()].map(([capitulo, lista], gIdx) => (
            <details key={capitulo} open={gIdx < 2 || Boolean(q) || soloIto} className={`${TARJETA} overflow-hidden`}>
              <summary className="flex min-h-12 items-center justify-between gap-2 bg-suave/60 px-4 py-2.5 text-sm font-bold text-marca">
                <span className="min-w-0 truncate">{capitulo}</span>
                <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-tenue ring-1 ring-borde/80">
                  {lista.length}
                </span>
              </summary>
              <ul className="divide-y divide-borde/80">
                {lista.map((p) => (
                  <li key={p.orden} className="space-y-1.5 px-4 py-3 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="font-semibold text-marca">
                        <span className="mr-1.5 rounded bg-suave px-1.5 py-0.5 font-mono text-[11px]">{p.codigo}</span>
                        {p.titulo}
                        {p.grupo ? <span className="block font-normal text-tenue">{p.grupo}</span> : null}
                      </p>
                      <div className="flex shrink-0 flex-wrap items-center gap-1">
                        {p.requiereIto ? (
                          <span className="rounded bg-acento-fondo px-1.5 py-0.5 text-[10px] font-bold text-acento-texto">
                            ITO
                          </span>
                        ) : null}
                        {p.usoVision ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                            <Eye size={10} aria-hidden /> Visión/OCR
                          </span>
                        ) : null}
                        <span className="rounded bg-suave px-1.5 py-0.5 text-[10px] font-semibold text-tenue">
                          Pág. {p.paginaInicio}
                          {p.paginaFin > p.paginaInicio ? `–${p.paginaFin}` : ''}
                        </span>
                      </div>
                    </div>
                    {p.materiales.length ? (
                      <p className="text-texto">
                        <strong>Materiales:</strong> {p.materiales.join(' · ')}
                      </p>
                    ) : null}
                    {p.normas.length ? (
                      <p className="text-tenue">
                        <strong>Normas:</strong> {p.normas.join(', ')}
                      </p>
                    ) : null}
                    {p.cita ? (
                      <blockquote className="border-l-2 border-acento pl-2 text-[11px] italic text-tenue">
                        “{p.cita}”
                      </blockquote>
                    ) : null}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      )}
      {analisis.secciones?.length && !q && !soloIto ? (
        <details className="rounded-xl border border-dashed border-borde bg-white px-4 py-3 text-xs">
          <summary className="font-semibold text-tenue">
            {analisis.secciones.length} títulos y secciones administrativas que no son partidas
          </summary>
          <ul className="mt-2 space-y-1 text-tenue">
            {analisis.secciones.map((s, i) => (
              <li key={i} className="break-words">
                {s.codigo} {s.titulo}, pág. {s.pagina}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function VistaAlertas({ alertas }: { alertas: AlertaAuditoriaEett[] }) {
  if (!alertas.length) {
    return (
      <div className={`${TARJETA} p-6 text-center text-sm text-tenue`}>
        No se detectaron contradicciones de unidades ni numeraciones duplicadas en el documento.
      </div>
    );
  }
  return (
    <ul className="space-y-2.5">
      {alertas.map((a) => (
        <li key={a.id} className={`rounded-2xl border p-4 text-sm shadow-2xs ${COLOR_SEVERIDAD[a.severidad]}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-bold">
              <AlertTriangle size={15} className="shrink-0" aria-hidden />
              <span>{a.titulo}</span>
            </p>
            <div className="flex items-center gap-1.5 text-xs">
              <span className={`rounded-full px-2 py-0.5 font-bold uppercase ${BADGE_SEVERIDAD[a.severidad]}`}>
                {a.severidad}
              </span>
              <span className="rounded-full bg-white/85 px-2 py-0.5 font-semibold text-marca">Pág. {a.pagina}</span>
            </div>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed opacity-90">{a.descripcion}</p>
          {a.cita ? (
            <blockquote className="mt-2 border-l-2 border-current/40 pl-2 text-xs italic opacity-80">
              “{a.cita}”
            </blockquote>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Opcional: de aquí salen materiales con su cantidad calculada, resumen ejecutivo y auditoría del PDF. */
export function PanelEspecificacion({ obra, seguir }: { obra: VistaObra; seguir?: () => void }) {
  const leer = useCambiarObra(obra.id, () => api.leerDeNuevo(obra.id));
  const { subir, enEspera } = useSubirPdf(obra.id);
  const [subvista, setSubvista] = useState<'ficha' | 'resumen' | 'partidas' | 'alertas'>('ficha');

  if (obra.estado === 'leyendo') {
    return (
      <div className="space-y-4">
        <TarjetaProgreso paginas={obra.paginas} progreso={obra.lecturaProgreso} />
        <PanelLicitacion obra={obra} />
        <PanelPlanos obra={obra} seguir={seguir} />
      </div>
    );
  }

  const analisis = obra.analisis;

  return (
    <div className="space-y-4">
      {obra.estado === 'error' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm">
          <p className="text-red-700">
            <strong>No se pudo leer el documento.</strong> {obra.error} También puedes completar la ficha a mano.
          </p>
          {obra.paginas > 0 ? (
            <Boton estilo="borde" cargando={leer.isPending} onClick={() => leer.mutate(undefined)}>
              <RotateCw size={16} aria-hidden />
              Leer de nuevo
            </Boton>
          ) : null}
          <Aviso error={leer.error} />
        </div>
      ) : null}

      {obra.paginas === 0 && enEspera.length ? (
        enEspera.map((p) => (
          <PdfEnEspera key={p.id} id={p.id} archivo={p.archivo} quitar={() => void cola.quitar(p.id)} />
        ))
      ) : obra.paginas === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-borde bg-white p-4 text-sm">
          <p className="text-tenue">
            <strong className="text-texto">Sin especificación técnica.</strong> Es opcional. Soporta PDFs digitales (hasta
            80+ páginas) y escaneados con OCR automático.
          </p>
          <label
            className={`relative inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-borde px-4 font-semibold hover:bg-suave has-focus-visible:outline-3 has-focus-visible:outline-acento ${subir.isPending ? 'pointer-events-none opacity-60' : ''}`}
          >
            <FileUp size={16} aria-hidden />
            {subir.isPending ? 'Subiendo…' : 'Subir PDF'}
            <input
              type="file"
              accept="application/pdf"
              className="sr-only"
              disabled={subir.isPending}
              onChange={(e) => {
                const archivo = e.target.files?.[0];
                e.target.value = '';
                if (archivo) subir.mutate(archivo);
              }}
            />
          </label>
          <Aviso error={subir.error} />
        </div>
      ) : null}

      <PanelLicitacion obra={obra} />
      <PanelPlanos obra={obra} seguir={seguir} />
      <PanelItemizado obra={obra} />
      <PanelMateriales obra={obra} {...(seguir ? { seguir } : {})} />

      {analisis ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5 @lg:grid-cols-4">
            <div className={`${TARJETA} p-3`}>
              <p className="flex items-center gap-1.5 text-xs text-tenue">
                <FileText size={13} aria-hidden /> Páginas
              </p>
              <p className="mt-0.5 text-lg font-bold text-marca">{analisis.paginasTotales}</p>
              <p className="text-[11px] text-tenue">
                {analisis.paginasEscaneadas
                  ? `${analisis.paginasEscaneadas} con OCR`
                  : analisis.paginasVisuales
                    ? `${analisis.paginasVisuales} con tablas/img`
                    : 'Texto digital'}
              </p>
            </div>
            <div className={`${TARJETA} p-3`}>
              <p className="flex items-center gap-1.5 text-xs text-tenue">
                <Layers size={13} aria-hidden /> Capítulos
              </p>
              <p className="mt-0.5 text-lg font-bold text-marca">{analisis.capitulos}</p>
              <p className="text-[11px] text-tenue">{analisis.partidas.length} partidas leídas</p>
            </div>
            <div className={`${TARJETA} p-3`}>
              <p className="flex items-center gap-1.5 text-xs text-tenue">
                <ShieldAlert size={13} aria-hidden /> Alertas
              </p>
              <p className={`mt-0.5 text-lg font-bold ${analisis.alertas.length ? 'text-red-700' : 'text-emerald-700'}`}>
                {analisis.alertas.length}
              </p>
              <p className="text-[11px] text-tenue">
                {analisis.alertas.length ? 'Revisar antes de comprar' : 'Sin conflictos'}
              </p>
            </div>
            <div className={`${TARJETA} p-3`}>
              <p className="flex items-center gap-1.5 text-xs text-tenue">
                <Zap size={13} aria-hidden /> Estado
              </p>
              <p className="mt-0.5 text-sm font-bold text-marca">
                {analisis.cacheado ? 'Ya leído antes' : 'Analizado'}
              </p>
              <p className="text-[11px] text-tenue">
                <button
                  type="button"
                  disabled={leer.isPending}
                  onClick={() => leer.mutate(undefined)}
                  className="min-h-6 font-semibold underline underline-offset-2 disabled:opacity-60"
                >
                  Leer de nuevo
                </button>
              </p>
            </div>
          </div>

          <Aviso error={obra.estado === 'error' ? null : leer.error} />
          <Pestanas
            nombre="Vista del documento"
            opciones={{
              ficha: 'Ficha',
              resumen: 'Resumen',
              partidas: `Partidas (${analisis.partidas.length})`,
              alertas: `Alertas (${analisis.alertas.length})`,
            }}
            valor={subvista}
            cambiar={setSubvista}
            className="w-full overflow-x-auto @lg:w-auto"
          />
        </div>
      ) : null}

      {!analisis || subvista === 'ficha' ? <Ficha obra={obra} /> : null}
      {analisis && subvista === 'resumen' ? <VistaResumen analisis={analisis} /> : null}
      {analisis && subvista === 'partidas' ? <VistaPartidas analisis={analisis} /> : null}
      {analisis && subvista === 'alertas' ? <VistaAlertas alertas={analisis.alertas} /> : null}
    </div>
  );
}
