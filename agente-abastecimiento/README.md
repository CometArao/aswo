# Agente de abastecimiento: núcleo de cálculo

Convierte el texto de una especificación en una compra lista para aprobar: cubica con margen, revisa cotizaciones y reparte el pedido al menor costo total. El cálculo no tiene dependencias; solo la lectura del PDF usa `unpdf` (licencia MIT).

```
npm install
npm test        # pruebas
npm run demo    # caso completo por consola, con datos simulados
```

| Archivo | Qué resuelve |
|---|---|
| `src/pdf.ts` | Texto del PDF separado por página |
| `src/lectura.ts` | Lectura con IA y comprobación de cada cita contra el PDF |
| `src/cubicacion.ts` | Capas del sistema, cantidades, margen, envases y fuentes |
| `src/riesgos.ts` | Letra chica: validez, anticipo, flete, plazo y sustitutos |
| `src/optimizador.ts` | Reparto exacto entre proveedores y ahorro |
| `src/permisos.ts` | Tipos de contratista, aprobaciones y qué ve cada parte |

## Decisiones

- La IA solo lee y clasifica. Los números los calcula este código y cada uno cita su fuente.
- Si falta un dato se pregunta; no se inventa.
- El ahorro se compara con el mejor proveedor único que tenga todo. Si no existe, no se informa ahorro.
- Las vistas por rol se arman en el servidor, para que nadie reciba datos que no le corresponden.

## Origen

Este módulo se escribió el 18 de diciembre de 2026, durante el evento, con asistencia de IA. No incluye código de ASWO.

Los datos de `demo/` son simulados.
