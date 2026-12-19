import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Aviso, Cargando } from '../../ui/piezas';
import { claveCotizaciones } from '../obras/flujo';
import { Solicitud } from './solicitud';

export const useDirectas = () => useQuery({ queryKey: claveCotizaciones(null), queryFn: api.directas });

/** Las que se pidieron antes de que cada lista tuviera su propia conversación. */
export function PaginaCotizaciones() {
  const { data, error, isPending } = useDirectas();
  return (
    <main className="@container mx-auto w-full max-w-4xl space-y-4 p-4 sm:p-6">
      <h1 className="text-xl font-bold sm:text-2xl">Cotizaciones anteriores</h1>
      <Aviso error={error} />
      {isPending ? <Cargando /> : null}
      {data?.map((c, i) => (
        <Solicitud key={c.id} obra={null} c={c} abierta={i === 0} />
      ))}
    </main>
  );
}
