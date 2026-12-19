import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { FORMAS_PAGO, numeroOrden } from '@aswo/contracts';
import { api } from '../../lib/api';
import { dia, numero, pesos } from '../../ui/formato';
import { Aviso, Boton, Cargando } from '../../ui/piezas';
import { useUsuario } from '../cuentas/sesion';

function Dato({ nombre, children }: { nombre: string; children: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-tenue">{nombre}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

export function PaginaOrden() {
  const { id, cotizacion = '' } = useParams();
  const usuario = useUsuario();
  const { data, error } = useQuery({
    queryKey: ['orden', cotizacion],
    queryFn: () => (id ? api.cotizaciones(id).then((v) => v.cotizaciones) : api.directas()),
  });
  const c = data?.find((x) => x.id === cotizacion);
  const compra = c?.compra;

  return (
    <main className="seguro-abajo mx-auto w-full max-w-4xl space-y-4 p-4 sm:p-6 print:p-0">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link
          to={id ? `/obras/${id}?ver=compra` : '/cotizaciones'}
          aria-label="Volver a la compra"
          className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-white"
        >
          <ArrowLeft size={20} />
        </Link>
        <p className="min-w-0 flex-1 font-semibold">Orden de compra</p>
        {compra ? (
          <Boton estilo="borde" onClick={() => window.print()}>
            <Printer size={16} aria-hidden />
            <span className="sm:hidden">PDF</span>
            <span className="hidden sm:inline">Imprimir o guardar PDF</span>
          </Boton>
        ) : null}
      </div>

      <Aviso error={error ?? (data && !compra ? 'Esta cotización no tiene una compra aprobada.' : null)} />
      {!data && !error ? <Cargando /> : null}

      {c && compra ? (
        <article className="space-y-5 rounded-xl border border-borde bg-white p-4 text-sm sm:p-6 print:border-0 print:p-0">
          <header>
            <h1 className="text-xl font-bold">Orden de compra</h1>
            <p className="text-tenue">N.º {numeroOrden(compra.id)}</p>
          </header>
          <dl className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
            <Dato nombre="Compra">
              {[usuario.empresa.nombre, usuario.empresa.rut, usuario.empresa.giro, usuario.empresa.direccion]
                .filter(Boolean)
                .join(', ')}
            </Dato>
            <Dato nombre="Proveedor">
              {compra.oferta.practica ? `${compra.oferta.proveedor} (de práctica)` : compra.oferta.proveedor}
            </Dato>
            <Dato nombre={id ? 'Obra' : 'Cotización'}>{c.nombre}</Dato>
            <Dato nombre="Entrega">{c.direccion ?? 'Retiro en tienda'}</Dato>
            <Dato nombre="Fecha requerida">{c.fecha ? dia(c.fecha) : 'Sin fecha'}</Dato>
            {c.pago ? <Dato nombre="Forma de pago">{FORMAS_PAGO[c.pago]}</Dato> : null}
            <Dato nombre="Aprobada">{`${compra.aprobadaPor}, ${new Date(compra.fecha).toLocaleDateString('es-CL')}`}</Dato>
            {compra.oferta.condiciones ? <Dato nombre="Condiciones">{compra.oferta.condiciones}</Dato> : null}
            {compra.oferta.anticipo ? <Dato nombre="Anticipo">{`${numero(compra.oferta.anticipo)} %`}</Dato> : null}
          </dl>
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[26rem] text-left">
              <thead className="border-b border-borde text-xs text-tenue">
                <tr>
                  <th className="py-2 pr-3">Material</th>
                  <th className="py-2 pr-3 text-right whitespace-nowrap">Cantidad</th>
                  <th className="py-2 pr-3 text-right whitespace-nowrap">Neto c/u</th>
                  <th className="py-2 text-right whitespace-nowrap">Neto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borde">
                {compra.items.map((i, n) => (
                  <tr key={n} className="align-top">
                    <td className="py-2 pr-3 break-words">
                      {i.nombre}
                      {i.alternativa ? <span className="block text-tenue">Alternativa: {i.alternativa}</span> : null}
                    </td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">
                      {numero(i.cantidad)} {i.unidad}
                    </td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">{pesos(i.precio)}</td>
                    <td className="py-2 text-right whitespace-nowrap">{pesos(i.precio * i.cantidad)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* El neto de la oferta puede traer el despacho, además de los materiales. */}
          <dl className="ml-auto w-full max-w-64 space-y-1">
            {[
              ['Neto de la oferta', compra.oferta.neto] as const,
              ['IVA', compra.oferta.iva] as const,
              ['Total', compra.oferta.total] as const,
            ].map(([nombre, valor]) => (
              <div key={nombre} className={`flex justify-between gap-3 ${nombre === 'Total' ? 'text-base font-bold' : ''}`}>
                <dt>{nombre}</dt>
                <dd>{pesos(valor)}</dd>
              </div>
            ))}
          </dl>
          {compra.oferta.faltan.length ? (
            <p className="text-acento-texto">No incluye: {compra.oferta.faltan.join(', ')}</p>
          ) : null}
        </article>
      ) : null}
    </main>
  );
}
