import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { PEDIDO_VACIO, mismoMaterial, sumarLineas, type CambioPedido, type LineaLista, type VistaObra } from '@aswo/contracts';
import { api, edicion, ErrorApi, type Edicion } from '../../lib/api';
import { dejarPendiente, edicionesAlDia, hayEdiciones, usePendientesDe } from '../../lib/pendientes';
import { hayInternet } from '../../lib/red';
import { avisar } from '../../lib/avisos';

/**
 * Mientras se lee el documento, pregunta seguido para mostrar el progreso real por etapa. Después,
 * cada tanto: el agente también escribe por su cuenta cuando responde un proveedor.
 */
export function useObra(id: string) {
  const cache = useQueryClient();
  const consulta = useQuery({
    queryKey: ['obra', id],
    queryFn: async () => {
      await edicionesAlDia(id);
      return api.obra(id);
    },
    // Seguido, también en otra pestaña: lo que avisa el agente (aceptó la orden, subió la factura) tiene que llegar al tiro.
    refetchInterval: (q) => (q.state.data?.estado === 'leyendo' ? 1800 : document.hidden ? 8_000 : 4_000),
    refetchIntervalInBackground: true,
  });
  const ultimo = consulta.data?.mensajes.findLast((m) => m.avisado);
  const aviso = ultimo?.avisado;
  // El aviso que ya estaba al abrir no se vuelve a anunciar: solo los que llegan mientras se mira.
  const visto = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!aviso) {
      if (consulta.data) visto.current ??= null;
      return;
    }
    // Lo que avisó se ve también al lado, sin esperar la próxima consulta.
    for (const clave of ['cotizaciones', 'comparacion', 'estado-orden']) void cache.invalidateQueries({ queryKey: [clave] });
    const nuevo = visto.current !== undefined && visto.current !== aviso;
    visto.current = aviso;
    if (nuevo && ultimo) void avisar(`ASWO · ${consulta.data!.nombre}`, ultimo.texto, `/obras/${id}`, `aviso-${id}-${aviso}`);
  }, [aviso, cache, consulta.data, id, ultimo]);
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
 * seguidos no se pisan ni hacen esperar. Sin internet quedan en este equipo y salen al volver.
 */
function useEdicion(id: string) {
  const cache = useQueryClient();
  const clave = ['obra', id];
  const mutationKey = ['edicion', id];
  const { mutate, error } = useMutation({
    mutationKey,
    scope: { id: mutationKey.join() },
    mutationFn: async ({ op, detalle }: { op: Edicion; detalle: string }): Promise<VistaObra | null> => {
      // Con otros en espera va detrás de ellos, para no cambiar el orden.
      if (hayInternet() && !hayEdiciones(id)) {
        try {
          return await api.editar(op);
        } catch (e) {
          if (!(e instanceof ErrorApi && e.estado === 0)) throw e;
        }
      }
      await dejarPendiente({ tipo: 'edicion', obra: id, op, detalle });
      return null;
    },
    onSuccess: (obra) => {
      if (!obra) return;
      // Con otro cambio en camino, la respuesta ya quedó atrás.
      if (cache.isMutating({ mutationKey }) === 1) cache.setQueryData(clave, obra);
      void cache.invalidateQueries({ queryKey: ['obras'] });
    },
    onError: () => cache.invalidateQueries({ queryKey: clave }),
  });
  return {
    error,
    actual: () => cache.getQueryData<VistaObra>(clave),
    editar(cambio: Partial<VistaObra>, op: Edicion, detalle: string) {
      // Una respuesta pedida antes no debe deshacer este cambio.
      void cache.cancelQueries({ queryKey: clave });
      cache.setQueryData<VistaObra>(clave, (o) => (o ? { ...o, ...cambio } : o));
      mutate({ op, detalle });
    },
  };
}

export function useLista(id: string) {
  const { error, actual, editar } = useEdicion(id);
  const lista = () => actual()?.lista ?? [];
  const guardar = (...lineas: LineaLista[]) =>
    editar(
      { lista: [...new Map([...lista(), ...lineas].map((l) => [l.clave, l])).values()] },
      edicion.guardarEnLista(id, lineas),
      lineas.length === 1 ? `${lineas[0]!.nombre} en tu lista` : `${lineas.length} materiales en tu lista`,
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
      editar(
        { lista: lista().filter((x) => x.clave !== clave) },
        edicion.quitarDeLista(id, clave),
        `Quitar ${lista().find((x) => x.clave === clave)?.nombre ?? 'un material'}`,
      ),
  };
}

/** Lo que la persona no necesita: el agente no se lo vuelve a recomendar. */
export function useDescartes(id: string) {
  const { error, actual, editar } = useEdicion(id);
  return {
    error,
    descartar(nombre: string, descartar = true) {
      const otros = (actual()?.descartados ?? []).filter((x) => !mismoMaterial(x, nombre));
      editar(
        { descartados: descartar ? [...otros, nombre] : otros },
        edicion.descartar(id, { nombre, descartar }),
        descartar ? `No considerar ${nombre}` : `Volver a considerar ${nombre}`,
      );
    },
  };
}

/** Entrega y pago: los mismos datos que anota el agente en la conversación. */
export function usePedido(id: string) {
  const { error, actual, editar } = useEdicion(id);
  return {
    error,
    cambiar: (c: CambioPedido) =>
      editar({ pedido: { ...PEDIDO_VACIO, ...actual()?.pedido, ...c } }, edicion.pedido(id, c), 'Los datos del pedido'),
  };
}

/** Sube la especificación. Sin internet queda guardada en este equipo y sube sola al volver. */
export function useSubirPdf(id: string) {
  const enEspera = usePendientesDe('pdf', id);
  const cache = useQueryClient();
  const subir = useMutation({
    mutationFn: async (archivo: File): Promise<VistaObra | null> => {
      let intentos = 0;
      if (hayInternet()) {
        try {
          return await api.subirDocumento(id, archivo);
        } catch (e) {
          if (!(e instanceof ErrorApi && e.estado === 0)) throw e;
          intentos = 1;
        }
      }
      if (enEspera.length) throw new Error('Ya hay un PDF en espera. Quítalo para cambiarlo.');
      await dejarPendiente({ tipo: 'pdf', obra: id, archivo }, { intentos });
      return null;
    },
    onSuccess: (obra) => {
      if (!obra) return;
      cache.setQueryData(['obra', id], obra);
      void cache.invalidateQueries({ queryKey: ['obras'] });
    },
  });
  return { subir, enEspera };
}
