import { ArrowLeft, ArrowRight, Check, FileText, FileUp, Landmark, ListChecks } from 'lucide-react';
import { useState } from 'react';
import { COMUNAS } from '@aswo/contracts';
import { Aviso, Boton, Campo, CAJA, TARJETA } from '../../ui/piezas';
import { Compositor } from './chat';

/** Desde dónde parte una compra. La licitación se muestra, pero todavía no se puede elegir. */
export type Camino = 'especificacion' | 'materiales';
export const esCamino = (v: string | null): v is Camino => v === 'especificacion' || v === 'materiales';

const OPCIONES = [
  {
    clave: 'licitacion',
    titulo: 'Una licitación',
    texto: 'Trae las bases y los anexos, y prepara los materiales para tu oferta.',
    Icono: Landmark,
  },
  {
    clave: 'especificacion',
    titulo: 'Una especificación técnica',
    texto: 'Sube el PDF. El agente saca las partidas y te dice qué falta para cotizar.',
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
        const cerrado = clave === 'licitacion';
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

function Encabezado({ titulo, texto, volver }: { titulo: string; texto: string; volver: () => void }) {
  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={volver}
        className="-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-tenue hover:text-marca"
      >
        <ArrowLeft size={16} aria-hidden />
        Cambiar punto de partida
      </button>
      <h1 className="text-xl font-bold sm:text-2xl">{titulo}</h1>
      <p className="text-sm text-tenue">{texto}</p>
    </div>
  );
}

function Recomendado({ titulo, datos }: { titulo: string; datos: readonly string[] }) {
  return (
    <aside className="space-y-3 rounded-2xl bg-acento-fondo p-4 text-sm sm:p-5">
      <p className="font-bold text-acento-texto">{titulo}</p>
      <ul className="space-y-2">
        {datos.map((d) => (
          <li key={d} className="flex items-start gap-2">
            <Check size={16} className="mt-0.5 shrink-0 text-acento-texto" aria-hidden />
            {d}
          </li>
        ))}
      </ul>
    </aside>
  );
}

const MAX_PDF = 20 * 1024 * 1024;

export interface DatosEspecificacion {
  pdf: File;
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
  const [encima, setEncima] = useState(false);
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
    <div className="anim-entrar space-y-5">
      <Encabezado
        titulo="Sube tu especificación técnica"
        texto="Solo el PDF es obligatorio. El resto ahorra preguntas después."
        volver={volver}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_18rem]">
        <form
          className={`${TARJETA} space-y-4 p-4 sm:p-5`}
          onSubmit={(e) => {
            e.preventDefault();
            if (!pdf) return setProblema('Elige el PDF de la especificación.');
            const datos = new FormData(e.currentTarget);
            empezar({ pdf, nombre: String(datos.get('nombre')).trim(), comuna: String(datos.get('comuna')) || null });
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
            className={`relative flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-5 text-center text-sm has-focus-visible:outline-3 has-focus-visible:outline-acento ${
              encima || pdf ? 'border-marca bg-suave' : 'border-borde hover:border-marca'
            }`}
          >
            {pdf ? <FileText size={28} aria-hidden /> : <FileUp size={28} className="text-tenue" aria-hidden />}
            <span className="max-w-full font-semibold break-words">{pdf?.name ?? 'Elige el PDF o arrástralo aquí'}</span>
            <span className="text-tenue">
              {pdf ? 'Toca para cambiarlo' : 'Hasta 20 MB. También sirve si está escaneado.'}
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
          <Boton type="submit" className="w-full" cargando={ocupado}>
            {ocupado ? 'Subiendo el documento…' : 'Leer la especificación'}
          </Boton>
        </form>
        <div className="space-y-3">
          <Recomendado
            titulo="Ten esto a mano"
            datos={[
              'Las cantidades por partida. Si el PDF no las trae, te las voy a pedir.',
              'La fecha en que necesitas los materiales.',
              'El RUT y el giro de tu empresa, para la orden de compra.',
            ]}
          />
          <button
            type="button"
            onClick={aMateriales}
            className="min-h-11 text-left text-sm font-semibold underline underline-offset-2"
          >
            No tengo el PDF, parto con una lista
          </button>
        </div>
      </div>
    </div>
  );
}

/** Para cada trabajo, los datos que más cambian las cantidades. */
const PROYECTOS = [
  {
    nombre: 'Ya tengo mi lista',
    texto: '',
    ayuda: '20 sacos de cemento\n15 planchas OSB 11,1 mm\n3 cajas de tornillos',
    datos: ['Un material por línea.', 'La cantidad y la unidad de cada uno.', 'La medida o el espesor, si importa.'],
  },
  {
    nombre: 'Remodelar un baño',
    texto: 'Voy a remodelar un baño de ',
    ayuda: '',
    datos: ['Largo, ancho y alto del baño.', 'Si cambias cerámica en piso, muros o ambos.', 'Qué artefactos vas a reemplazar.'],
  },
  {
    nombre: 'Ampliar en madera',
    texto: 'Voy a ampliar un dormitorio en madera de ',
    ayuda: '',
    datos: ['Largo, ancho y alto de la ampliación.', 'Cuántas puertas y ventanas lleva.', 'Cómo va a ser la terminación por dentro y por fuera.'],
  },
  {
    nombre: 'Hacer un radier',
    texto: 'Voy a hacer un radier de ',
    ayuda: '',
    datos: ['Largo, ancho y espesor.', 'Para qué se va a usar: patio, auto o base de una casa.', 'Si lleva malla.'],
  },
  {
    nombre: 'Cambiar una techumbre',
    texto: 'Voy a cambiar una techumbre de ',
    ayuda: '',
    datos: ['Superficie del techo en m².', 'Tipo de cubierta: zinc, teja u otra.', 'Si cambias también la estructura o la aislación.'],
  },
] as const;

export function DesdeMateriales({
  enviar,
  adjuntar,
  ocupado,
  volver,
}: {
  enviar: (texto: string) => Promise<unknown>;
  adjuntar: (archivo: File) => void;
  ocupado: boolean;
  volver: () => void;
}) {
  const [elegido, setElegido] = useState(0);
  const proyecto = PROYECTOS[elegido]!;
  return (
    <div className="anim-entrar space-y-5">
      <Encabezado
        titulo="¿Qué vas a comprar o construir?"
        texto="Elige lo más parecido y completa lo que sepas. El agente propone los materiales y tú decides."
        volver={volver}
      />
      <div role="group" aria-label="Tipo de pedido" className="flex flex-wrap gap-2">
        {PROYECTOS.map((p, i) => (
          <button
            key={p.nombre}
            type="button"
            aria-pressed={i === elegido}
            onClick={() => setElegido(i)}
            className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors ${
              i === elegido ? 'border-marca bg-marca text-white' : 'border-borde bg-white text-texto hover:border-marca'
            }`}
          >
            {p.nombre}
          </button>
        ))}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-2">
          <Compositor
            key={elegido}
            inicial={proyecto.texto}
            enviar={enviar}
            adjuntar={adjuntar}
            ocupado={ocupado}
            ayuda={proyecto.ayuda}
            lineas={5}
          />
          <p className="text-sm text-tenue" role="status">
            {ocupado ? 'Preparando tu pedido…' : 'Con el clip puedes subir tu lista en Excel o CSV.'}
          </p>
        </div>
        <Recomendado titulo="Para afinar las cantidades, dime" datos={proyecto.datos} />
      </div>
    </div>
  );
}
