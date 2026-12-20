# Handoff

Estado al 19 de diciembre de 2026. Rama de trabajo `feat/agente-abastecimiento`; `main` (uso local) y `fork/dokploy` (despliegue de obras.aswo.cl) quedan en el mismo commit.

## Lo hecho

**Obra sin partidas.** Una obra parte eligiendo materiales (catálogo, a mano o recomendados por el agente) y no pide ficha ni partidas. La especificación técnica es opcional y se puede subir después.

**Punto de partida.** En `/obras` la persona elige desde dónde parte (`?desde=`): especificación técnica, o lista de materiales o proyecto. La licitación se muestra deshabilitada. Cada camino pide y recomienda datos distintos (`modules/obras/caminos.tsx`). Si hay documento, la especificación pasa a ser la primera etapa.

**Interfaz agéntica.** Dentro de una compra, la pantalla es una conversación a la izquierda y los resultados a la derecha, con etapas: Materiales · Pedido · Ofertas · Compra, y Especificación como opcional (`?ver=`). En el celular se alterna entre Chat y Resultados. El agente puede cambiar el panel de la derecha con su respuesta. Al pie del chat hay una tarjeta con el siguiente paso, calculada por código (`apps/web/src/modules/obras/flujo.ts`), sin IA. La entrada del chat es una sola función `enviar(texto)`, lista para conectar voz.

**Inicio (`/obras`).** Mismo esquema: se escribe o adjunta a la izquierda y se crea un "Pedido del dd-mm-aaaa"; a la derecha, la lista de pedidos con su etapa.

**Flujo completo del diagrama:**

1. Pedir materiales por chat, pegando una lista, con Excel o CSV (lector propio, sin dependencias, en `apps/web/src/lib/planilla.ts`) o con la especificación.
2. Datos de la empresa (RUT con dígito verificador, giro y dirección), despacho opcional y forma de pago. El agente anota lo que dice la persona y el código lo revisa.
3. Confirmados los materiales, la etapa Pedido pregunta solo ubicación (actual o una dirección), fecha requerida y forma de pago (`modules/obras/pedido.tsx`).
4. El agente recomienda **un pedido rápido (4 h) y una compra calzada (24 h)** y reparte a los proveedores con reglas fijas, sin repetir a nadie (`repartirEnvio` en `cotizacion/domain/armar-envio.ts`, `GET /envio`). La persona toca Empezar (esa es la aprobación) y salen las dos, por correo o WhatsApp. Al aprobar una oferta con todos los materiales, la otra se cancela sola; si le falta algo, sigue abierta para completarlo.
5. Comparación, recomendación y aprobación.
6. Orden de compra (PDF con RUT, giro, dirección y forma de pago) enviada al proveedor.
7. Factura, datos bancarios y pago con comprobante. La aplicación no mueve dinero: la persona paga desde su banco y lo registra.
8. Seguimiento de la entrega y confirmación de la recepción.

**API nueva:** `PUT /empresa`, `PUT /obras/:id/pedido`, `POST /cotizaciones/:id/pago` (monto + comprobante; sin comprobante solo si es a crédito), `POST /cotizaciones/:id/recepcion`. Se quitó la cotización directa suelta (`pedirDirecta`); ahora todo pasa por una obra con lista.

**Migración `014_pago_en_linea.sql`** (también se aplica sola): `compras.cobro`, el pago de Fintoc sin confirmar.

**Migración `009_flujo.sql`** (se aplica sola al partir, solo agrega columnas): datos de la empresa, `obras.pedido`, `cotizaciones.pago/tipo`, `compras.pagos/recibida`.

**Después de esa base:**

