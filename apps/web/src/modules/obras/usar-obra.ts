import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { VistaObra } from '@aswo/contracts';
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
