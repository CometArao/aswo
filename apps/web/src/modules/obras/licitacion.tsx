import { useMutation } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarClock,
  CircleCheck,
  CircleDashed,
  ClipboardList,
  ExternalLink,
  FileStack,
  Landmark,
  ListPlus,
  MapPin,
  Paperclip,
  Scale,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { useState, type DragEvent, type FormEvent } from 'react';
import { codigoLicitacion, enlaceFicha, licitacionCerrada, pideObraCompleta, type VistaLicitacion, type VistaObra } from '@aswo/contracts';
import { api } from '../../lib/api';
import { numero } from '../../ui/formato';
import { Aviso, Boton, CAJA, TARJETA } from '../../ui/piezas';
import { Marco } from './caminos';
import { useCambiarObra } from './usar-obra';

/** Ítems que pasan como partidas al crear la obra: más que eso se completa en la ficha. */
export const MAX_ITEMS_OBRA = 60;

const fecha = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('es-CL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : null;

function quedan(iso: string | null): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'Cerrada';
  const dias = Math.floor(ms / 86_400_000);
  return dias >= 1 ? `Cierra en ${dias} ${dias === 1 ? 'día' : 'días'}` : `Cierra en ${Math.max(1, Math.floor(ms / 3_600_000))} h`;
}

// ── Archivos de la licitación ────────────────────────────────────────────────

export type Destino = 'especificacion' | 'itemizado' | 'planos' | 'antecedente' | 'no';

export interface ArchivoLicitacion {
  archivo: File;
  destino: Destino;
}

const DESTINOS: Record<Destino, string> = {
  especificacion: 'Especificación técnica (leo partidas y materiales)',
  itemizado: 'Itemizado (unidad y cantidad por partida)',
  planos: 'Plano (mido las superficies)',
  antecedente: 'Bases o formulario (no se usa para comprar)',
  no: 'No se puede usar',
};

const MAX_MB = 50;
const BASES = /bases?\b|administrativ|anexo|formulario|formato|declaraci|resoluci|decreto|garant|oferta|carta|acta|aclaraci|pregunta/i;
const TECNICAS = /especificaci|\beett\b|\be\.?t\.?t?\.?\b|t[eé]cnic|memoria|\bet[\s_-]/i;

/** Primer destino posible por extensión y nombre. La persona lo puede cambiar. */
function destinoDe(a: File, hayEspecificacion: boolean, unicoPdf: boolean): Destino {
  const n = a.name.toLowerCase();
  if (a.size > MAX_MB * 1024 * 1024) return 'no';
  if (/\.(dxf|dwg)$/.test(n)) return 'planos';
  if (/\.xlsx$/.test(n)) return 'itemizado';
  if (/\.pdf$/.test(n)) {
    if (hayEspecificacion) return 'antecedente';
    if (TECNICAS.test(n) && !/formato|formulario/.test(n)) return 'especificacion';
    return unicoPdf && !BASES.test(n) ? 'especificacion' : 'antecedente';
  }
  if (/\.(docx?|odt|txt|jpe?g|png)$/.test(n)) return 'antecedente';
  return 'no';
}

/** Por qué un archivo no se puede usar, para decírselo a la persona. */
function motivo(a: File): string {
  const n = a.name.toLowerCase();
  if (a.size > MAX_MB * 1024 * 1024) return `Pesa más de ${MAX_MB} MB.`;
  if (/\.(zip|rar|7z)$/.test(n)) return 'Está comprimido: descomprímelo y suelta los archivos de adentro.';
  if (/\.xls$/.test(n)) return 'Es un Excel antiguo: ábrelo y guárdalo como .xlsx.';
  return 'No es PDF, Excel (.xlsx) ni plano (DXF/DWG).';
}

const puede = (a: File, d: Destino) => {
  const n = a.name.toLowerCase();
  if (a.size > MAX_MB * 1024 * 1024) return d === 'no';
  if (d === 'especificacion') return /\.pdf$/.test(n);
  if (d === 'itemizado') return /\.xlsx$/.test(n);
  if (d === 'planos') return /\.(dxf|dwg)$/.test(n);
  if (d === 'antecedente') return !/\.(zip|rar|7z|xls)$/.test(n);
  return true;
};

