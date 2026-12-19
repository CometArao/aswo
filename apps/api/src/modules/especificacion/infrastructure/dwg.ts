import { randomUUID } from 'node:crypto';
import { createModule } from '@mlightcad/libredwg-web';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';

/** LibreDWG marca con 128 o más los errores que impiden leer el archivo; lo menor son advertencias. */
const ERROR_GRAVE = 128;

type Modulo = Awaited<ReturnType<typeof createModule>>;
let modulo: Promise<Modulo> | null = null;
/** El WebAssembly pesa: se carga la primera vez que alguien sube un DWG. */
const cargar = () => (modulo ??= createModule());

/** Los DWG empiezan con la versión: AC1015 (2000), AC1018 (2004), AC1024 (2010), AC1032 (2018)… */
export const esDwg = (archivo: Uint8Array) => /^AC10\d\d/.test(Buffer.from(archivo.subarray(0, 6)).toString('latin1'));

/** Convierte un DWG a DXF de texto con LibreDWG, para medirlo con el mismo lector de los DXF. */
export async function dwgADxf(nombre: string, archivo: Uint8Array): Promise<Uint8Array> {
  const m = await cargar();
  const id = randomUUID();
  const entrada = `/tmp-${id}.dwg`;
  const salida = `/tmp-${id}.dxf`;
  try {
    m.FS.writeFile(entrada, archivo);
    const error = m.dwg_write_dxf(entrada, salida);
    if (error >= ERROR_GRAVE || !m.FS.analyzePath(salida, false).exists) {
      throw new ErrorNegocio('invalido', `No pude leer ${nombre}. Guárdalo como DWG 2018 o anterior, o expórtalo a DXF.`);
    }
    return m.FS.readFile(salida) as Uint8Array;
  } finally {
    for (const ruta of [entrada, salida]) if (m.FS.analyzePath(ruta, false).exists) m.FS.unlink(ruta);
  }
}
