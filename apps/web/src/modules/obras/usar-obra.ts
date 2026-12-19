import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LineaLista, VistaObra } from '@aswo/contracts';
import { api } from '../../lib/api';

/** Mientras se lee el documento, pregunta cada pocos segundos si ya terminó. */
export const useObra = (id: string) =>
  useQuery({
    queryKey: ['obra', id],
    queryFn: () => api.obra(id),
    refetchInterval: (q) => (q.state.data?.estado === 'leyendo' ? 3000 : false),
  });

/** Toda acción devuelve la obra completa: se guarda tal cual, sin volver a pedirla. */
export function useCambiarObra<T>(id: string, accion: (datos: T) => Promise<VistaObra>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: accion,
    onSuccess: (obra) => {
      cache.setQueryData(['obra', id], obra);
      void cache.invalidateQueries({ queryKey: ['obras'] });
    },
  });
}

/**
 * Lista de materiales de la obra. Se ve al instante y se guarda en orden: varios clics
 * seguidos no se pisan ni hacen esperar.
 */
export function useLista(id: string) {
  const cache = useQueryClient();
  const clave = ['obra', id];
  const mutationKey = ['lista', id];
  const actual = () => cache.getQueryData<VistaObra>(clave)?.lista ?? [];
  const poner = (lista: LineaLista[]) => {
    // Una respuesta pedida antes no debe deshacer este cambio.
    void cache.cancelQueries({ queryKey: clave });
    cache.setQueryData<VistaObra>(clave, (o) => (o ? { ...o, lista } : o));
  };
  const { mutate, error } = useMutation({
    mutationKey,
    scope: { id: mutationKey.join() },
    mutationFn: (c: { guardar: LineaLista } | { quitar: string }) =>
      'guardar' in c ? api.guardarEnLista(id, c.guardar) : api.quitarDeLista(id, c.quitar),
    onSuccess: (obra) => {
      // Con otro cambio en camino, la respuesta ya quedó atrás.
      if (cache.isMutating({ mutationKey }) === 1) cache.setQueryData(clave, obra);
      void cache.invalidateQueries({ queryKey: ['obras'] });
    },
    onError: () => cache.invalidateQueries({ queryKey: clave }),
  });
  const guardar = (l: LineaLista) => {
    const lista = actual();
    poner(lista.some((x) => x.clave === l.clave) ? lista.map((x) => (x.clave === l.clave ? l : x)) : [...lista, l]);
    mutate({ guardar: l });
  };
  return {
    error,
    guardar,
    /** Elegir dos veces el mismo producto suma cantidad. */
    agregar(l: LineaLista) {
      const ya = actual().find((x) => x.clave === l.clave);
      guardar(ya ? { ...ya, cantidad: ya.cantidad + l.cantidad } : l);
    },
    quitar(quitada: string) {
      poner(actual().filter((x) => x.clave !== quitada));
      mutate({ quitar: quitada });
    },
  };
}
