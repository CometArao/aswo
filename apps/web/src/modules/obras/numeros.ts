/** Acepta 1.250,5 y 1250.5. Devuelve null si no es un número. */
export function leerNumero(texto: string): number | null {
  const limpio = texto.trim();
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$|^\d+(,\d+)?$/.test(limpio)) {
    return Number(limpio.replaceAll('.', '').replace(',', '.'));
  }
  return /^\d+\.\d+$/.test(limpio) ? Number(limpio) : null;
}

export const numero = (n: number, decimales = 4) => n.toLocaleString('es-CL', { maximumFractionDigits: decimales });
