# Caso de ejemplo

Datos inventados, para recorrer la aplicación sin usar documentos de nadie.

**Ojo:** en obras.aswo.cl un pedido puede llegar a empresas reales. Antes de enviar, la pantalla dice cuántas son. Si hay alguna, recorre hasta ese paso y no envíes.

| Archivo | Para qué |
|---|---|
| `lista-bano.csv` | 12 materiales para un baño. Se sube con **Cargar lista** |

Para partir de una especificación con planos, los DXF de `packages/core/test/planos` también son inventados.

## Recorrido de 5 minutos

1. Crea una cuenta y parte una compra desde una lista de materiales.
2. Carga `lista-bano.csv`. Prueba a cambiar los 12 sacos de cemento por 1200: aparece el aviso de que puede sobrar un cero. Vuelve a 12.
3. Sigue con el pedido: ubicación en Santiago, fecha y pago al contado.
4. Revisa a quién se le va a pedir y toca **Sí, empezar**. Hasta ese momento no salió nada.
5. Cuando respondan, compara las ofertas. Si un precio queda muy lejos de los demás o del precio de tienda, no se recomienda y hay que confirmar que se llamó al proveedor.
6. Aprueba una. Sale la orden de compra, se cancelan los pedidos que ya no hacen falta y queda anotada la segunda mejor oferta, si la hubo.
7. Con la factura llega la cuenta del proveedor. Si está a otro nombre o cambió, se pide confirmarla por teléfono antes de registrar el pago.

Para ver el recorrido completo sin claves ni internet, incluidos la factura, el pago y la entrega, corre `pnpm test`: `apps/api/test/flujos.test.ts` lo hace contra un ASWO, una IA y un Fintoc simulados.