- Diseño adaptable para celular, tablet y PC, e instalación como app (`apps/web/src/lib/pwa.tsx`).
- Cotización manual en `/catalogo`, con el diseño de la PWA de ASWO: buscador, familias, más usados (según las listas reales), listado y Tu lista, que crea la compra (`modules/catalogo/pagina.tsx` y `explorador.tsx`). El mismo explorador se usa dentro de cada compra. Lo que sugiere el agente se ve también a la derecha, en Materiales > Sugeridos (`modules/obras/sugeridos.tsx`).
- **La conversación guarda el avance** (`Mensaje.hito`, `conHito` en `especificacion/application/obras.ts`): lista, pedido, documento, envío, aprobación, pago y recepción. No se le manda a la IA. «Lo que sigue» cambia según la pantalla (`LoQueSigue` en `obras/chat.tsx`), y la recomendación tiene su dirección (`?ver=pedido&paso=recomendacion`).
- **El agente cambia la lista** (`RespuestaIA.cambios`): la IA dice qué línea y qué acción, `revisar-respuesta.ts` comprueba que la persona lo pidió y `especificacion/domain/cambios-lista.ts` lo aplica. El chat muestra el antes y después, con Deshacer.
- **Recomendaciones**: `Catalogo.recomendar` deja solo productos que son el material (`catalogo/domain/material.ts`), no accesorios. Lo que la persona descarta (botón o conversación) sale de los turnos (`descartadosDe`) y no se vuelve a recomendar.
- **«Empieza» en el chat** (`especificacion/domain/empezar.ts`): lo reconoce el código, no la IA. Con la recomendación a la vista envía igual que el botón; si no, la muestra primero y pregunta.
- **«Cancela el pedido» en el chat** (`especificacion/domain/cancelar.ts`, `Cotizaciones.cancelarConversando`): también lo reconoce el código. Pregunta qué se cancela y lo hace recién con el «sí».
- **Sin proveedores en la comuna** (`cotizacion/domain/afuera.ts`, `obras/afuera.tsx`): si nadie de los nuestros llega, `GET /envio` trae `afuera` con los de ASWO más cercanos, las ferreterías del directorio con correo y las de la zona sin correo. La persona marca, completa correos o suma la suya, y sale una sola solicitud a 48 h por ASWO. El agente lo sabe por `<cobertura>`. A empresas reales solo se les escribe si la clave de ASWO tiene `requests:send_real`.
- **Sin internet**: `lib/red.ts` decide si hay conexión (le pregunta a `/api/salud`, no solo al navegador); `lib/copia.ts` guarda en el equipo las compras vistas; `lib/cola.ts` y `lib/pendientes.ts` guardan cambios a la lista, datos del pedido, mensajes, PDF y compras nuevas, y los envían en orden al volver. Pedir a proveedores, aprobar, pagar y cancelar **nunca** quedan en espera. El PDF se separa en partidas en el equipo (`obras/lectura-local.tsx`) con el mismo código del servidor (`packages/core/src/segmentar.ts`); materiales, cantidades y escaneos necesitan internet.
- **La mascota** (`apps/web/src/ui/mascota.tsx`) es el logo ASWO 2027 en cuatro partes; sus ánimos (`quieta`, `saluda`, `piensa`, `habla`) se animan en `estilos.css`.
- **La carga masiva se cruza con el catálogo** (`POST /catalogo/cruce`, `catalogo/domain/cruce.ts`): mismo nombre calza solo, aunque el producto no tenga foto; un parecido exige las mismas medidas y lo confirma la persona; el resto se cotiza igual. También repara los tildes rotos de Excel (`contracts/carga.ts`).
- Catálogo con imágenes y detalle de cada producto; recomendaciones compactas en el chat.
- **El agente avisa solo** (`cotizacion/application/vigia.ts`, reglas en `domain/novedades.ts`): cada 30 s el servidor revisa los pedidos en curso y escribe en la conversación cuando llega o cambia una oferta, vence, nadie cotiza, o avanza la orden, la factura, el pago o la entrega. Sin IA. Se ve también en Tus compras. `cotizaciones.avisos` evita repetirlos.
- **El agente elige qué consultar** (`agente/domain/herramientas.ts`, ciclo en `Agente.conversar`): catálogo, presupuesto, proveedores, ofertas y especificación, hasta 5 por respuesta. Solo miran. Si falla, responde sin ellas. La pantalla muestra los pasos reales (`GET /obras/:id/pasos`).
- **Solo los trabajos son partidas** (`packages/core/src/segmentar.ts`): capítulos, subtítulos y secciones administrativas quedan en `analisis.secciones`. En documentos cortos también manda la numeración que reconoce el código, no la lista de la IA.
- **Plano y especificación se cruzan** (`especificacion/domain/cruce.ts`), en cualquier orden de subida: por nombre, y solo si hay una única partida candidata. La persona decide si usa la cantidad del plano.
- **Pago con Fintoc, solo en modo de prueba** (`cotizacion/infrastructure/fintoc.ts`): se activa con `FINTOC_SECRET_KEY` que parta con `sk_test_`; con otra clave queda apagado. Se confirma al volver o desde el vigía, y el proveedor recibe un comprobante que dice que es de prueba. La transferencia con comprobante sigue igual.
- **Pruebas de principio a fin** (`apps/api/test/flujos.test.ts`): lista, especificación y especificación con plano, por HTTP, hasta recibir el pedido. Cubren pago total, anticipo con saldo, crédito y Fintoc. ASWO, Fintoc y la IA son simulados.
- Distancias y modalidad de cada ferretería en `cotizacion/domain/ubicaciones-santiago.ts`. El mapa y la elección manual de proveedores se quitaron: ahora elige el agente.
- Guardia de permisos del agente: lista cerrada de acciones, los pedidos peligrosos se rechazan sin llamar a la IA (`agente/domain/guardia.ts`).
- Si la persona pide agregar materiales, quedan en su lista sin elegirlos uno por uno.
- Backend de ASWO: avance de la entrega, aviso de pago y recepción en `partner/v1`, ya en `develop` (`c697f71`).

