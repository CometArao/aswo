import type { Alerta, Cotizacion } from './tipos.ts';

const DIA = 86_400_000;

export interface Condiciones {
  /** Fecha ISO de hoy. Se recibe para que el resultado sea reproducible. */
  hoy: string;
  plazoMaximoDias: number;
}

/** Marca lo que suele quedar en la letra chica de una cotización. */
export function revisarRiesgos(c: Cotizacion, cond: Condiciones): Alerta[] {
  const alertas: Alerta[] = [];
  const agregar = (nivel: Alerta['nivel'], codigo: Alerta['codigo'], texto: string) =>
    alertas.push({ nivel, codigo, mensaje: `${c.proveedor}: ${texto}` });

  const dias = Math.round((Date.parse(c.validaHasta) - Date.parse(cond.hoy)) / DIA);
  if (!Number.isFinite(dias)) {
    agregar('bloquea', 'oferta_invalida', 'la fecha de validez no se entiende.');
  } else if (dias < 0) {
    agregar('bloquea', 'vencida', `la cotización venció el ${c.validaHasta}.`);
  } else if (dias <= 5) {
    const cuando = dias === 0 ? 'hoy' : `en ${dias} ${dias === 1 ? 'día' : 'días'}`;
    agregar('advierte', 'vence_pronto', `vence ${cuando}.`);
  }

  if (!(c.plazoDias <= cond.plazoMaximoDias)) {
    agregar(
      'bloquea',
      'plazo_excedido',
      `entrega en ${c.plazoDias} días y la obra espera hasta ${cond.plazoMaximoDias}.`,
    );
  }
  if (c.flete === null) {
    agregar('advierte', 'flete_estimado', 'no informa flete; se estimó por distancia.');
  } else if (!(Number.isFinite(c.flete) && c.flete >= 0)) {
    agregar('bloquea', 'oferta_invalida', 'el flete informado no es válido.');
  }
  if (c.anticipo > 0) {
    agregar('advierte', 'anticipo', `pide ${Math.round(c.anticipo * 100)} % de anticipo.`);
  }
  if (c.sujetaAAlza) {
    agregar('advierte', 'sujeto_a_alza', 'los precios pueden subir antes de confirmar.');
  }
  for (const item of c.items) {
    if (item.sustituto && !item.sustituto.aprobado) {
      agregar(
        'advierte',
        'sustituto_sin_aprobar',
        `ofrece «${item.sustituto.producto}» como sustituto; no se usa hasta aprobarlo.`,
      );
    }
  }
  return alertas;
}
