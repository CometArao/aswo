# ASWO

Repositorio del equipo **ASWO** en el Hack 2026 CChC (18 al 20 de diciembre de 2026).

**Track:** Agentes para la cadena de valor

## Qué es

Un agente de abastecimiento para contratistas. Lee la especificación técnica de una obra, detecta qué falta y ayuda a completarla hasta tener una compra lista para aprobar. **La IA propone, el código calcula y la persona aprueba.**

## Cómo partir

Requiere Node 22.14 o superior y pnpm 11.

```
pnpm install
cp apps/api/.env.example apps/api/.env    # y completar OPENCODE_API_KEY
pnpm test
pnpm start                                # http://127.0.0.1:3001
```

Para leer un PDF con la IA real, sin levantar la API:

```
pnpm --filter @aswo/api probar:ia ruta/al/archivo.pdf
```

## Estructura

Monolito modular con arquitectura hexagonal. Cada módulo de la API separa `domain` (reglas), `application` (acciones), `infrastructure` (conexiones) y `presentation` (rutas).

| Carpeta | Contenido |
|---|---|
| `apps/api/src/modules/agente` | Reglas de la IA, revisión de sus respuestas y conexión con OpenCode |
| `apps/api/src/modules/especificacion` | Ficha técnica, niveles de avance, propuestas y decisiones |
| `apps/api/src/modules/documentos` | Lectura del PDF por página |
| `packages/contracts` | Formatos compartidos: ficha, propuestas y respuestas de la IA |
| `packages/core` | Cubicación, riesgos y optimización, sin IA |

## Rutas

| Ruta | Qué hace |
|---|---|
| `POST /obras` | Sube un PDF (campo `archivo`) y devuelve la ficha |
| `GET /obras/:id` | Ficha, avance y propuestas |
| `POST /obras/:id/mensajes` | Conversa con el agente: `{"mensaje": "..."}` |
| `POST /obras/:id/propuestas/:propuesta/respuesta` | `{"decision": "aceptar"}`, `rechazar`, o `pedir_cambios` con `comentario` |

## Cómo se controla a la IA

Las reglas están escritas en `agente/domain/reglas.ts`, y además el código revisa cada respuesta antes de mostrarla:

- Cada cita debe existir en la página indicada del PDF.
- Los números deben venir del documento, de la ficha o de la persona.
- No puede afirmar que aprobó, compró, pagó o envió algo.
- No puede cambiar un material especificado: eso corresponde a arquitectura o ingeniería.
- Si una respuesta falla, se le pide corregir una vez. Si insiste, se avisa y no se muestra.

## Estado

Las obras se guardan en memoria y se pierden al reiniciar. Todavía no hay inicio de sesión, por lo que la API solo atiende al mismo computador. Faltan la web, Postgres, la cotización y las fuentes de internet.

## Servicios y librerías externas

OpenCode Go (modelos de IA), NestJS, Zod y unpdf. El código se desarrolla con asistencia de IA.