/** Suma archivos nuevos sin repetir y deja una sola especificación. */
export function clasificar(ya: ArchivoLicitacion[], nuevos: File[]): ArchivoLicitacion[] {
  const nombres = new Set(ya.map((a) => `${a.archivo.name}:${a.archivo.size}`));
  const pdfs = [...ya.map((a) => a.archivo), ...nuevos].filter((a) => /\.pdf$/i.test(a.name)).length;
  let hayEt = ya.some((a) => a.destino === 'especificacion');
  // Primero los que por nombre parecen técnicos: si hay varios PDF, ganan esos.
  const orden = [...nuevos].sort((a, b) => Number(TECNICAS.test(b.name)) - Number(TECNICAS.test(a.name)));
  const salida = [...ya];
  for (const archivo of orden) {
    const clave = `${archivo.name}:${archivo.size}`;
    if (nombres.has(clave)) continue;
    nombres.add(clave);
    const destino = destinoDe(archivo, hayEt, pdfs === 1);
    if (destino === 'especificacion') hayEt = true;
    salida.push({ archivo, destino });
  }
  return salida;
}

function Archivos({ archivos, cambiar }: { archivos: ArchivoLicitacion[]; cambiar: (a: ArchivoLicitacion[]) => void }) {
  const [encima, setEncima] = useState(false);
  const sumar = (lista: FileList | null) => {
    if (lista?.length) cambiar(clasificar(archivos, [...lista]));
  };
  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setEncima(false);
    sumar(e.dataTransfer.files);
  };
  const elegir = (i: number, destino: Destino) =>
    cambiar(
      archivos.map((a, n) =>
        n === i ? { ...a, destino } : destino === 'especificacion' && a.destino === 'especificacion' ? { ...a, destino: 'antecedente' } : a,
      ),
    );

  return (
    <div className="space-y-3">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setEncima(true);
        }}
        onDragLeave={() => setEncima(false)}
        onDrop={soltar}
        className={`flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed p-4 text-center text-sm has-focus-visible:outline-3 has-focus-visible:outline-acento ${
          encima ? 'border-marca bg-acento-fondo' : 'border-borde bg-suave hover:border-marca'
        }`}
      >
        <Upload size={20} className="text-marca" aria-hidden />
        <span className="font-semibold">Suelta aquí los archivos que descargaste, o elígelos</span>
        <span className="text-xs text-tenue">PDF, Excel (.xlsx), DXF o DWG. Yo veo dónde va cada uno.</span>
        <input
          type="file"
          multiple
          className="sr-only"
          accept=".pdf,.xlsx,.xls,.dxf,.dwg,.doc,.docx,.zip"
          onChange={(e) => {
            sumar(e.target.files);
            e.target.value = '';
          }}
        />
      </label>
      {archivos.length ? (
        <ul className="divide-y divide-borde rounded-xl border border-borde text-sm">
          {archivos.map((a, i) => (
            <li key={`${a.archivo.name}:${a.archivo.size}`} className="flex flex-wrap items-center gap-2 p-3">
              <Paperclip size={16} className="shrink-0 text-tenue" aria-hidden />
              <span className="min-w-0 flex-1 break-all font-medium">{a.archivo.name}</span>
              {a.destino === 'no' ? (
                <span className="text-xs text-red-700">{motivo(a.archivo)}</span>
              ) : (
                <select
                  aria-label={`Qué es ${a.archivo.name}`}
                  value={a.destino}
                  onChange={(e) => elegir(i, e.target.value as Destino)}
                  className={`${CAJA} min-h-11 w-full py-1 text-xs sm:w-auto`}
                >
                  {(Object.keys(DESTINOS) as Destino[])
                    .filter((d) => d !== 'no' && puede(a.archivo, d))
                    .map((d) => (
                      <option key={d} value={d}>
                        {DESTINOS[d]}
                      </option>
                    ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => cambiar(archivos.filter((_, n) => n !== i))}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-tenue hover:bg-suave"
                aria-label={`Quitar ${a.archivo.name}`}
              >
                <X size={16} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// ── Lo que se ve de la licitación ────────────────────────────────────────────

function EnlacesPortal({ l }: { l: VistaLicitacion }) {
  return (
    <div className="flex flex-wrap gap-2">
      <a
        href={l.urlAdjuntos ?? l.url}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-marca px-4 text-sm font-semibold text-white hover:bg-marca-claro"
      >
        <FileStack size={16} aria-hidden /> Ver adjuntos en Mercado Público
      </a>
      <a
        href={l.url}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-borde bg-white px-4 text-sm font-semibold hover:bg-suave"
      >
        <ExternalLink size={16} aria-hidden /> Ficha completa
      </a>
    </div>
  );
}

function Datos({ l }: { l: VistaLicitacion }) {
  const cuenta = quedan(l.cierre);
  const lugar = [l.direccion, l.comuna, l.region].filter(Boolean).join(', ');
  return (
    <dl className="grid gap-2 text-sm sm:grid-cols-2">
      {l.organismo ? (
        <div className="flex items-start gap-2">
          <Landmark size={16} className="mt-0.5 shrink-0 text-tenue" aria-hidden />
          <div>
            <dt className="sr-only">Organismo</dt>
            <dd>{l.organismo}</dd>
          </div>
        </div>
      ) : null}
      {lugar ? (
        <div className="flex items-start gap-2">
          <MapPin size={16} className="mt-0.5 shrink-0 text-tenue" aria-hidden />
          <div>
            <dt className="sr-only">Ubicación</dt>
            <dd>{lugar}</dd>
          </div>
        </div>
      ) : null}
      {l.cierre ? (
        <div className="flex items-start gap-2">
          <CalendarClock size={16} className="mt-0.5 shrink-0 text-tenue" aria-hidden />
          <div>
            <dt className="sr-only">Cierre de ofertas</dt>
            <dd>
              Cierre {fecha(l.cierre)}
              {cuenta ? <span className="ml-2 rounded-full bg-acento-fondo px-2 py-0.5 text-xs font-semibold text-acento-texto">{cuenta}</span> : null}
            </dd>
          </div>
        </div>
      ) : null}
      {l.estado ? (
        <div>
          <dt className="sr-only">Estado</dt>
          <dd className="text-tenue">Estado en el portal: {l.estado}</dd>
        </div>
      ) : null}
    </dl>
  );
}

function Items({ l }: { l: VistaLicitacion }) {
  return (
    <div>
      <h3 className="text-sm font-semibold">
        {l.items.length} {l.items.length === 1 ? 'ítem' : 'ítems'} de la licitación
      </h3>
      {l.items.length ? (
        <ul className="mt-1 max-h-72 divide-y divide-borde overflow-y-auto text-sm">
          {l.items.map((i, n) => (
            <li key={n} className="flex justify-between gap-3 py-2">
              <span className="min-w-0 break-words">
                {i.detalle ?? i.descripcion}
                {i.detalle ? <span className="block text-xs text-tenue">{i.descripcion}</span> : null}
              </span>
              <span className="shrink-0 tabular-nums text-tenue">
                {i.cantidad === null ? 'Sin cantidad' : `${numero(i.cantidad)} ${i.unidad ?? ''}`}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-tenue">El portal no trae ítems para esta licitación.</p>
      )}
    </div>
  );
}

/** Plazos, criterios y documentos: lo que hay que tener listo para ofertar. */
function ParaOfertar({ l }: { l: VistaLicitacion }) {
  const docs = [...l.documentos.administrativos, ...l.documentos.tecnicos, ...l.documentos.economicos];
  const ahora = Date.now();
  if (!l.plazos.length && !l.criterios.length && !docs.length && !l.pago) return null;
  return (
    <div className="grid gap-4 text-sm md:grid-cols-2">
      {l.plazos.length ? (
        <div>
          <h3 className="mb-1 flex items-center gap-2 font-semibold">
            <CalendarClock size={16} aria-hidden /> Plazos
          </h3>
          <ol className="space-y-1">
            {l.plazos.map((p) => {
              const paso = new Date(p.fecha).getTime() < ahora;
              return (
                <li key={p.nombre} className={`flex justify-between gap-3 ${paso ? 'text-tenue line-through decoration-borde' : ''}`}>
                  <span>{p.nombre}</span>
                  <span className="shrink-0 tabular-nums">{fecha(p.fecha)}</span>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}
      {l.criterios.length ? (
        <div>
          <h3 className="mb-1 flex items-center gap-2 font-semibold">
            <Scale size={16} aria-hidden /> Cómo se evalúa
          </h3>
          <ul className="space-y-1.5">
            {l.criterios.map((c) => (
              <li key={c.nombre}>
                <div className="flex justify-between gap-3">
                  <span>{c.nombre}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{c.ponderacion === null ? '—' : `${numero(c.ponderacion)} %`}</span>
                </div>
                {c.ponderacion !== null ? (
                  <div className="mt-0.5 h-1.5 rounded-full bg-borde" aria-hidden>
                    <div className="h-1.5 rounded-full bg-marca" style={{ width: `${Math.min(100, c.ponderacion)}%` }} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {docs.length || l.documentos.contratar.length ? (
        <div className="md:col-span-2">
          <h3 className="mb-1 flex items-center gap-2 font-semibold">
            <ClipboardList size={16} aria-hidden /> Documentos que pide
          </h3>
          <ul className="list-disc space-y-0.5 pl-5">
            {docs.map((d, i) => (
              <li key={`o${i}`}>{d}</li>
            ))}
          </ul>
          {l.documentos.contratar.length ? (
            <details className="mt-2">
              <summary className="cursor-pointer text-tenue">Si te adjudican ({l.documentos.contratar.length})</summary>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-tenue">
                {l.documentos.contratar.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}
      {l.pago || l.garantias || l.subcontratacion ? (
        <p className="text-tenue md:col-span-2">
          {[l.pago ? `Pago: ${l.pago}` : null, l.garantias ? `Garantías: ${l.garantias}` : 'Sin garantías', l.subcontratacion]
            .filter(Boolean)
            .join(' · ')}
        </p>
      ) : null}
    </div>
  );
}

function Ficha({ l }: { l: VistaLicitacion }) {
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-xs font-semibold text-tenue">
          {l.codigo}
          {l.tipo ? ` · ${l.tipo}` : ''}
        </p>
        <h2 className="text-lg font-bold text-marca">{l.nombre}</h2>
        {l.descripcion ? <p className="line-clamp-4 text-sm text-tenue">{l.descripcion}</p> : null}
      </div>
      <Datos l={l} />
      <Items l={l} />
      <ParaOfertar l={l} />
    </div>
  );
}

// ── Crear la obra desde una licitación ───────────────────────────────────────

export interface DesdeLicitacionListo {
  licitacion: VistaLicitacion;
  archivos: ArchivoLicitacion[];
}

export function DesdeLicitacion({
  empezar,
  ocupado,
  volver,
}: {
  empezar: (d: DesdeLicitacionListo) => void;
  ocupado: boolean;
  volver: () => void;
}) {
  const [texto, setTexto] = useState('');
  const [problema, setProblema] = useState<string | null>(null);
  const [archivos, setArchivos] = useState<ArchivoLicitacion[]>([]);
  const traer = useMutation({ mutationFn: (t: string) => api.licitacion(t) });
  const l = traer.data;
  const cerrada = l ? licitacionCerrada(l) : null;
  const et = archivos.some((a) => a.destino === 'especificacion');

  const buscar = (e: FormEvent) => {
    e.preventDefault();
    const valido = codigoLicitacion(texto) ?? (enlaceFicha(texto) ? texto.trim() : null);
    setProblema(valido ? null : 'Pega un código como 1393093-128-LE26, o el enlace de la licitación en Mercado Público.');
    if (valido) traer.mutate(valido);
  };

  return (
    <Marco
      titulo="¿Qué licitación vas a ofertar?"
      texto="Pega el código o el enlace de la licitación en Mercado Público."
      volver={volver}
      lado={
        <ol className="space-y-3 text-sm">
          {[
            ['Traigo la ficha', 'Ítems, comuna, plazos, criterios y documentos que pide.'],
            ['Descargas los adjuntos', 'El portal pide una verificación: ábrelo con el botón y baja las bases.'],
            ['Los sueltas aquí', 'La especificación, el itemizado y los planos van cada uno a su lugar.'],
            ['Creo la obra', 'Con partidas, cantidades y la comuna listas para cotizar.'],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-marca text-xs font-bold text-acento">
                {i + 1}
              </span>
              <span>
                <strong className="block">{t}</strong>
                <span className="text-tenue">{d}</span>
              </span>
            </li>
          ))}
        </ol>
      }
    >
      <div className="space-y-5">
        <form onSubmit={buscar} className="flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor="codigo-licitacion">
            Código o enlace de la licitación
          </label>
          <input
            id="codigo-licitacion"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onPaste={(e) => {
              // Al pegar un código o enlace válido, se busca de una.
              const pegado = e.clipboardData.getData('text');
              const valido = codigoLicitacion(pegado) ?? (enlaceFicha(pegado) ? pegado.trim() : null);
              if (valido && !traer.isPending) {
                setProblema(null);
                traer.mutate(valido);
              }
            }}
            placeholder="Ej: 1393093-128-LE26 o el enlace de la ficha"
            autoComplete="off"
            spellCheck={false}
            maxLength={500}
            className={`${CAJA} flex-1`}
          />
          <Boton type="submit" estilo="marca" cargando={traer.isPending}>
            <Search size={16} aria-hidden /> Buscar
          </Boton>
        </form>
        <Aviso error={problema ?? traer.error} />

        {l ? (
          <>
            {cerrada ? (
              <div role="alert" className="space-y-1 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <p className="font-semibold">{cerrada}</p>
                <p>No se puede crear la obra. Busca otra licitación que siga abierta.</p>
              </div>
            ) : null}
            <Ficha l={l} />
            {cerrada ? null : <>
            <section className="space-y-3 border-t border-borde pt-4" aria-label="Adjuntos de la licitación">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">Bases y anexos</h3>
                <p className="text-sm text-tenue">
                  Mercado Público pide una verificación para descargarlos, así que los bajas tú desde el portal. Después
                  suéltalos aquí: leo la especificación técnica, el itemizado y los planos.
                </p>
              </div>
              <EnlacesPortal l={l} />
              <Archivos archivos={archivos} cambiar={setArchivos} />
            </section>
            <div className="flex flex-wrap items-center gap-3 border-t border-borde pt-4">
              <Boton cargando={ocupado} onClick={() => {
                  // Pudo cerrar mientras la persona juntaba los archivos.
                  const ya = licitacionCerrada(l);
                  setProblema(ya);
                  if (!ya) empezar({ licitacion: l, archivos });
                }}>
                Crear la obra con esta licitación <ArrowRight size={16} aria-hidden />
              </Boton>
              <p className="text-xs text-tenue">
                {et
                  ? 'Las partidas salen de la especificación; los ítems quedan en la tarjeta de la licitación.'
                  : pideObraCompleta(l)
                    ? 'Pide la obra completa en un solo ítem: suma la especificación, el itemizado y los planos, ahora o después.'
                    : l.items.length > MAX_ITEMS_OBRA
                    ? `Pasan los primeros ${MAX_ITEMS_OBRA} ítems como partidas; el resto lo sumas en la ficha.`
                    : 'Cada ítem queda como partida, con su cantidad. Los archivos también se pueden sumar después.'}
              </p>
            </div>
            </>}
          </>
        ) : null}
      </div>
    </Marco>
  );
}

// ── La licitación dentro de la obra ──────────────────────────────────────────

/** La obra completa en un ítem no dice qué comprar: lo dicen tres de los adjuntos. */
function ArchivosQueFaltan({ obra }: { obra: VistaObra }) {
  const archivos: Array<[boolean, string, string]> = [
    [obra.paginas > 0, 'Especificación técnica (PDF)', 'De aquí salen las partidas, los materiales y sus marcas.'],
    [Boolean(obra.itemizado), 'Itemizado (Excel)', 'Da la unidad de cada partida, aunque venga sin cantidades.'],
    [Boolean(obra.planos), 'Planos (DWG o DXF)', 'De aquí salen las superficies.'],
  ];
  return (
    <div className="space-y-3 rounded-xl bg-acento-fondo p-4 text-sm">
      <p>
        <strong>Esta licitación pide la obra completa en un solo ítem.</strong> Para saber qué comprar necesito estos archivos
        de sus adjuntos:
      </p>
      <ul className="space-y-2">
        {archivos.map(([listo, nombre, para]) => (
          <li key={nombre} className="flex items-start gap-2">
            {listo ? (
              <CircleCheck size={16} className="mt-0.5 shrink-0 text-emerald-700" aria-label="Listo" />
            ) : (
              <CircleDashed size={16} className="mt-0.5 shrink-0 text-tenue" aria-label="Falta" />
            )}
            <span>
              <strong>{nombre}.</strong> {para}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-tenue">
        Las bases administrativas te sirven para preparar la oferta. Para comprar materiales no hacen falta, ni tampoco los
        decretos o la disponibilidad presupuestaria.
      </p>
    </div>
  );
}

/** Tarjeta de la licitación en la obra: lo que pide el portal y atajos para usarlo. */
export function PanelLicitacion({ obra }: { obra: VistaObra }) {
  const l = obra.licitacion;
  const aPartidas = useCambiarObra(obra.id, () => api.licitacionAPartidas(obra.id));
  const aLista = useCambiarObra(obra.id, () => api.licitacionALista(obra.id));
  const aDatos = useCambiarObra(obra.id, () => api.licitacionADatos(obra.id));
  if (!l) return null;
  const codigos = new Set(obra.ficha.partidas.map((p) => p.codigo));
  const yaComoPartidas = obra.ficha.partidas.some((p) => Object.values(p.datos).some((d) => 'origen' in d && d.origen?.tipo === 'licitacion'));
  const enLista = obra.lista.some((x) => x.clave.startsWith('lic-'));
  const completa = pideObraCompleta(l);
  const conCantidad = l.items.some((i) => i.cantidad !== null);
  const leyendo = obra.estado === 'leyendo';
  // Datos de la obra que la licitación puede completar y todavía faltan.
  const faltan = (['comuna', 'alcance', 'condiciones_sitio', 'documentos'] as const).filter((c) => obra.ficha.obra[c].estado === 'falta');
  return (
    <section className={`${TARJETA} space-y-4 p-5`} aria-label="Licitación">
      <details>
        <summary className="flex cursor-pointer list-none flex-wrap items-start justify-between gap-3">
          <span className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca text-acento">
              <Landmark size={20} aria-hidden />
            </span>
            <span className="space-y-0.5 text-sm">
              <span className="block text-xs font-semibold text-tenue">Licitación {l.codigo}</span>
              <span className="block font-bold text-marca">{l.nombre}</span>
              <span className="block text-tenue">
                {[l.organismo, l.comuna, quedan(l.cierre)].filter(Boolean).join(' · ')} · Ver detalle
              </span>
            </span>
          </span>
        </summary>
        <div className="mt-4 space-y-4">
          <Datos l={l} />
          <Items l={l} />
          <ParaOfertar l={l} />
        </div>
      </details>
      <EnlacesPortal l={l} />
      {completa ? <ArchivosQueFaltan obra={obra} /> : null}
      {faltan.length && !leyendo ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-acento-fondo p-3 text-sm">
          <p className="min-w-0 flex-1">
            La licitación trae datos que faltan en la obra:{' '}
            {faltan.map((c) => ({ comuna: 'comuna', alcance: 'alcance', condiciones_sitio: 'lugar', documentos: 'documentos' })[c]).join(', ')}.
          </p>
          <Boton estilo="marca" cargando={aDatos.isPending} onClick={() => aDatos.mutate()}>
            Completar datos de la obra
          </Boton>
        </div>
      ) : null}
      {l.items.length && !completa ? (
        <div className="flex flex-wrap gap-2 border-t border-borde pt-3">
          {!yaComoPartidas && !leyendo ? (
            <Boton estilo="borde" cargando={aPartidas.isPending} onClick={() => aPartidas.mutate()}>
              <ListPlus size={16} aria-hidden /> Pasar los ítems como partidas
            </Boton>
          ) : null}
          {conCantidad && !enLista ? (
            <Boton estilo="borde" cargando={aLista.isPending} onClick={() => aLista.mutate()}>
              <ListPlus size={16} aria-hidden /> Cotizar los ítems tal como los pide
            </Boton>
          ) : null}
          {yaComoPartidas && codigos.size ? <p className="self-center text-xs text-tenue">Los ítems ya están en la ficha.</p> : null}
        </div>
      ) : null}
      <Aviso error={aDatos.error ?? aPartidas.error ?? aLista.error} />
    </section>
  );
}
