import {
  ArrowLeft,
  ArrowRight,
  Bath,
  FileSpreadsheet,
  FileText,
  FileUp,
  Hammer,
  House,
  Landmark,
  LayoutGrid,
  ListChecks,
  PencilRuler,
  Ruler,
} from 'lucide-react';
import { useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { COMUNAS, leerCarga, lineasDictadas, separarFilas } from '@aswo/contracts';
import { TIPOS_PLANILLA } from '../../lib/planilla';
import { Aviso, Boton, Campo, CAJA, TARJETA } from '../../ui/piezas';
import { revisarPlanos } from './planos';
import { BotonMicrofono, useVozDisponible } from './voz';

/** Desde dónde parte una compra. */
export type Camino = 'licitacion' | 'especificacion' | 'materiales';
export const esCamino = (v: string | null): v is Camino =>
  v === 'licitacion' || v === 'especificacion' || v === 'materiales';

const OPCIONES = [
  {
    clave: 'licitacion',
    titulo: 'Una licitación',
    texto: 'Pega el código de Mercado Público: traigo la ficha y sus ítems para preparar tu oferta.',
    Icono: Landmark,
  },
  {
    clave: 'especificacion',
    titulo: 'Una especificación técnica',
    texto: 'Sube el PDF y los planos. El agente saca las partidas y cubica con las medidas reales.',
    Icono: FileText,
  },
  {
    clave: 'materiales',
    titulo: 'Una lista o un proyecto',
    texto: 'Pega tu lista, sube un Excel o cuenta qué vas a construir.',
    Icono: ListChecks,
  },
] as const;

export function ElegirCamino({ elegir }: { elegir: (c: Camino) => void }) {
  return (
    <ul className="grid gap-3 md:grid-cols-3">
      {OPCIONES.map(({ clave, titulo, texto, Icono }) => {
        const cerrado = false as boolean;
        return (
          <li key={clave}>
            <button
              type="button"
              disabled={cerrado}
              onClick={() => (cerrado ? undefined : elegir(clave))}
              className={`flex h-full w-full items-start gap-3 rounded-2xl border p-4 text-left md:flex-col md:p-5 ${
                cerrado
                  ? 'cursor-not-allowed border-dashed border-borde bg-suave'
                  : 'border-borde bg-white shadow-xs transition-colors hover:border-marca'
              }`}
            >
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                  cerrado ? 'bg-borde text-tenue' : 'bg-marca text-acento'
                }`}
              >
                <Icono size={22} aria-hidden />
              </span>
              <span className="min-w-0 flex-1 space-y-1">
                <span className={`block font-bold ${cerrado ? 'text-tenue' : 'text-marca'}`}>{titulo}</span>
                <span className="block text-sm text-tenue">{texto}</span>
              </span>
              <span
                className={`hidden items-center gap-1.5 text-sm font-semibold md:inline-flex ${cerrado ? 'text-tenue' : 'text-marca'}`}
              >
                {cerrado ? (
                  'Próximamente'
                ) : (
                  <>
                    Empezar <ArrowRight size={16} aria-hidden />
                  </>
                )}
              </span>
              {cerrado ? <span className="text-xs font-semibold text-tenue md:hidden">Próximamente</span> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Una sola tarjeta: a la izquierda el contexto, a la derecha lo que se completa. */
export function Marco({
  titulo,
  texto,
  volver,
  lado,
  children,
}: {
  titulo: string;
  texto: string;
  volver: () => void;
  lado: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="anim-entrar space-y-5">
      <div className="space-y-1">
        <button
          type="button"
          onClick={volver}
          className="-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-tenue hover:text-marca"
        >
          <ArrowLeft size={16} aria-hidden />
          Cambiar punto de partida
        </button>
        <h1 className="text-2xl font-bold sm:text-3xl">{titulo}</h1>
        <p className="text-tenue">{texto}</p>
      </div>
      <div className={`${TARJETA} overflow-hidden lg:grid lg:grid-cols-[18rem_1fr]`}>
        <div className="border-b border-borde bg-suave p-4 lg:border-r lg:border-b-0 lg:p-5">{lado}</div>
        <div className="p-4 sm:p-6 lg:p-8">{children}</div>
      </div>
    </div>
  );
}

const PASOS_DOCUMENTO = [
  ['Leo el documento', 'Saco las partidas y los materiales, con la página de donde salen.'],
  ['Mido los planos', 'Con los DXF o DWG calculo muros, losas, tabiques y recintos, con 5 % de margen.'],
  ['Cotizo y tú apruebas', 'Comparas las ofertas y eliges a quién comprarle.'],
] as const;

const MAX_PDF = 20 * 1024 * 1024;
const peso = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toLocaleString('es-CL', { maximumFractionDigits: 1 })} MB`;

export interface DatosEspecificacion {
  pdf: File | null;
  planos: File[];
  nombre: string;
  comuna: string | null;
}

export function DesdeEspecificacion({
  empezar,
  ocupado,
  volver,
  aMateriales,
}: {
  empezar: (d: DatosEspecificacion) => void;
  ocupado: boolean;
  volver: () => void;
  aMateriales: () => void;
}) {
  const [pdf, setPdf] = useState<File | null>(null);
  const [planos, setPlanos] = useState<File[]>([]);
  const [encima, setEncima] = useState(false);
  const elegirPlanos = (lista: FileList | null) => {
    const archivos = [...(lista ?? [])];
    if (!archivos.length) return;
    const falla = revisarPlanos(archivos);
    setProblema(falla);
    if (!falla) setPlanos(archivos);
  };
  const [problema, setProblema] = useState<string | null>(null);
  const elegir = (archivo: File | undefined) => {
    if (!archivo) return;
    const falla = !/\.pdf$/i.test(archivo.name)
      ? 'La especificación tiene que ser un PDF.'
      : archivo.size > MAX_PDF
        ? 'El archivo pesa más de 20 MB.'
        : null;
    setProblema(falla);
    if (!falla) setPdf(archivo);
  };
  return (
    <Marco
      titulo="Sube tu especificación técnica"
      texto="El agente la lee completa y arma la compra contigo."
      volver={volver}
      lado={
        <div className="flex h-full flex-col gap-5">
          <ol className="space-y-5">
            {PASOS_DOCUMENTO.map(([titulo, texto], i) => (
              <li key={titulo} className="flex gap-3 text-sm">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-marca font-bold text-white">
                  {i + 1}
                </span>
                <span className="space-y-0.5 pt-1">
                  <span className="block font-semibold">{titulo}</span>
                  <span className="block text-tenue">{texto}</span>
                </span>
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={aMateriales}
            className="min-h-11 text-left text-sm font-semibold underline underline-offset-2 lg:mt-auto"
          >
            No tengo el PDF, parto con una lista
          </button>
        </div>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!pdf && !planos.length) return setProblema('Elige el PDF de la especificación o los planos.');
          const datos = new FormData(e.currentTarget);
          empezar({ pdf, planos, nombre: String(datos.get('nombre')).trim(), comuna: String(datos.get('comuna')) || null });
        }}
      >
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setEncima(true);
          }}
          onDragLeave={() => setEncima(false)}
          onDrop={(e) => {
            e.preventDefault();
            setEncima(false);
            elegir(e.dataTransfer.files[0]);
          }}
          className={`relative flex cursor-pointer items-center rounded-xl border-2 transition-colors has-focus-visible:outline-3 has-focus-visible:outline-acento ${
            pdf
              ? 'gap-4 border-marca bg-white p-4'
              : `min-h-56 flex-col justify-center gap-3 border-dashed p-6 text-center ${encima ? 'border-marca bg-acento-fondo' : 'border-borde bg-suave hover:border-marca'}`
          }`}
        >
          <span
            className={`flex shrink-0 items-center justify-center rounded-xl bg-marca text-acento ${pdf ? 'h-12 w-12' : 'h-14 w-14'}`}
          >
            {pdf ? <FileText size={24} aria-hidden /> : <FileUp size={26} aria-hidden />}
          </span>
          <span className={`min-w-0 ${pdf ? 'flex-1' : ''}`}>
            <span className={`block font-semibold ${pdf ? 'truncate' : 'text-lg'}`}>
              {pdf?.name ?? 'Arrastra el PDF aquí'}
            </span>
            <span className="block text-sm text-tenue">
              {pdf ? peso(pdf.size) : 'Hasta 20 MB. También sirve si está escaneado.'}
            </span>
          </span>
          <span className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-borde bg-white px-4 text-sm font-semibold">
            {pdf ? 'Cambiar' : 'Elegir archivo'}
          </span>
          <input
            type="file"
            accept="application/pdf"
            className="sr-only"
            onChange={(e) => {
              elegir(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        <label className="relative flex cursor-pointer items-center gap-4 rounded-xl border border-borde bg-white p-4 has-focus-visible:outline-3 has-focus-visible:outline-acento hover:border-marca">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-acento-fondo text-acento-texto">
            <Ruler size={22} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">
              {planos.length
                ? `${planos.length} ${planos.length === 1 ? 'plano' : 'planos'}`
                : 'Planos DXF, DWG o PDF (recomendado)'}
            </span>
            <span className="block truncate text-sm text-tenue">
              {planos.length
                ? planos.map((p) => p.name.replace(/\.(dxf|dwg|pdf)$/i, '')).join(' · ')
                : 'Planta, estructura y corte: cubico con las medidas reales.'}
            </span>
          </span>
          <span className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-borde bg-white px-4 text-sm font-semibold">
            {planos.length ? 'Cambiar' : 'Agregar'}
          </span>
          <input
            type="file"
            accept=".dxf,.dwg,.pdf"
            multiple
            className="sr-only"
            onChange={(e) => {
              elegirPlanos(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etiqueta="Nombre de la obra (opcional)" name="nombre" minLength={3} maxLength={120} placeholder="Casa Los Robles" />
          <label className="block text-sm font-semibold text-texto">
            <span className="mb-1.5 block">Comuna de entrega (opcional)</span>
            <select name="comuna" className={`${CAJA} h-12 font-normal`}>
              <option value="">Elige la comuna</option>
              {COMUNAS.map(([n]) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>
        <Aviso error={problema} />
        <Boton type="submit" className="min-h-12 w-full text-base" cargando={ocupado}>
          {ocupado
            ? planos.length
              ? 'Subiendo y midiendo…'
              : 'Subiendo el documento…'
            : pdf
              ? 'Leer la especificación'
              : planos.length
                ? 'Medir los planos'
                : 'Leer la especificación'}
        </Boton>
      </form>
    </Marco>
  );
}

interface Proyecto {
  nombre: string;
  Icono: typeof Bath;
  /** Con esto parte el mensaje al agente. */
  frase: string;
  medidas: ReadonlyArray<readonly [nombre: string, unidad: string, ejemplo: string]>;
  /** Preguntas con respuestas a elegir. */
  preguntas: ReadonlyArray<{ texto: string; varias?: boolean; opciones: readonly string[] }>;
  ayuda: string;
}

/** Para cada trabajo, los datos que más cambian las cantidades. */
const PROYECTOS: readonly Proyecto[] = [
  {
    nombre: 'Remodelar un baño',
    Icono: Bath,
    frase: 'Voy a remodelar un baño',
    medidas: [
      ['Largo', 'm', '2,4'],
      ['Ancho', 'm', '1,6'],
      ['Alto', 'm', '2,3'],
    ],
    preguntas: [
      { texto: 'Cerámica nueva', varias: true, opciones: ['Piso', 'Muros'] },
      { texto: 'Artefactos que cambias', varias: true, opciones: ['Inodoro', 'Lavamanos', 'Ducha o tina', 'Grifería'] },
    ],
    ayuda: 'Por ejemplo: los muros son de yeso cartón',
  },
  {
    nombre: 'Ampliar en madera',
    Icono: House,
    frase: 'Voy a hacer una ampliación en madera',
    medidas: [
      ['Largo', 'm', '4'],
      ['Ancho', 'm', '3'],
      ['Alto', 'm', '2,4'],
    ],
    preguntas: [
      { texto: 'Terminación exterior', opciones: ['Siding', 'Madera', 'Por definir'] },
      { texto: 'Qué incluir', varias: true, opciones: ['Piso', 'Techo', 'Aislación', 'Puerta', 'Ventana'] },
    ],
    ayuda: 'Por ejemplo: lleva una ventana de 1,2 x 1 m',
  },
  {
    nombre: 'Hacer un radier',
    Icono: LayoutGrid,
    frase: 'Voy a hacer un radier',
    medidas: [
      ['Largo', 'm', '6'],
      ['Ancho', 'm', '4'],
      ['Espesor', 'cm', '10'],
    ],
    preguntas: [
      { texto: 'Uso', opciones: ['Patio', 'Estacionamiento', 'Base de una construcción'] },
      { texto: 'Malla', opciones: ['Con malla', 'Sin malla', 'No sé'] },
    ],
    ayuda: 'Por ejemplo: el terreno ya está compactado',
  },
  {
    nombre: 'Cambiar una techumbre',
    Icono: Hammer,
    frase: 'Voy a cambiar una techumbre',
    medidas: [['Superficie', 'm²', '60']],
    preguntas: [
      { texto: 'Cubierta', opciones: ['Zinc', 'Teja asfáltica', 'Por definir'] },
      { texto: 'También cambias', varias: true, opciones: ['Estructura', 'Aislación', 'Canaletas'] },
    ],
    ayuda: 'Por ejemplo: el techo es a dos aguas',
  },
  {
    nombre: 'Otro proyecto',
    Icono: PencilRuler,
    frase: '',
    medidas: [],
    preguntas: [],
    ayuda: 'Voy a construir un quincho de 4 x 3 m con techo de zinc',
  },
];

const MAX_MENSAJE = 2000;
/** Lo dictado va después de lo que ya estaba escrito. */
const sumar = (antes: string, nuevo: string, entre: string) => (antes.trim() ? `${antes.trimEnd()}${entre}${nuevo}` : nuevo);

function FormularioProyecto({
  proyecto,
  enviar,
  ocupado,
}: {
  proyecto: Proyecto;
  enviar: (texto: string) => void;
  ocupado: boolean;
}) {
  const { frase, medidas, preguntas, ayuda } = proyecto;
  const hayVoz = useVozDisponible();
  const detalle = useRef<HTMLTextAreaElement>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const mandar = (f: FormData) => {
    const valor = (n: string) => String(f.get(n) ?? '').trim();
    const dadas = medidas.filter(([n]) => valor(n)).map(([n, u]) => `${n.toLowerCase()} ${valor(n)} ${u}`);
    const elegidas = preguntas
      .map((p) => [p.texto, f.getAll(p.texto).join(', ')] as const)
      .filter(([, r]) => r)
      .map(([p, r]) => `${p}: ${r.toLowerCase()}.`);
    const inicio = frase ? `${frase}${dadas.length ? `: ${dadas.join(', ')}` : ''}.` : '';
    enviar([inicio, ...elegidas, valor('detalle')].filter(Boolean).join(' ').slice(0, MAX_MENSAJE));
  };
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        mandar(new FormData(e.currentTarget));
      }}
    >
      {medidas.length ? (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-texto">Medidas</legend>
          <div className="grid grid-cols-3 gap-3">
            {medidas.map(([n, unidad, ejemplo]) => (
              <label key={n} className="text-sm text-tenue">
                <span className="mb-1 block">
                  {n} ({unidad})
                </span>
                <input
                  name={n}
                  inputMode="decimal"
                  pattern="[0-9]{1,5}([.,][0-9]{1,2})?"
                  title="Escribe solo el número, por ejemplo 2,4"
                  placeholder={ejemplo}
                  className={`${CAJA} h-12`}
                />
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {preguntas.map((p) => (
        <fieldset key={p.texto}>
          <legend className="mb-2 text-sm font-semibold text-texto">{p.texto}</legend>
          <div className="flex flex-wrap gap-2">
            {p.opciones.map((o) => (
              <label
                key={o}
                className="relative flex min-h-11 cursor-pointer items-center rounded-lg border border-borde px-4 text-sm font-medium transition-colors hover:border-marca has-checked:border-marca has-checked:bg-marca has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-acento"
              >
                <input type={p.varias ? 'checkbox' : 'radio'} name={p.texto} value={o} className="sr-only" />
                {o}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="text-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="detalle" className="font-semibold text-texto">
            {frase ? 'Algo más que deba saber' : 'Qué vas a construir'}
          </label>
          {hayVoz ? (
            <BotonMicrofono
              dictar
              ocupado={ocupado}
              alFallar={setFallo}
              enviar={(dicho) => {
                if (detalle.current) detalle.current.value = sumar(detalle.current.value, dicho, ' ').slice(0, 1500);
              }}
            />
          ) : null}
        </div>
        <textarea
          id="detalle"
          ref={detalle}
          name="detalle"
          rows={frase ? 2 : 6}
          required={!frase}
          maxLength={1500}
          placeholder={ayuda}
          className={`${CAJA} py-3`}
        />
        <Aviso error={fallo} />
      </div>
      <div className="space-y-2">
        <Boton type="submit" className="min-h-12 w-full text-base" cargando={ocupado}>
          {ocupado ? 'Preparando tu pedido…' : 'Buscar materiales'}
        </Boton>
        {frase ? (
          <p className="text-center text-sm text-tenue">Completa lo que sepas. Lo que falte te lo pregunta el agente.</p>
        ) : null}
      </div>
    </form>
  );
}

function FormularioLista({
  texto,
  escribir,
  enviar,
  adjuntar,
  ocupado,
}: {
  texto: string;
  escribir: Dispatch<SetStateAction<string>>;
  enviar: (texto: string) => void;
  adjuntar: (archivo: File) => void;
  ocupado: boolean;
}) {
  const hayVoz = useVozDisponible();
  const [fallo, setFallo] = useState<string | null>(null);
  const reconocidos = texto.trim() ? leerCarga(separarFilas(texto)).materiales.length : 0;
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        enviar(texto.trim());
      }}
    >
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="lista" className="text-sm font-semibold text-texto">
            Escribe o pega tu lista
          </label>
          <div className="flex flex-wrap items-center gap-2">
          {hayVoz ? (
            <BotonMicrofono
              dictar
              ocupado={ocupado}
              alFallar={setFallo}
              enviar={(dicho) => escribir((antes) => sumar(antes, lineasDictadas(dicho), '\n').slice(0, 20_000))}
            />
          ) : null}
          <label className="relative inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-borde px-4 text-sm font-semibold hover:bg-suave has-focus-visible:outline-3 has-focus-visible:outline-acento">
            <FileSpreadsheet size={16} aria-hidden />
            Subir Excel o CSV
            <input
              type="file"
              accept={TIPOS_PLANILLA}
              disabled={ocupado}
              className="sr-only"
              onChange={(e) => {
                const archivo = e.target.files?.[0];
                e.target.value = '';
                if (archivo) adjuntar(archivo);
              }}
            />
          </label>
          </div>
        </div>
        <Aviso error={fallo} />
        <textarea
          id="lista"
          value={texto}
          onChange={(e) => escribir(e.target.value)}
          rows={10}
          required
          maxLength={20_000}
          aria-describedby="lista-ayuda"
          placeholder={'20 sacos de cemento\n15 planchas OSB 11,1 mm\n3 cajas de tornillos'}
          className={`${CAJA} py-3 leading-relaxed`}
        />
        <p id="lista-ayuda" aria-live="polite" className="mt-2 text-sm text-tenue">
          {reconocidos ? (
            <strong className="text-emerald-700">
              {reconocidos === 1 ? '1 material reconocido' : `${reconocidos} materiales reconocidos`}
            </strong>
          ) : (
            'Un material por línea, con su cantidad y unidad.'
          )}
        </p>
      </div>
      <Boton type="submit" className="min-h-12 w-full text-base" cargando={ocupado} disabled={!texto.trim()}>
        {ocupado ? 'Preparando tu pedido…' : 'Continuar con esta lista'}
      </Boton>
    </form>
  );
}

export function DesdeMateriales({
  enviar,
  adjuntar,
  ocupado,
  volver,
}: {
  enviar: (texto: string) => void;
  adjuntar: (archivo: File) => void;
  ocupado: boolean;
  volver: () => void;
}) {
  // null = la persona ya tiene su lista.
  const [proyecto, setProyecto] = useState<Proyecto | null>(null);
  // Vive aquí para no perderla al mirar otro proyecto.
  const [lista, setLista] = useState('');
  const opcion = (p: Proyecto | null, nombre: string, Icono: Proyecto['Icono']) => (
    <li key={nombre}>
      <button
        type="button"
        aria-pressed={proyecto === p}
        onClick={() => setProyecto(p)}
        className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors ${
          proyecto === p ? 'bg-marca text-white' : 'text-texto hover:bg-borde/60'
        }`}
      >
        <Icono size={20} className={`shrink-0 ${proyecto === p ? 'text-acento' : 'text-tenue'}`} aria-hidden />
        {nombre}
      </button>
    </li>
  );
  return (
    <Marco
      titulo="¿Qué vas a comprar o construir?"
      texto="Trae tu lista o elige un proyecto, y el agente propone los materiales."
      volver={volver}
      lado={
        <ul aria-label="Tipo de pedido" className="grid grid-cols-2 gap-1 lg:grid-cols-1">
          {opcion(null, 'Ya tengo mi lista', ListChecks)}
          {PROYECTOS.map((p) => opcion(p, p.nombre, p.Icono))}
        </ul>
      }
    >
      {proyecto ? (
        <FormularioProyecto key={proyecto.nombre} proyecto={proyecto} enviar={enviar} ocupado={ocupado} />
      ) : (
        <FormularioLista texto={lista} escribir={setLista} enviar={enviar} adjuntar={adjuntar} ocupado={ocupado} />
      )}
    </Marco>
  );
}
