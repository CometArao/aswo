import { FileUp, RotateCw } from 'lucide-react';
import type { VistaObra } from '@aswo/contracts';
import { api } from '../../lib/api';
import { Aviso, Boton, Cargando } from '../../ui/piezas';
import { Ficha } from './ficha';
import { useCambiarObra } from './usar-obra';

/** Opcional: de aquí salen materiales con su cantidad calculada. */
export function PanelEspecificacion({ obra }: { obra: VistaObra }) {
  const leer = useCambiarObra(obra.id, () => api.leerDeNuevo(obra.id));
  const subir = useCambiarObra(obra.id, (archivo: File) => api.subirDocumento(obra.id, archivo));
  if (obra.estado === 'leyendo') {
    return (
      <div className="rounded-xl border border-borde bg-white">
        <Cargando texto={`Leyendo ${obra.paginas} páginas. Puede tardar unos minutos; puedes salir y volver.`} />
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {obra.estado === 'error' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm">
          <p className="text-red-700">
            <strong>No se pudo leer el documento.</strong> {obra.error} También puedes completar la ficha a mano.
          </p>
          <Boton estilo="borde" cargando={leer.isPending} onClick={() => leer.mutate(undefined)}>
            <RotateCw size={16} aria-hidden />
            Leer de nuevo
          </Boton>
          <Aviso error={leer.error} />
        </div>
      ) : null}
      {obra.paginas === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-borde bg-white p-4 text-sm">
          <p className="text-tenue">
            <strong className="text-texto">Sin especificación técnica.</strong> Es opcional. Si la subes, el agente la lee,
            completa la ficha y calcula los materiales.
          </p>
          <label
            className={`relative inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-borde px-4 font-semibold hover:bg-suave has-focus-visible:outline-3 has-focus-visible:outline-acento ${subir.isPending ? 'pointer-events-none opacity-60' : ''}`}
          >
            <FileUp size={16} aria-hidden />
            {subir.isPending ? 'Subiendo…' : 'Subir PDF'}
            <input
              type="file"
              accept="application/pdf"
              className="sr-only"
              disabled={subir.isPending}
              onChange={(e) => {
                const archivo = e.target.files?.[0];
                e.target.value = '';
                if (archivo) subir.mutate(archivo);
              }}
            />
          </label>
          <Aviso error={subir.error} />
        </div>
      ) : null}
      <Ficha obra={obra} />
    </div>
  );
}
