import { join } from 'node:path';
import { Controller, Get, Inject, Module, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ErroresFilter } from './errores.filter.ts';
import { Agente } from './modules/agente/application/agente.ts';
import { OpenCode } from './modules/agente/infrastructure/opencode.ts';
import { Catalogo } from './modules/catalogo/application/catalogo.ts';
import { CatalogoSql } from './modules/catalogo/infrastructure/catalogo-sql.ts';
import { CatalogoController } from './modules/catalogo/presentation/catalogo.controller.ts';
import { Cotizaciones, INCIERTO } from './modules/cotizacion/application/cotizaciones.ts';
import { Vigia } from './modules/cotizacion/application/vigia.ts';
import { AswoPartner } from './modules/cotizacion/infrastructure/aswo-partner.ts';
import { comprobantePdf } from './modules/cotizacion/infrastructure/comprobante-pdf.ts';
import { CotizacionesSql } from './modules/cotizacion/infrastructure/cotizaciones-sql.ts';
import { FerreteriasSql } from './modules/cotizacion/infrastructure/ferreterias-sql.ts';
import { Fintoc } from './modules/cotizacion/infrastructure/fintoc.ts';
import { ordenPdf } from './modules/cotizacion/infrastructure/orden-pdf.ts';
import { CotizacionesController } from './modules/cotizacion/presentation/cotizaciones.controller.ts';
import { Cuentas } from './modules/cuentas/application/cuentas.ts';
import { CuentasSql } from './modules/cuentas/infrastructure/cuentas-sql.ts';
import { CuentasController } from './modules/cuentas/presentation/cuentas.controller.ts';
import { Publico, SesionGuard } from './modules/cuentas/presentation/sesion.guard.ts';
import { extraerDocumentoPdf, textoDePdf } from './modules/documentos/infrastructure/pdf.ts';
import { Obras } from './modules/especificacion/application/obras.ts';
import { ObrasSql } from './modules/especificacion/infrastructure/obras-sql.ts';
import { MercadoPublico } from './modules/licitaciones/infrastructure/mercado-publico.ts';
import { LicitacionesController } from './modules/licitaciones/presentation/licitaciones.controller.ts';
import { ElevenLabs } from './modules/voz/infrastructure/elevenlabs.ts';
import { VozController } from './modules/voz/presentation/voz.controller.ts';
import { ObrasController } from './modules/especificacion/presentation/obras.controller.ts';
import { abrirDb, type Db } from './shared/db.ts';

const DB = Symbol('DB');

/** En un servidor, la base local se borra en cada despliegue. */
function direccionDb(): string | undefined {
  const url = process.env.DATABASE_URL;
  if (!url && process.env.NODE_ENV === 'production') throw new Error('Falta DATABASE_URL.');
  return url;
}

@Publico()
@Controller('salud')
export class SaludController {
  @Get()
  ver() {
    return { ok: true };
  }
}

/** Único lugar donde se elige qué adaptador usa cada puerto. */
@Module({
  controllers: [SaludController, CuentasController, ObrasController, CatalogoController, CotizacionesController, VozController, LicitacionesController],
  providers: [
    {
      provide: DB,
      useFactory: () =>
        abrirDb({
          url: direccionDb(),
          carpeta: process.env.DATOS_DIR || join(import.meta.dirname, '../.datos'),
        }),
    },
    { provide: MercadoPublico, useFactory: () => new MercadoPublico(fetch, process.env.MP_TICKET) },
    { provide: Catalogo, inject: [DB], useFactory: (db: Db) => new Catalogo(new CatalogoSql(db)) },
    { provide: Cuentas, inject: [DB], useFactory: (db: Db) => new Cuentas(new CuentasSql(db)) },
    {
      provide: Obras,
      inject: [DB, Catalogo],
      useFactory: async (db: Db, catalogo: Catalogo) => {
        const repo = new ObrasSql(db);
        await repo.cortarLecturas('La lectura se interrumpió. Intenta de nuevo.');
        const ia = new OpenCode({
          clave: process.env.OPENCODE_API_KEY,
          url: process.env.OPENCODE_BASE_URL,
          modelo: process.env.OPENCODE_MODEL,
        });
        return new Obras(repo, new Agente(ia), textoDePdf, catalogo, (archivo, opciones) =>
          extraerDocumentoPdf(archivo, {
            ...opciones,
            ocr: {
              claveIa: process.env.OPENCODE_API_KEY,
              urlIa: process.env.OPENCODE_BASE_URL,
              modeloVision: process.env.OPENCODE_VISION_MODEL,
            },
          }),
        );
      },
    },
    {
      provide: Cotizaciones,
      inject: [DB, Obras],
      useFactory: async (db: Db, obras: Obras) => {
        const repo = new CotizacionesSql(db);
        await repo.cortarEnvios(INCIERTO);
        const aswo = new AswoPartner({ clave: process.env.ASWO_API_KEY, url: process.env.ASWO_API_URL });
        return new Cotizaciones(repo, aswo, obras, new FerreteriasSql(db), ordenPdf, {
          pasarela: Fintoc.desde({ clave: process.env.FINTOC_SECRET_KEY, url: process.env.FINTOC_API_BASE_URL }),
          comprobante: comprobantePdf,
        });
      },
    },
    {
      provide: Vigia,
      inject: [DB, Obras, Cotizaciones],
      useFactory: (db: Db, obras: Obras, cotizaciones: Cotizaciones) =>
        new Vigia(
          new CotizacionesSql(db),
          new AswoPartner({ clave: process.env.ASWO_API_KEY, url: process.env.ASWO_API_URL }),
          (empresa, obra, aviso) => obras.avisar(empresa, obra, aviso),
          (c) => cotizaciones.conciliar(c),
        ),
    },
    {
      provide: ElevenLabs,
      useFactory: () =>
        new ElevenLabs({ clave: process.env.ELEVENLABS_API_KEY, voz: process.env.ELEVENLABS_VOICE_ID }),
    },
    { provide: APP_GUARD, useClass: SesionGuard },
    { provide: APP_FILTER, useClass: ErroresFilter },
  ],
})
export class AppModule implements OnApplicationBootstrap, OnApplicationShutdown {
  readonly db: Db;
  readonly vigia: Vigia;

  constructor(@Inject(DB) db: Db, @Inject(Vigia) vigia: Vigia) {
    this.db = db;
    this.vigia = vigia;
  }

  onApplicationBootstrap() {
    if (process.env.ASWO_API_KEY) this.vigia.partir();
  }

  onApplicationShutdown() {
    this.vigia.detener();
    return this.db.cerrar();
  }
}
