import { useQuery } from '@tanstack/react-query';
import { LoaderCircle, Mic, Square, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Mensaje } from '@aswo/contracts';
import { api } from '../../lib/api';
import { hayInternet } from '../../lib/red';

const MAX_SEGUNDOS = 60;
const CLAVE_ESCUCHAR = 'aswo:respuestas-con-voz';

/** El servidor dice si tiene ElevenLabs configurado. Sin eso, la voz no aparece. */
export function useVozDisponible(): boolean {
  const { data } = useQuery({ queryKey: ['voz'], queryFn: api.estadoVoz, staleTime: Infinity, retry: false });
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

let reproduciendo: HTMLAudioElement | null = null;

/** Si la persona lo eligió, lee en voz alta las respuestas del agente. */
export function useRespuestasConVoz() {
  const [activa, setActiva] = useState(() => localStorage.getItem(CLAVE_ESCUCHAR) === '1');
  const cambiar = () =>
    setActiva((a) => {
      localStorage.setItem(CLAVE_ESCUCHAR, a ? '0' : '1');
      if (a) reproduciendo?.pause();
      return !a;
    });
  const leer = useCallback(
    async (m: Mensaje) => {
      const texto = textoParaVoz(m);
      if (!activa || !texto) return;
      try {
        const audio = new Audio(URL.createObjectURL(await api.hablar(texto)));
        reproduciendo?.pause();
        reproduciendo = audio;
        audio.onended = () => URL.revokeObjectURL(audio.src);
        await audio.play();
      } catch {
        // Leer en voz alta es un extra: si falla, la respuesta igual está escrita.
      }
    },
    [activa],
  );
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
 * Graba lo que dice la persona, lo transcribe con ElevenLabs y lo envía como un mensaje escrito:
 * pasa por las mismas reglas y revisiones que el texto.
 */
export function BotonMicrofono({
  enviar,
  ocupado,
  alFallar,
}: {
  enviar: (texto: string) => Promise<unknown>;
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
      title={grabando ? 'Toca para terminar y enviar' : 'Habla con el agente'}
      className={`flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 disabled:opacity-50 ${
        grabando ? 'bg-red-600 text-white' : 'text-tenue hover:bg-suave hover:text-marca'
      }`}
    >
      {grabando ? <Square size={16} aria-hidden /> : <Mic size={20} aria-hidden />}
      {grabando ? <span className="text-sm font-semibold tabular-nums">0:{String(segundos).padStart(2, '0')}</span> : null}
      <span className="sr-only">{grabando ? 'Terminar y enviar' : 'Hablar con el agente'}</span>
    </button>
  );
}
