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
  siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, docena: 12,
  trece: 13, catorce: 14, quince: 15, dieciséis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiún: 21, veintiuno: 21, veintiuna: 21, veintidós: 22, veintitrés: 23, veinticuatro: 24, veinticinco: 25,
  veintiséis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  cien: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, quinientos: 500, quinientas: 500, mil: 1000,
};

/** También cuenta los números en palabras: "dos tableros", "treinta y cinco sacos". */
export const numerosEscritos = (texto: string): number[] => [
  ...numerosDe(texto),
  ...(texto.toLowerCase().match(/\p{L}+/gu) ?? []).flatMap((p, i, todas) => {
    const n = ESCRITOS[p] ?? [];
    const unidad = todas[i + 1] === 'y' ? ESCRITOS[todas[i + 2] ?? ''] : undefined;
    return typeof n === 'number' && n >= 30 && n < 100 && unidad && unidad < 10 ? [n, n + unidad] : n;
  }),
];

export function citaExiste(paginas: string[], pagina: number, cita: string): boolean {
  const hoja = paginas[pagina - 1];
  return hoja !== undefined && plano(cita).length >= 5 && plano(hoja).includes(plano(cita));
}
