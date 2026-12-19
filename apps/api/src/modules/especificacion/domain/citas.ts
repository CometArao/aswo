const plano = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Números de un texto como se escriben en Chile: 1.250,5 → 1250,5.
 * También acepta el punto decimal (0.85), que aparece en muchas especificaciones.
 */
export const numerosDe = (texto: string): number[] => lecturasDe(texto).flat();

/** Un grupo por número, con sus lecturas posibles: 129.710 puede ser 129710 o 129,71. */
export function lecturasDe(texto: string): number[][] {
  return (texto.match(/\d+(?:[.,]\d+)*/g) ?? []).flatMap((n) => {
    const chileno = /^\d{1,3}(\.\d{3})+(,\d+)?$|^\d+(,\d+)?$/.test(n)
      ? [Number(n.replaceAll('.', '').replace(',', '.'))]
      : [];
    const puntoDecimal = /^\d+\.\d+$/.test(n) ? [Number(n)] : [];
    const leidos = [...chileno, ...puntoDecimal];
    // Códigos como 4.1.2 no son una cantidad: se leen por partes.
    return leidos.length ? [leidos] : n.split(/[.,]/).map((x) => [Number(x)]);
  });
}

const ESCRITOS: Record<string, number> = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6,
  siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
};

/** También cuenta los números en palabras: "dos tableros". */
export const numerosEscritos = (texto: string): number[] => [
  ...numerosDe(texto),
  ...(texto.toLowerCase().match(/\p{L}+/gu) ?? []).flatMap((p) => ESCRITOS[p] ?? []),
];

export function citaExiste(paginas: string[], pagina: number, cita: string): boolean {
  const hoja = paginas[pagina - 1];
  return hoja !== undefined && plano(cita).length >= 5 && plano(hoja).includes(plano(cita));
}
