import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { PEDIDO_VACIO, mismoMaterial, sumarLineas, type CambioPedido, type LineaLista, type VistaObra } from '@aswo/contracts';
import { api } from '../../lib/api';

/**
 * Mientras se lee el documento, pregunta seguido para mostrar el progreso real por etapa. Después,
 * cada tanto: el agente también escribe por su cuenta cuando responde un proveedor.
 */
export function useObra(id: string) {
  const cache = useQueryClient();
  const consulta = useQuery({
    queryKey: ['obra', id],
    queryFn: () => api.obra(id),
    refetchInterval: (q) => (q.state.data?.estado === 'leyendo' ? 1800 : 15_000),
  });
  const aviso = consulta.data?.mensajes.findLast((m) => m.avisado)?.avisado;
  useEffect(() => {
    if (!aviso) return;
    // Lo que avisó se ve también al lado, sin esperar la próxima consulta.
    for (const clave of ['cotizaciones', 'comparacion', 'estado-orden']) void cache.invalidateQueries({ queryKey: [clave] });
  }, [aviso, cache]);
  return consulta;
}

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
 * Cambios pequeños a la obra. Se ven al instante y se guardan en orden: varios clics
 * seguidos no se pisan ni hacen esperar.
 */
function useEdicion(id: string) {
  const cache = useQueryClient();
  const clave = ['obra', id];
  const mutationKey = ['edicion', id];
  const { mutate, error } = useMutation({
    mutationKey,
    scope: { id: mutationKey.join() },
    mutationFn: (guardar: () => Promise<VistaObra>) => guardar(),
    onSuccess: (obra) => {
      // Con otro cambio en camino, la respuesta ya quedó atrás.
      if (cache.isMutating({ mutationKey }) === 1) cache.setQueryData(clave, obra);
      void cache.invalidateQueries({ queryKey: ['obras'] });
    },
    onError: () => cache.invalidateQueries({ queryKey: clave }),
  });
  return {
    error,
    actual: () => cache.getQueryData<VistaObra>(clave),
    editar(cambio: Partial<VistaObra>, guardar: () => Promise<VistaObra>) {
      // Una respuesta pedida antes no debe deshacer este cambio.
      void cache.cancelQueries({ queryKey: clave });
      cache.setQueryData<VistaObra>(clave, (o) => (o ? { ...o, ...cambio } : o));
      mutate(guardar);
    },
  };
}

export function useLista(id: string) {
  const { error, actual, editar } = useEdicion(id);
  const lista = () => actual()?.lista ?? [];
  const guardar = (...lineas: LineaLista[]) =>
    editar({ lista: [...new Map([...lista(), ...lineas].map((l) => [l.clave, l])).values()] }, () =>
      api.guardarEnLista(id, lineas),
    );
  return {
    error,
    guardar,
    /** Elegir dos veces el mismo producto suma cantidad. */
    agregar(...nuevas: LineaLista[]) {
      const claves = new Set(nuevas.map((l) => l.clave));
      guardar(...sumarLineas(lista(), nuevas).filter((l) => claves.has(l.clave)));
    },
    quitar: (clave: string) =>
      editar({ lista: lista().filter((x) => x.clave !== clave) }, () => api.quitarDeLista(id, clave)),
  };
}

/** Lo que la persona no necesita: el agente no se lo vuelve a recomendar. */
export function useDescartes(id: string) {
  const { error, actual, editar } = useEdicion(id);
  return {
    error,
    descartar(nombre: string, descartar = true) {
      const otros = (actual()?.descartados ?? []).filter((x) => !mismoMaterial(x, nombre));
      editar({ descartados: descartar ? [...otros, nombre] : otros }, () => api.descartar(id, { nombre, descartar }));
    },
  };
}

/** Entrega y pago: los mismos datos que anota el agente en la conversación. */
export function usePedido(id: string) {
  const { error, actual, editar } = useEdicion(id);
  return {
    error,
    cambiar: (c: CambioPedido) =>
      editar({ pedido: { ...PEDIDO_VACIO, ...actual()?.pedido, ...c } }, () => api.guardarPedido(id, c)),
  };
}
