import { useEffect, useState } from 'react';

export const pesos = (n: number) =>
  n.toLocaleString('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });

/** Día sin hora: se lee a mediodía para que la zona horaria no lo cambie. */
export const dia = (f: string) => new Date(`${f.slice(0, 10)}T12:00:00`).toLocaleDateString('es-CL');

/** Entrega el valor cuando deja de cambiar, para no buscar en cada letra. */
export function useDemora<T>(valor: T, ms: number): T {
  const [quieto, setQuieto] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setQuieto(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return quieto;
}

/** Acepta 1.250,5 y 1250.5. Devuelve null si no es un número. */
export function leerNumero(texto: string): number | null {
  const limpio = texto.trim();
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$|^\d+(,\d+)?$/.test(limpio)) {
    return Number(limpio.replaceAll('.', '').replace(',', '.'));
  }
  return /^\d+\.\d+$/.test(limpio) ? Number(limpio) : null;
}

export const numero = (n: number, decimales = 4) => n.toLocaleString('es-CL', { maximumFractionDigits: decimales });
