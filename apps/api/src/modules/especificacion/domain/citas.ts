const plano = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Números de un texto como se escriben en Chile: 1.250,5 → 1250,5.
 * También acepta el punto decimal (0.85), que aparece en muchas especificaciones.
 */
export function numerosDe(texto: string): number[] {
  return (texto.match(/\d+(?:[.,]\d+)*/g) ?? []).flatMap((n) => {
    const chileno = /^\d{1,3}(\.\d{3})+(,\d+)?$|^\d+(,\d+)?$/.test(n)
      ? [Number(n.replaceAll('.', '').replace(',', '.'))]
      : [];
    const puntoDecimal = /^\d+\.\d+$/.test(n) ? [Number(n)] : [];
    const leidos = [...chileno, ...puntoDecimal];
    // Códigos como 4.1.2 no son una cantidad: se leen por partes.
    return leidos.length ? leidos : n.split(/[.,]/).map(Number);
  });
}

export function citaExiste(paginas: string[], pagina: number, cita: string): boolean {
  const hoja = paginas[pagina - 1];
  return hoja !== undefined && plano(cita).length >= 5 && plano(hoja).includes(plano(cita));
}
