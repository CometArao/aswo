# ASWO

Repositorio del equipo **ASWO** en el Hack 2026 CChC (18 al 20 de diciembre de 2026).

**Track:** Agentes para la cadena de valor

## Qué es

Un agente de abastecimiento para contratistas. Lee la especificación técnica de una obra, detecta qué falta y ayuda a completarla hasta tener una compra lista para aprobar. **La IA propone, el código calcula y la persona aprueba.**

Una obra puede partir de dos formas, y se pueden combinar:

- **Eligiendo los materiales:** del catálogo, a mano o con recomendaciones del agente según lo que se quiere construir. No pide ficha ni partidas.
- **Con una especificación técnica:** el agente la lee, prepara la ficha y sigue hasta la cubicación.

## Cómo partir

Requiere Node 22.14 o superior y pnpm 11.

```
pnpm install
cp apps/api/.env.example apps/api/.env    # y completar OPENCODE_API_KEY
pnpm test                                 # compila y prueba todo
pnpm start                                # http://localhost:3001
```

No hace falta instalar una base de datos: sin `DATABASE_URL` se usa un Postgres local en `apps/api/.datos`. Sin la clave de IA también funciona, completando la ficha a mano.

Para cambiar la web y verla al instante, deja `pnpm start` corriendo y ejecuta `pnpm dev` en otra terminal (http://localhost:5180).

Para leer un PDF con la IA real, sin levantar la aplicación:

```
pnpm --filter @aswo/api probar:ia ruta/al/archivo.pdf
```

## Estructura

Monolito modular con arquitectura hexagonal. Cada módulo de la API separa `domain` (reglas), `application` (acciones), `infrastructure` (conexiones) y `presentation` (rutas).

| Carpeta | Contenido |
|---|---|
| `apps/web` | PWA: ingreso, equipo, obras, ficha, conversación, cotizaciones y orden de compra |
| `apps/api/src/modules/cuentas` | Empresas, usuarios, sesiones e invitaciones |
| `apps/api/src/modules/especificacion` | Obras, ficha técnica, niveles de avance y decisiones |
| `apps/api/src/modules/catalogo` | Precios públicos de referencia y buscador |
| `apps/api/src/modules/cotizacion` | Envío a proveedores por ASWO, ferreterías nuevas, comparación, recomendación y compra |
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

Se puede cotizar una obra o una lista suelta de materiales. En los dos casos el agente arma el envío con reglas fijas, sin gastar IA:

- **Registrados en ASWO:** los que despachan a la comuna o no informan su zona.
- **Nuevos:** ferreterías a menos de 50 km, tomadas de OpenStreetMap y del correo que publican en su sitio. Al aprobar el envío se registran en ASWO y reciben la solicitud por correo. La clave necesita los permisos `suppliers:write` y `requests:send_real`.

Con las respuestas recomienda una oferta: primero que no falte nada, después que llegue a tiempo y después el precio.

De la especificación solo se envían cantidades aprobadas; de la lista, las que eligió la persona. Nada sale sin que una persona lo apruebe, y un reintento no manda la solicitud dos veces. La compra también la aprueba una persona y guarda una copia de la oferta. ASWO le envía la orden de compra en PDF al proveedor, que la acepta o rechaza en su enlace; mientras no suba la factura se puede anular. La clave necesita el permiso `orders:write`.

Todas las empresas registradas aquí cotizan con la misma cuenta de ASWO.

## Cuentas

Cada empresa ve solo sus obras. Quien la registra es el dueño e invita al resto con un enlace que sirve una vez. Las contraseñas y las sesiones se guardan cifradas con hash, y la sesión viaja en una cookie que los scripts no pueden leer.

## Cómo se controla a la IA

Las reglas están escritas en `agente/domain/reglas.ts`, y además el código revisa cada respuesta antes de mostrarla:

- Cada cita debe existir en la página indicada del PDF.
- Los números deben venir del documento, de la ficha, de la lista de materiales o de la persona.
- Cuando recomienda materiales solo dice qué buscar. Los productos y precios salen del catálogo, y la persona elige cuáles agregar.
- No puede afirmar que aprobó, compró, pagó o envió algo.
- No puede cambiar un material especificado: eso corresponde a arquitectura o ingeniería.
- Si una respuesta falla, se le pide corregir una vez. Si insiste, se avisa y no se muestra.

## Estado

Funciona desde la cuenta hasta la orden de compra aprobada. La cotización se probó contra un ASWO simulado; falta probarla con la API real. Faltan recuperar la contraseña y la lectura de imágenes dentro del PDF.

## Servicios y librerías externas

OpenCode Go (modelos de IA), datos © colaboradores de OpenStreetMap (ODbL), NestJS, React, Vite, Tailwind, Postgres (PGlite en local), Zod y unpdf. El logo y los colores son de la marca ASWO. El código se desarrolla con asistencia de IA.