- **Resguardos** (tabla en el README): precio dudoso (`cotizacion/domain/sospecha.ts`, se marca en `Oferta.sospecha` y `comprar` exige `revisada`), cuenta que no calza o cambió (`domain/cuenta.ts`), segunda mejor oferta (`Compra.respaldo`), cantidades raras (`contracts/cantidades.ts`) y reintento de las consultas a ASWO. Migración `016_respaldos.sql`, se aplica sola.

**Pruebas:** `pnpm test` en verde.

## Lo pendiente

- **Lectura de especificaciones:** grupos chicos de partidas, 8 a la vez, sin razonamiento del modelo. La IA indica la línea y el código copia la cita. Lo que falla se repite una vez y, si no, la partida queda con su título y una alerta. Falta medirla con la IA real en documentos largos (`probar:ia` muestra los tiempos).
- **Pago y entrega con ASWO real:** solo se probaron contra un ASWO simulado.
- **Fintoc real:** falta un pago con la clave de prueba, desde obras.aswo.cl.
- **Herramientas con la IA real:** el ciclo se probó con una IA simulada, no con OpenCode. Probarlo en obras.aswo.cl.
- **IA real:** las respuestas nuevas del agente (`panel`, `pedido`, `nombre`) no se probaron con OpenCode, porque el `.env` local no tiene clave. Probarlo en obras.aswo.cl.
- **Revisión visual:** la interfaz nueva no se revisó en un navegador. Hacer un recorrido en obras.aswo.cl después del despliegue.
- Recuperar la contraseña.
- Ajustar los límites de los resguardos con compras reales.
- `requests:send_real` está activo: los pedidos pueden llegar a empresas reales. Para ensayar, elegir solo ferreterías de práctica.
- Día de la demo: escribir "Hola" al número de prueba de Kapso desde cada celular de prueba. Después de la demo, devolver `phone = null` en las ferreterías "Demo" y rotar las claves que se compartieron.

## Decisiones

- La IA propone, el código calcula y la persona aprueba. Nada sale a un proveedor sin aprobación.
- Misma base Supabase que develop de ASWO; todo lo de la hackatón vive en el esquema `hackaton` y la app nunca toca las tablas de `public`.
- ASWO se usa solo desde el servidor, por `partner/v1`.
- WhatsApp sale por Kapso.
- OpenCode Go como proveedor de IA, con salida JSON estricta y revisión de cada respuesta (`agente/domain/revisar-respuesta.ts`).
- Si una función de ASWO todavía no existe (404), la app sigue funcionando y guarda el dato aquí.
- Commits pocos, simples y en español.

## Cómo correr

Requiere Node 22.14 o superior y pnpm 11.

```
pnpm install
cp apps/api/.env.example apps/api/.env    # completar las claves; nunca se suben
pnpm test                                 # compila y prueba todo
pnpm start                                # API y web en http://localhost:3001
pnpm dev                                  # en otra terminal, web con recarga en http://localhost:5180
```

Sin `DATABASE_URL` usa un Postgres local en `apps/api/.datos`. Sin clave de IA funciona igual, completando a mano.

Desplegar: avanzar `main` en `origin` y `fork`, y `dokploy` en `fork`. Dokploy vuelve a construir obras.aswo.cl y las migraciones corren solas.
