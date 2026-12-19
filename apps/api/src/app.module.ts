import { Controller, Get, Module } from '@nestjs/common';
import { Agente } from './modules/agente/application/agente.ts';
import type { ModeloIA } from './modules/agente/application/modelo-ia.ts';
import { OpenCode } from './modules/agente/infrastructure/opencode.ts';
import { textoDePdf } from './modules/documentos/infrastructure/pdf.ts';
import { Obras } from './modules/especificacion/application/obras.ts';
import { ObrasEnMemoria } from './modules/especificacion/infrastructure/obras-en-memoria.ts';
import { ObrasController } from './modules/especificacion/presentation/obras.controller.ts';

const MODELO_IA = Symbol('MODELO_IA');

@Controller('salud')
export class SaludController {
  @Get()
  ver() {
    return { ok: true };
  }
}

/** Único lugar donde se elige qué adaptador usa cada puerto. */
@Module({
  controllers: [SaludController, ObrasController],
  providers: [
    {
      provide: MODELO_IA,
      useFactory: () =>
        new OpenCode({
          clave: process.env.OPENCODE_API_KEY,
          url: process.env.OPENCODE_BASE_URL,
          modelo: process.env.OPENCODE_MODEL,
        }),
    },
    {
      provide: Obras,
      inject: [MODELO_IA],
      useFactory: (ia: ModeloIA) => new Obras(new ObrasEnMemoria(), new Agente(ia), textoDePdf),
    },
  ],
})
export class AppModule {}
