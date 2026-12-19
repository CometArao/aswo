/** Lo que se guarda en este equipo: copia de las compras y lo que espera internet. */
export type Cajon = 'datos' | 'pendientes';

let abierta: Promise<IDBDatabase> | null = null;

function abrir(): Promise<IDBDatabase> {
  abierta ??= new Promise<IDBDatabase>((ok, falla) => {
    const r = indexedDB.open('aswo-obras', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('datos');
      r.result.createObjectStore('pendientes');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falla(r.error);
  }).catch((e: unknown) => {
    abierta = null;
    throw e;
  });
  return abierta;
}

async function usar<T>(cajon: Cajon, modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await abrir()).transaction(cajon, modo);
  const r = f(tx.objectStore(cajon));
  return new Promise((ok, falla) => {
    tx.oncomplete = () => ok(r.result);
    tx.onerror = tx.onabort = () => falla(tx.error ?? r.error);
  });
}

export const leer = <T>(cajon: Cajon, clave: string) =>
  usar<T | undefined>(cajon, 'readonly', (s) => s.get(clave) as IDBRequest<T | undefined>);
export const leerTodo = <T>(cajon: Cajon) => usar<T[]>(cajon, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
export const guardar = (cajon: Cajon, clave: string, valor: unknown) =>
  usar(cajon, 'readwrite', (s) => s.put(valor, clave)).then(() => undefined);
export const borrar = (cajon: Cajon, clave: string) => usar(cajon, 'readwrite', (s) => s.delete(clave));
export const vaciar = (cajon: Cajon) => usar(cajon, 'readwrite', (s) => s.clear());
