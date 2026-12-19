import { ErrorNegocio } from '../../../shared/error-negocio.ts';

export interface ConfigElevenLabs {
  clave: string | undefined;
  /** Voz de la respuesta hablada. Por defecto una voz multilingüe que habla bien en español. */
  voz?: string | undefined;
  url?: string | undefined;
  buscar?: typeof fetch;
}

/** Voz premade multilingüe de ElevenLabs. Se cambia con ELEVENLABS_VOICE_ID. */
const VOZ = 'JBFqnCBsd6RMkjVDRZzb';
const ESPERA_MS = 30_000;

/** Habla con ElevenLabs: transcribe lo que dice la persona y lee en voz alta lo que responde el agente. */
export class ElevenLabs {
  readonly #c: ConfigElevenLabs;

  constructor(c: ConfigElevenLabs) {
    this.#c = c;
  }

  get disponible(): boolean {
    return Boolean(this.#c.clave);
  }

  async #llamar(ruta: string, init: RequestInit): Promise<Response> {
    const { clave, url = 'https://api.elevenlabs.io', buscar = fetch } = this.#c;
    if (!clave) throw new ErrorNegocio('servicio_externo', 'La voz no está configurada en el servidor.');
    let r: Response;
    try {
      r = await buscar(`${url}${ruta}`, {
        ...init,
        headers: { ...init.headers, 'xi-api-key': clave },
        signal: AbortSignal.timeout(ESPERA_MS),
      });
    } catch {
      throw new ErrorNegocio('servicio_externo', 'No pude conectarme con el servicio de voz. Intenta de nuevo.');
    }
    if (!r.ok) {
      console.error('ElevenLabs rechazó', ruta.split('?')[0], r.status, (await r.text().catch(() => '')).slice(0, 300));
      // El detalle puede traer datos de la cuenta: no se muestra a la persona.
      throw new ErrorNegocio(
        'servicio_externo',
        r.status === 429
          ? 'El servicio de voz está ocupado. Intenta en un momento.'
          : [401, 402, 403].includes(r.status)
            ? 'La cuenta de ElevenLabs no permite usar esta voz: revisa los permisos de la clave y los créditos.'
            : 'El servicio de voz falló. Intenta de nuevo.',
      );
    }
    return r;
  }

  /** Audio de la persona → texto en español (modelo Scribe). */
  async transcribir(audio: Uint8Array, tipo: string): Promise<string> {
    const f = new FormData();
    f.set('model_id', 'scribe_v1');
    f.set('language_code', 'spa');
    f.set('tag_audio_events', 'false');
    f.set('file', new Blob([audio], { type: tipo || 'audio/webm' }), 'voz.webm');
    const r = await this.#llamar('/v1/speech-to-text', { method: 'POST', body: f });
    const { text } = (await r.json()) as { text?: string };
    return (text ?? '').trim();
  }

  /** Texto del agente → audio MP3. */
  async hablar(texto: string): Promise<Uint8Array> {
    const r = await this.#llamar(`/v1/text-to-speech/${this.#c.voz || VOZ}?output_format=mp3_44100_64`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text: texto, model_id: 'eleven_flash_v2_5', language_code: 'es' }),
    });
    return new Uint8Array(await r.arrayBuffer());
  }
}
