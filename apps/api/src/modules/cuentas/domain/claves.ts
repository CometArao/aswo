import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const COSTO = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

const derivar = (clave: string, sal: Buffer) =>
  new Promise<Buffer>((ok, falla) =>
    scrypt(clave.normalize('NFKC'), sal, 32, COSTO, (e, r) => (e ? falla(e) : ok(r))),
  );

export async function cifrarClave(clave: string): Promise<string> {
  const sal = randomBytes(16);
  return `${sal.toString('base64url')}.${(await derivar(clave, sal)).toString('base64url')}`;
}

export async function claveCorrecta(clave: string, guardada: string): Promise<boolean> {
  const [sal = '', hash = ''] = guardada.split('.');
  const esperado = Buffer.from(hash, 'base64url');
  const dado = await derivar(clave, Buffer.from(sal, 'base64url'));
  return esperado.length === dado.length && timingSafeEqual(esperado, dado);
}

export const nuevoToken = () => randomBytes(32).toString('base64url');

/** El token ya es aleatorio: basta un hash rápido para no guardarlo en claro. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
