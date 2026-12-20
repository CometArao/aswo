# ASWO

Repositorio del equipo **ASWO** en el Hack 2026 CChC (18 al 20 de diciembre de 2026).

**Track:** Agentes para la cadena de valor

## Qué es

Un agente de abastecimiento para contratistas. Lee la especificación técnica de una obra, detecta qué falta y ayuda a completarla hasta tener una compra lista para aprobar. **La IA propone, el código calcula y la persona aprueba.**

**Para quién:** contratistas y constructoras chicas que hoy cotizan por teléfono, WhatsApp y planillas, y que comparan las respuestas a mano.

**Demo:** https://obras.aswo.cl. En `ejemplos/` hay una lista inventada y un recorrido de 5 minutos.

Una obra puede partir de tres formas, y se pueden combinar:

- **Eligiendo los materiales:** del catálogo, a mano o con recomendaciones del agente según lo que se quiere construir. No pide ficha ni partidas.
- **Con una especificación técnica:** es opcional. El agente la lee, prepara la ficha y sigue hasta la cubicación.
- **Con una licitación de Mercado Público:** se pega el enlace del portal y se lee su ficha.

La pantalla principal es una conversación, escrita o por voz, con los resultados al lado. El flujo completo:

1. La persona pide materiales por chat, pega una lista, sube un Excel o CSV, los elige del catálogo o adjunta la especificación.
2. Se completan los datos de la empresa (RUT, giro y dirección), el despacho opcional y la forma de pago. El agente anota lo que la persona diga.
3. El agente recomienda un **pedido rápido** y una **compra calzada** a la vez, y reparte a los proveedores con reglas fijas, sin repetir a nadie.
4. Con la aprobación de la persona, ASWO les envía la cotización por correo o WhatsApp.
5. Compara las respuestas y recomienda una. La persona aprueba o no.
6. Se crea la orden de compra y se envía al proveedor.
7. Llega la factura. La persona paga desde su banco y registra el comprobante: la aplicación no mueve dinero.
8. Se sigue la entrega hasta confirmar que llegó.

## Cómo partir

Requiere Node 22.14 o superior y pnpm 11.

```
pnpm install
cp apps/api/.env.example apps/api/.env    # y completar las claves; un .env en la raíz no se lee
pnpm test                                 # compila y prueba todo
pnpm start                                # http://localhost:3001
```

No hace falta instalar una base de datos: sin `DATABASE_URL` se usa un Postgres local en `apps/api/.datos`. Sin la clave de IA también funciona, completando la ficha a mano.

La base local parte vacía. Con los archivos del equipo en `apps/api/datos-locales` (no están en el repositorio) se cargan el catálogo y las ferreterías, con el servidor detenido:

```
pnpm --filter @aswo/api catalogo:cargar datos-locales/catalogo.json
pnpm --filter @aswo/api ferreterias:cargar datos-locales/ferreterias.json
```

Para trabajar en tu equipo deja `DATABASE_URL` vacía: con la dirección de Supabase, el servidor local usa los mismos datos que obras.aswo.cl y, al partir, da por cortadas las lecturas y los envíos que estén en curso allá.

