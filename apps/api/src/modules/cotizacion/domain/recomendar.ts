import { mejorOferta, type Comparacion, type Cotizacion, type Oferta, type Recomendacion, type Respaldo } from '@aswo/contracts';
import { preciosRaros } from './sospecha.ts';

type Cuadro = Omit<Comparacion, 'recomendacion'>;

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;
const dias = (n: number) => (n === 1 ? '1 día' : `${n} días`);
const dia = (f: string) => f.slice(0, 10).split('-').reverse().join('-');
const entre = (desde: string, hasta: string) => Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000);

/** Lo que respondieron los proveedores, con los precios dudosos marcados y la recomendación. */
export function evaluar(cuadro: Cuadro, c: Pick<Cotizacion, 'items' | 'fecha'>, hoy: string): Comparacion {
  const raros = preciosRaros(cuadro, c.items);
  const ofertas = cuadro.ofertas.map((o) => (raros.has(o.id) ? { ...o, sospecha: raros.get(o.id)! } : o));
  const limpio = {
    ...cuadro,
    ofertas,
    // Un error de tipeo no es la más barata ni un ahorro.
    masBarata: cuadro.masBarata && raros.has(cuadro.masBarata) ? null : cuadro.masBarata,
    ahorro: raros.size ? null : cuadro.ahorro,
  };
  return { ...limpio, recomendacion: recomendar(limpio, c.fecha, hoy) };
}

/** La mejor de las que no se eligieron. La primera comparación es la del pedido que se está comprando. */
export function segundaOferta(
  comparaciones: Comparacion[],
  elegida: Pick<Oferta, 'id' | 'proveedor'>,
  fecha: string | null,
  hoy: string,
): Respaldo | null {
  const [propia, ...otras] = comparaciones.map((c) => {
    const resto = { ...c, ofertas: c.ofertas.filter((o) => o.proveedor !== elegida.proveedor && !o.sospecha) };
    return { ...resto, recomendacion: recomendar(resto, fecha, hoy) };
  });
  const suya = propia && mejorOferta([propia]);
  const mejor = suya ?? mejorOferta(otras);
  if (!mejor) return null;
  const { proveedor, total, dias } = mejor.oferta;
  return { proveedor, total, dias, disponible: Boolean(suya) };
}

/**
 * Primero que el precio sea creíble, después que no falte nada, que llegue a tiempo y el precio.
 * Las fechas vienen como AAAA-MM-DD.
 */
export function recomendar(
  c: Cuadro,
  fecha: string | null,
  hoy: string,
): Recomendacion | null {
  const todas = c.ofertas.filter((o) => o.vigente && o.total > 0);
  if (!todas.length) return null;
  const creibles = todas.filter((o) => !o.sospecha);
  const vigentes = creibles.length ? creibles : todas;
  const menosFaltan = Math.min(...vigentes.map((o) => o.faltan.length));
  const completas = vigentes.filter((o) => o.faltan.length === menosFaltan);
  const plazo = fecha ? entre(hoy, fecha) : null;
  const aTiempo = completas.filter((o) => plazo !== null && o.dias !== null && o.dias <= plazo);
  const grupo = aTiempo.length ? aTiempo : completas;
  const mejor = grupo.reduce((a, b) =>
    b.total < a.total || (b.total === a.total && (b.dias ?? Infinity) < (a.dias ?? Infinity)) ? b : a,
  );

  const motivos = [
    menosFaltan
      ? `Es de las que menos materiales dejan fuera: le ${menosFaltan === 1 ? 'falta 1' : `faltan ${menosFaltan}`}.`
      : 'Tiene todos los materiales.',
    ...(aTiempo.length ? [`Llega en ${dias(mejor.dias!)}, a tiempo para el ${dia(fecha!)}.`] : []),
    todas.length === 1
      ? 'Es la única oferta vigente por ahora.'
      : grupo.length > 1
        ? `Es la más barata de las ${grupo.length} que cumplen.`
        : 'Es la única que cumple.',
  ];

  const avisos: string[] = [];
  for (const o of todas) {
    if (!o.sospecha) continue;
    avisos.push(
      o === mejor
        ? `Su precio puede ser un error: ${o.sospecha}. Llámalo antes de aprobar.`
        : `No recomiendo ${o.proveedor} por ahora: ${o.sospecha}. Puede ser un error.`,
    );
  }
  if (plazo !== null && !aTiempo.length) avisos.push(`Ninguna asegura llegar antes del ${dia(fecha!)}.`);
  const barata = vigentes.reduce((a, b) => (b.total < a.total ? b : a));
  if (barata.total < mejor.total) {
    const porque = barata.faltan.length > menosFaltan ? `no tiene: ${barata.faltan.join(', ')}` : 'no asegura llegar a tiempo';
    avisos.push(`${barata.proveedor} cuesta ${pesos(mejor.total - barata.total)} menos, pero ${porque}.`);
  }
  const rapida = completas
    .filter((o): o is Oferta & { dias: number } => o.dias !== null && mejor.dias !== null && o.dias < mejor.dias)
    .sort((a, b) => a.dias - b.dias || a.total - b.total)[0];
  if (rapida) {
    avisos.push(
      `${rapida.proveedor} llega ${dias(mejor.dias! - rapida.dias)} antes por ${pesos(rapida.total - mejor.total)} más.`,
    );
  }
  for (const i of c.items) {
    const otra = i.precios.find((p) => p.oferta === mejor.id)?.alternativa;
    if (otra) avisos.push(`En vez de ${i.nombre} ofrece ${otra}. Revisa que sirva.`);
  }
  if (c.pendientes.length) {
    avisos.push(
      c.pendientes.length === 1
        ? `Falta la respuesta de ${c.pendientes[0]!.proveedor}.`
        : `Faltan ${c.pendientes.length} respuestas: la recomendación puede cambiar.`,
    );
  }
  return { oferta: mejor.id, motivos, avisos };
}
