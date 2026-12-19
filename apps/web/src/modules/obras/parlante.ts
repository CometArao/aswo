/** Un instante de silencio, para habilitar el sonido con un toque de la persona. */
const SILENCIO = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';

type Reproductor = Pick<HTMLAudioElement, 'src' | 'ended' | 'play' | 'pause' | 'removeAttribute'>;

/** La voz del agente: una sola a la vez, y siempre la última respuesta. */
export class Parlante {
  readonly #audio: Reproductor;
  #habilitado = false;
  /** El navegador no dejó sonar esta respuesta: parte con el próximo toque. */
  #bloqueada = false;
  #turno = 0;

  constructor(audio: Reproductor) {
    this.#audio = audio;
  }

  get #conRespuesta() {
    return this.#audio.src.startsWith('blob:');
  }

  /** Con un toque o una tecla: el celular solo deja sonar al reproductor que partió así. */
  habilitar() {
    if (this.#bloqueada) return this.#seguir();
    // Con una respuesta puesta no se toca: el silencio la cortaría.
    if (this.#habilitado || this.#conRespuesta) return;
    this.#habilitado = true;
    this.#audio.src = SILENCIO;
    this.#audio.play().catch(() => (this.#habilitado = false));
  }

  /** Corta lo que suena y lo que se esté preparando. Devuelve el turno de la respuesta que viene. */
  cortar(): number {
    this.#bloqueada = false;
    this.#audio.pause();
    if (this.#conRespuesta) {
      URL.revokeObjectURL(this.#audio.src);
      this.#audio.removeAttribute('src');
    }
    return ++this.#turno;
  }

  /** Si mientras se preparaba empezó otra cosa, no suena. Con la voz apagada queda lista para cuando la active. */
  async poner(audio: Blob, turno: number, activa: () => boolean) {
    if (turno !== this.#turno) return;
    this.#audio.src = URL.createObjectURL(audio);
    if (!activa()) return;
    try {
      await this.#audio.play();
      this.#habilitado = true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotAllowedError') this.#bloqueada = true;
      throw e;
    }
  }

  pausar() {
    this.#bloqueada = false;
    this.#audio.pause();
  }

  /** Sigue donde quedó. Si ya había terminado, no repite. */
  reanudar() {
    if (!this.#conRespuesta) return this.habilitar();
    if (!this.#audio.ended) this.#seguir();
  }

  #seguir() {
    this.#bloqueada = false;
    this.#audio.play().then(
      () => (this.#habilitado = true),
      (e: unknown) => {
        if (e instanceof DOMException && e.name === 'NotAllowedError') this.#bloqueada = true;
      },
    );
  }
}