Para cambiar la web y verla al instante, deja `pnpm start` corriendo y ejecuta `pnpm dev` en otra terminal (http://localhost:5180).

Para leer un PDF con la IA real, sin levantar la aplicación:

```
pnpm --filter @aswo/api probar:ia ruta/al/archivo.pdf
```

## Estructura

Monolito modular con arquitectura hexagonal. Cada módulo de la API separa `domain` (reglas), `application` (acciones), `infrastructure` (conexiones) y `presentation` (rutas).

| Carpeta | Contenido |
|---|---|
| `apps/web` | PWA: conversación, materiales, especificación, pedido, ofertas, compra y empresa |
| `apps/api/src/modules/cuentas` | Empresas, usuarios, sesiones e invitaciones |
| `apps/api/src/modules/especificacion` | Obras, ficha técnica, niveles de avance y decisiones |
| `apps/api/src/modules/catalogo` | Precios públicos de referencia y buscador |
| `apps/api/src/modules/cotizacion` | Envío a proveedores por ASWO, ferreterías nuevas, comparación, recomendación, compra, pago y entrega |
| `apps/api/src/modules/cubicacion` | Materiales por partida, cálculo y aprobación |
| `apps/api/src/modules/agente` | Reglas de la IA, revisión de sus respuestas y conexión con OpenCode |
| `apps/api/src/modules/documentos` | Lectura del PDF por página |
| `apps/api/migraciones` | Tablas de la base de datos |
| `packages/contracts` | Formatos compartidos entre la web y la API |
| `packages/core` | Cubicación, riesgos y optimización, sin IA |

## Supabase

Se usa la base de desarrollo de ASWO, con todo lo de la hackatón aparte, en el esquema `hackaton`. Las tablas de ASWO no se modifican. Los productos de ese esquema solo sirven de referencia para especificaciones técnicas y cotizaciones complejas.

1. En el **SQL Editor** de Supabase, ejecuta una vez `apps/api/supabase/hackaton.sql` con una clave propia.
2. En **Connect > Session pooler**, copia la dirección. Cambia el usuario `postgres.` por `hackaton_app.` y pon esa clave.
3. Guárdala en `apps/api/.env` como `DATABASE_URL`.
4. `pnpm --filter @aswo/api catalogo:cargar datos-locales/catalogo.json`
5. `pnpm --filter @aswo/api ferreterias:buscar datos-locales/ferreterias.json` y luego `ferreterias:cargar` con el mismo archivo

Las tablas se crean al conectarse. La aplicación no parte si su usuario alcanza tablas de ASWO. La clave pública de Supabase no llega a este esquema: todo pasa por la API. El archivo del catálogo no está en el repositorio y sus precios son referencias con fecha, no cotizaciones.

## Desplegar

El `Dockerfile` arma un solo servicio con la web y la API en el puerto **3001**. Necesita las variables `DATABASE_URL`, `ASWO_API_KEY` y `OPENCODE_API_KEY`; sin la primera no parte. La revisión de estado es `GET /api/salud`.

El catálogo y las ferreterías se cargan una vez, desde un computador con el mismo `DATABASE_URL`.

## Cotizar por ASWO

Pon la clave de la API de integraciones en `apps/api/.env` como `ASWO_API_KEY`. La usa solo el servidor. Con una clave de prueba, las solicitudes llegan únicamente a ferreterías de práctica.

El agente arma el envío con reglas fijas, sin gastar IA:

- **Registrados en ASWO:** los que llegan a la comuna.
- **De otras zonas:** solo si nadie llega. Son los de ASWO más cercanos y ferreterías tomadas de OpenStreetMap, con el correo que publican en su sitio. Las que no usan ASWO son empresas reales y no vienen marcadas: la persona elige a cuáles escribirles. Al enviar se registran en ASWO y reciben la solicitud por correo. La clave necesita los permisos `suppliers:write` y `requests:send_real`.

Con las respuestas recomienda una oferta: primero que el precio sea creíble, después que no falte nada, que llegue a tiempo y el precio.

De la especificación solo se envían cantidades aprobadas; de la lista, las que eligió la persona. Nada sale sin que una persona lo apruebe, y un reintento no manda la solicitud dos veces. La compra también la aprueba una persona y guarda una copia de la oferta. ASWO le envía la orden de compra en PDF al proveedor, que la acepta o rechaza en su enlace; mientras no suba la factura se puede anular. La clave necesita el permiso `orders:write`.

El comprobante de pago, la recepción y los avances de la entrega usan `payment`, `receipt` y `fulfillment` de la API de ASWO. Si esa versión no está disponible, el pago y la recepción quedan registrados aquí y la pantalla pide mandarle el comprobante al proveedor.

Todas las empresas registradas aquí cotizan con la misma cuenta de ASWO.

## Cuentas

Cada empresa ve solo sus obras. Quien la registra es el dueño e invita al resto con un enlace que sirve una vez. Las contraseñas y las sesiones se guardan cifradas con hash, y la sesión viaja en una cookie que los scripts no pueden leer.

## Cómo se controla a la IA

Las reglas están escritas en `agente/domain/reglas.ts`, y además el código revisa cada respuesta antes de mostrarla:

- Cada cita debe existir en la página indicada del PDF.
- Los números deben venir del documento, de la ficha, de la lista de materiales, de la compra o de la persona.
- La comuna que anota debe existir y haberla dicho la persona o el documento. La fecha no puede haber pasado.
- Cuando recomienda materiales solo dice qué buscar. Los productos y precios salen del catálogo, y la persona elige cuáles agregar.
- No puede afirmar que aprobó, compró, pagó o envió algo.
- No puede cambiar un material especificado: eso corresponde a arquitectura o ingeniería.
- Si una respuesta falla, se le pide corregir una vez. Si insiste, se avisa y no se muestra.

## Qué pasa si algo sale mal

Son reglas de código, no de la IA. Avisan y piden confirmar: ninguna decide por la persona.

| Caso | Qué hace |
|---|---|
| Un precio parece un error | Lo compara con las otras ofertas o, si es la única, con el precio de tienda. No la recomienda si hay otra y exige confirmar que se llamó al proveedor |
| La cuenta no es del proveedor, o cambió | Lo avisa con la factura y pide confirmarla por teléfono antes de registrar el pago |
| Sobra un cero en una cantidad | Lo marca en la lista y otra vez antes de enviar |
| El proveedor no acepta o no informa la entrega | Avisa tras un día sin aceptar, el día antes de la fecha y al pasarse. Deja anotada la segunda mejor oferta |
| Nadie llega a la comuna, o nadie responde | Busca en otras zonas, o avisa al vencer el plazo |
| Se corta un envío | No se repite solo: avisa que no se sabe si llegó. Reenviar la orden no la duplica |
| Se cae ASWO | Reintenta la consulta y muestra lo último que supo, con su hora. Aprobar espera a que vuelva, porque el precio se confirma de nuevo |
| Se cae la IA o internet | Se sigue a mano. Sin señal se puede ver lo guardado y anotar cambios, que se envían al volver |
| Un PDF trae instrucciones escondidas | La IA no puede enviar, aprobar ni pagar, y cada cita se busca en el documento |

Las reglas están en `cotizacion/domain` (`sospecha.ts`, `cuenta.ts`, `novedades.ts`) y `packages/contracts/src/cantidades.ts`, con sus pruebas en `apps/api/test/resguardos.test.ts`. Los límites son criterios nuestros, todavía sin ajustar con compras reales.

## Estado

Funciona desde la cuenta hasta la recepción del pedido, por chat o por voz. El pago y la entrega se probaron contra un ASWO simulado; falta probarlos con la API real. El pago en línea con Fintoc funciona solo en modo de prueba. Falta recuperar la contraseña.

## Servicios y librerías externas

OpenCode Go (modelos de IA), ElevenLabs (voz), Fintoc (pago de prueba), ASWO (proveedores y cotizaciones), Mercado Público, datos © colaboradores de OpenStreetMap (ODbL), NestJS, React, Vite, Tailwind, Postgres (PGlite en local), Zod y unpdf. El logo y los colores son de la marca ASWO. El código se desarrolla con asistencia de IA.
