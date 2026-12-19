import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, Mic, Square, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Mensaje } from '@aswo/contracts';
import { api } from '../../lib/api';
import { hayInternet } from '../../lib/red';

const MAX_SEGUNDOS = 60;
const CLAVE_ESCUCHAR = 'aswo:respuestas-con-voz';

/** El servidor dice si tiene ElevenLabs configurado. Sin eso, la voz no aparece. */
const ESTADO_VOZ = { queryKey: ['voz'], queryFn: api.estadoVoz, staleTime: Infinity, retry: false };

export function useVozDisponible(): boolean {
  const { data } = useQuery(ESTADO_VOZ);
  return Boolean(data?.disponible) && typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices);
}

const plural = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);

/** Unidades y signos que la voz leería mal o en inglés. */
const PRONUNCIAR: Array<[RegExp, string]> = [
  [/https?:\/\/\S+/g, ''],
  [/[*_#`>|]/g, ''],
  [/\(?\bp[áa]g(?:ina)?s?\.?\s*\d+(?:\s*(?:,|y|-)\s*\d+)*\)?/gi, ''],
  [/\$\s?([\d.]+)/g, '$1 pesos'],
  [/(\d)\s?(?:m2|m²)(?![\p{L}\d])/gu, '$1 metros cuadrados'],
  [/(\d)\s?(?:m3|m³)(?![\p{L}\d])/gu, '$1 metros cúbicos'],
  [/(\d)\s?ml(?![\p{L}\d])/gu, '$1 metros lineales'],
  [/(\d)\s?kg(?![\p{L}\d])/gu, '$1 kilos'],
  [/(\d)\s?mm(?![\p{L}\d])/gu, '$1 milímetros'],
  [/(\d)\s?cm(?![\p{L}\d])/gu, '$1 centímetros'],
  [/(\d)\s?["”]/g, '$1 pulgadas'],
  [/(\d)\s?x\s?(\d)/gi, '$1 por $2'],
  [/\bN[°º]\s?/g, 'número '],
  [/\bUF\b/g, 'U F'],
  [/\bIVA\b/g, 'iva'],
  [/\s{2,}/g, ' '],
  [/\s+([.,;:])/g, '$1'],
];

/**
 * Lo que se dice en voz alta de una respuesta del agente: su mensaje, con unidades y precios
 * dichos en palabras, y una frase si dejó algo para revisar en pantalla. Las listas de productos,
 * precios por tienda, citas y pasos se ven, no se leen: escucharlos sería largo y confuso.
 */
export function textoParaVoz(m: Pick<Mensaje, 'texto' | 'propuestaId' | 'recomendados' | 'agregados' | 'cambios' | 'sinCambiar'>): string {
  let texto = PRONUNCIAR.reduce((t, [re, por]) => t.replace(re, por), m.texto).trim();
  const extra: string[] = [];
  if (m.propuestaId) extra.push('Te dejé una propuesta en pantalla para que la aceptes o la rechaces.');
  if (m.recomendados.length && !m.agregados.length) {
    extra.push(`Te dejé ${plural(m.recomendados.length, 'material', 'materiales')} para revisar en pantalla.`);
  }
  if (m.agregados.length) extra.push(`Quedaron ${plural(m.agregados.length, 'material', 'materiales')} en tu lista.`);
  if (m.sinCambiar.length) extra.push(`Hay ${plural(m.sinCambiar.length, 'cambio', 'cambios')} que no pude hacer, te los dejé escritos.`);
  // Si el mensaje ya lo dice, no se repite.
  for (const e of extra) if (!texto.toLowerCase().includes(e.split(' ').slice(0, 3).join(' ').toLowerCase())) texto += ` ${e}`;
  return texto.slice(0, 1200);
}

/** Un solo reproductor: el celular deja sonar solo al que partió con un toque de la persona. */
const parlante = typeof Audio === 'undefined' ? null : new Audio();
/** Un instante de silencio, para habilitar el sonido con ese toque. */
const SILENCIO = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';
let habilitado = false;
/** El navegador no dejó sonar esta respuesta: parte con el próximo toque. */
let bloqueada = false;

const vozActiva = () => localStorage.getItem(CLAVE_ESCUCHAR) === '1';
const tieneRespuesta = () => Boolean(parlante?.src.startsWith('blob:'));

function habilitar() {
  if (!parlante) return;
  if (bloqueada) {
    bloqueada = false;
    parlante.play().then(
      () => (habilitado = true),
      () => (bloqueada = true),
    );
    return;
  }
  // Con una respuesta puesta no se toca: el silencio la cortaría.
  if (habilitado || tieneRespuesta()) return;
  habilitado = true;
  parlante.src = SILENCIO;
  parlante.play().catch(() => {
    habilitado = false;
  });
}

// Si quedó activada de antes, cualquier toque o tecla habilita el sonido, también desde la pantalla de inicio.
if (parlante) {
  for (const gesto of ['click', 'keydown']) document.addEventListener(gesto, () => vozActiva() && habilitar(), true);
}

function callar() {
  bloqueada = false;
  parlante?.pause();
}

async function sonar(audio: Blob) {
  if (!parlante) return;
  const url = URL.createObjectURL(audio);
  const anterior = parlante.src;
  bloqueada = false;
  parlante.src = url;
  if (anterior.startsWith('blob:')) URL.revokeObjectURL(anterior);
  try {
    await parlante.play();
    habilitado = true;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'NotAllowedError') bloqueada = true;
    throw e;
  }
}

/** Si la persona lo eligió, lee en voz alta las respuestas del agente. */
export function useRespuestasConVoz(alFallar: (mensaje: string) => void) {
  const cache = useQueryClient();
  const [activa, setActiva] = useState(vozActiva);
  const prendida = useRef(activa);
  const turno = useRef(0);

  const leer = async (m: Mensaje) => {
    const texto = textoParaVoz(m);
    if (!prendida.current || !texto) return;
    const este = ++turno.current;
    try {
      // La primera respuesta puede llegar antes de saber si el servidor tiene voz.
      const { disponible } = await cache.ensureQueryData(ESTADO_VOZ);
      if (!disponible) return;
      const audio = await api.hablar(texto);
      // Pudo apagarla, o llegar otra respuesta, mientras se preparaba el audio.
      if (prendida.current && este === turno.current) await sonar(audio);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      alFallar(
        e instanceof DOMException
          ? 'Tu navegador pausó la voz. Toca cualquier parte de la pantalla para escuchar la respuesta.'
          : (e as Error).message,
      );
    }
  };

  /** Al activarla lee la última respuesta: así se sabe al tiro que funciona. */
  const cambiar = (ultima?: Mensaje) => {
    const nueva = !prendida.current;
    prendida.current = nueva;
    setActiva(nueva);
    localStorage.setItem(CLAVE_ESCUCHAR, nueva ? '1' : '0');
    if (!nueva) return callar();
    habilitar();
    if (ultima) void leer(ultima);
  };

  useEffect(() => callar, []);

  return { activa, cambiar, leer };
}

export function BotonEscuchar({ activa, cambiar }: { activa: boolean; cambiar: () => void }) {
  return (
    <button
      type="button"
      onClick={cambiar}
      aria-pressed={activa}
      title={activa ? 'El agente te responde con voz. Toca para solo texto.' : 'Escuchar las respuestas del agente'}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-suave ${activa ? 'text-marca' : 'text-tenue'}`}
    >
      {activa ? <Volume2 size={20} aria-hidden /> : <VolumeX size={20} aria-hidden />}
      <span className="sr-only">{activa ? 'Respuestas con voz activadas' : 'Activar respuestas con voz'}</span>
    </button>
  );
}

/**
 * Graba lo que dice la persona y lo transcribe con ElevenLabs. En la conversación se envía como un mensaje
 * escrito, con las mismas reglas y revisiones; con `dictar` solo se escribe en el formulario.
 */
export function BotonMicrofono({
  enviar,
  ocupado,
  alFallar,
  dictar = false,
}: {
  enviar: (texto: string) => Promise<unknown> | void;
  dictar?: boolean;
  ocupado: boolean;
  alFallar: (mensaje: string | null) => void;
}) {
  const [estado, setEstado] = useState<'listo' | 'grabando' | 'transcribiendo'>('listo');
  const [segundos, setSegundos] = useState(0);
  const grabadora = useRef<MediaRecorder | null>(null);
  const reloj = useRef<number | null>(null);

  const parar = () => {
    if (reloj.current) window.clearInterval(reloj.current);
    if (grabadora.current?.state === 'recording') grabadora.current.stop();
  };
  useEffect(() => parar, []);

  const empezar = async () => {
    alFallar(null);
    if (!hayInternet()) return alFallar('Para escucharte necesito internet. Escríbeme y te respondo cuando vuelva.');
    let flujo: MediaStream;
    try {
      flujo = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      alFallar('No tengo permiso para usar el micrófono. Actívalo en tu navegador.');
      return;
    }
    const partes: Blob[] = [];
    const g = new MediaRecorder(flujo);
    grabadora.current = g;
    g.ondataavailable = (e) => e.data.size && partes.push(e.data);
    g.onstop = async () => {
      flujo.getTracks().forEach((t) => t.stop());
      const audio = new Blob(partes, { type: g.mimeType || 'audio/webm' });
      if (audio.size < 2000) {
        setEstado('listo');
        alFallar('La grabación quedó muy corta. Mantén el micrófono activo mientras hablas.');
        return;
      }
      setEstado('transcribiendo');
      try {
        const { texto } = await api.transcribir(audio);
        await enviar(texto);
      } catch (e) {
        alFallar((e as Error).message);
      } finally {
        setEstado('listo');
      }
    };
    g.start();
    setSegundos(0);
    setEstado('grabando');
    reloj.current = window.setInterval(() => {
      setSegundos((s) => {
        if (s + 1 >= MAX_SEGUNDOS) parar();
        return s + 1;
      });
    }, 1000);
  };

  if (estado === 'transcribiendo') {
    return (
      <span className="flex h-11 w-11 shrink-0 items-center justify-center text-marca" role="status">
        <LoaderCircle size={20} className="animate-spin" aria-hidden />
        <span className="sr-only">Escuchando lo que dijiste…</span>
      </span>
    );
  }
  const grabando = estado === 'grabando';
  return (
    <button
      type="button"
      disabled={ocupado && !grabando}
      onClick={() => (grabando ? parar() : void empezar())}
      aria-pressed={grabando}
      title={grabando ? (dictar ? 'Toca para terminar' : 'Toca para terminar y enviar') : dictar ? 'Dicta con tu voz' : 'Habla con el agente'}
      className={`flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 disabled:opacity-50 ${
        grabando
          ? 'bg-red-600 text-white'
          : dictar
            ? 'border border-borde bg-white text-sm font-semibold text-texto hover:bg-suave'
            : 'text-tenue hover:bg-suave hover:text-marca'
      }`}
    >
      {grabando ? <Square size={16} aria-hidden /> : <Mic size={20} aria-hidden />}
      {grabando ? <span className="text-sm font-semibold tabular-nums">0:{String(segundos).padStart(2, '0')}</span> : null}
      {dictar ? (
        <span>{grabando ? 'Terminar' : 'Dictar'}</span>
      ) : (
        <span className="sr-only">{grabando ? 'Terminar y enviar' : 'Hablar con el agente'}</span>
      )}
    </button>
  );
}
