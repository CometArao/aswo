import { rutValido, type EstadoOrden } from '@aswo/contracts';

export type Cuenta = EstadoOrden['banco'];

/** Lo que se repite en cualquier razón social no prueba que sea la misma empresa. */
const GENERICAS =
  /^(de|del|la|las|los|el|en|por|spa|sa|ltda|limitada|eirl|cia|compania|sociedad|empresa|comercial|comercializadora|ferreteria|ferreterias|materiales|construccion|constructora|distribuidora|importadora|servicios|demo|don|dona)$/;

const palabras = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('.', '')
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 1);
const propias = (t: string) => {
  const todas = palabras(t);
  const suyas = todas.filter((p) => !GENERICAS.test(p));
  return suyas.length ? suyas : todas;
};

const dato = (c: Cuenta, nombre: string) => c.find((d) => d.nombre === nombre)?.valor.trim() ?? '';
const numero = (c: Cuenta) => dato(c, 'Número de cuenta').replace(/\D/g, '').replace(/^0+/, '');
const rut = (c: Cuenta) => dato(c, 'RUT').replace(/[^\dkK]/g, '').toUpperCase();
const distinto = (a: string, b: string) => Boolean(a && b && a !== b);

/**
 * Que la cuenta donde se va a transferir sea del proveedor. null = nada raro.
 * Solo avisa: un nombre de fantasía distinto de la razón social es normal, y por eso se pide llamar.
 */
export function alertaCuenta(cuenta: Cuenta, proveedor: string, conocidas: Cuenta[]): string | null {
  if (!cuenta.length) return null;
  const otra = conocidas.find((k) => distinto(numero(k), numero(cuenta)));
  if (otra) {
    // Solo el final: alcanza para reconocerla sin repetir la cuenta completa.
    return `La cuenta de ${proveedor} cambió: antes terminaba en ${numero(otra).slice(-4)} y ahora en ${numero(cuenta).slice(-4)}.`;
  }
  if (conocidas.some((k) => distinto(rut(k), rut(cuenta)))) return `El RUT de la cuenta de ${proveedor} cambió.`;
  const titular = dato(cuenta, 'Titular');
  if (!titular) return 'La cuenta no dice a nombre de quién está.';
  if (rut(cuenta) && !rutValido(rut(cuenta))) return 'El RUT de la cuenta no es válido.';
  const suyas = new Set(propias(titular));
  return propias(proveedor).some((p) => suyas.has(p))
    ? null
    : `La cuenta está a nombre de ${titular}, no de ${proveedor}. Puede ser su razón social.`;
}
