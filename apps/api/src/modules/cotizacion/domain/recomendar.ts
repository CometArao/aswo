import type { Comparacion, Oferta, Recomendacion } from '@aswo/contracts';

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;
const dias = (n: number) => (n === 1 ? '1 día' : `${n} días`);
const dia = (f: string) => f.slice(0, 10).split('-').reverse().join('-');
const entre = (desde: string, hasta: string) => Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000);

/**
 * Primero que no falte nada, después que llegue a tiempo y después el precio.
 * Las fechas vienen como AAAA-MM-DD.
 */
export function recomendar(
  c: Omit<Comparacion, 'recomendacion'>,
  fecha: string | null,
  hoy: string,
): Recomendacion | null {
  const vigentes = c.ofertas.filter((o) => o.vigente && o.total > 0);
  if (!vigentes.length) return null;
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
    vigentes.length === 1
      ? 'Es la única oferta vigente por ahora.'
      : grupo.length > 1
        ? `Es la más barata de las ${grupo.length} que cumplen.`
        : 'Es la única que cumple.',
  ];

  const avisos: string[] = [];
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
