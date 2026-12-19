/** Lo que la persona hizo sin internet, en orden. No sabe qué es cada cosa: solo cuándo sale. */
export interface EnEspera {
  id: string;
  orden: number;
  /** Con la compra trabada, lo que sigue de esa compra espera. */
  obra: string | null;
  tipo: string;
  intentos: number;
}

/** corte = se acabó la señal o la sesión; espera = se prueba más tarde; falla = no va a resultar. */
export type Tropiezo = 'corte' | 'espera' | 'falla';

interface Piezas<T extends EnEspera> {
  almacen: { todos(): Promise<T[]>; guardar(x: T): Promise<unknown>; borrar(id: string): Promise<unknown> };
  puede: () => boolean;
  sale: (x: T) => boolean;
  ejecutar: (x: T) => Promise<unknown>;
  clasificar: (e: unknown) => Tropiezo;
  explicar: (x: T, e: unknown) => string;
  /** Con varias pestañas abiertas, envía una sola. */
  turno?: (tarea: () => Promise<void>) => Promise<unknown>;
  reintentar?: number;
}

interface Foto<T> {
  items: T[];
  /** Lo que está saliendo en este momento. */
  ahora: string | null;
  fallas: string[];
}

const MAX_INTENTOS = 60;

export class Cola<T extends EnEspera> {
  readonly #p: Piezas<T>;
  readonly #oyentes = new Set<() => void>();
  #foto: Foto<T> = { items: [], ahora: null, fallas: [] };
  #corriendo: Promise<void> | null = null;
  #reintento: ReturnType<typeof setTimeout> | undefined;

  constructor(piezas: Piezas<T>) {
    this.#p = piezas;
  }

  ver = () => this.#foto;
  suscribir = (f: () => void) => {
    this.#oyentes.add(f);
    return () => void this.#oyentes.delete(f);
  };

  #cambiar(c: Partial<Foto<T>>) {
    this.#foto = { ...this.#foto, ...c };
    for (const f of [...this.#oyentes]) f();
  }

  async cargar() {
    const items = await this.#p.almacen.todos();
    this.#cambiar({ items: items.sort((a, b) => a.orden - b.orden) });
  }

  /** Agrega algo, o cambia lo que ya estaba con el mismo id. Queda guardado antes de mostrarse. */
  async guardar(x: T) {
    await this.#p.almacen.guardar(x);
    const otros = this.#foto.items.filter((i) => i.id !== x.id);
    this.#cambiar({ items: [...otros, x].sort((a, b) => a.orden - b.orden) });
  }

  async quitar(id: string) {
    await this.#p.almacen.borrar(id);
    this.#cambiar({ items: this.#foto.items.filter((i) => i.id !== id) });
  }

  fallar = (texto: string) => this.#cambiar({ fallas: [...this.#foto.fallas, texto] });
  olvidarFallas = () => this.#cambiar({ fallas: [] });

  /** Envía todo lo que se pueda. Si ya está enviando, es la misma vuelta. */
  enviar(): Promise<void> {
    clearTimeout(this.#reintento);
    this.#corriendo ??= this.#vuelta().finally(() => {
      this.#corriendo = null;
      if (this.#p.puede() && this.#foto.items.some(this.#p.sale)) {
        this.#reintento = setTimeout(() => void this.enviar(), this.#p.reintentar ?? 15_000);
      }
    });
    return this.#corriendo;
  }

  /** Espera a que salgan los que cumplen, o a que no se pueda seguir. */
  async alDia(cuales: (x: T) => boolean) {
    const faltan = () => this.#p.puede() && this.#foto.items.some(cuales);
    if (!faltan()) return;
    await new Promise<void>((ok) => {
      const soltar = this.suscribir(() => {
        if (!faltan()) listo();
      });
      const listo = () => {
        soltar();
        ok();
      };
      void this.enviar().then(listo);
    });
  }

  async #vuelta() {
    if (!this.#p.puede() || !this.#foto.items.some(this.#p.sale)) return;
    const tarea = async () => {
      await this.cargar();
      await this.#recorrer();
    };
    try {
      await (this.#p.turno ? this.#p.turno(tarea) : tarea());
    } catch (e) {
      console.error('No se pudo enviar lo pendiente', e);
    } finally {
      this.#cambiar({ ahora: null });
    }
  }

  async #recorrer() {
    const vistos = new Set<string>();
    const trabadas = new Set<string>();
    const tema = (x: T) => x.obra ?? x.id;
    while (this.#p.puede()) {
      const quedan = this.#foto.items.filter((x) => this.#p.sale(x) && !vistos.has(x.id) && !trabadas.has(tema(x)));
      // Los cambios a la lista son instantáneos y van primero: un mensaje puede tardar medio minuto.
      const x = quedan.find((i) => i.tipo === 'edicion') ?? quedan[0];
      if (!x) return;
      vistos.add(x.id);
      const intento = { ...x, intentos: x.intentos + 1 };
      await this.guardar(intento);
      this.#cambiar({ ahora: x.id });
      try {
        await this.#p.ejecutar(intento);
      } catch (e) {
        const que = this.#p.clasificar(e);
        if (que === 'corte') return;
        if (que === 'espera' && intento.intentos < MAX_INTENTOS) {
          trabadas.add(tema(x));
          continue;
        }
        this.fallar(this.#p.explicar(x, e));
      }
      await this.quitar(x.id);
    }
  }
}
