import { join } from 'node:path';
import { Controller, Get, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ErroresFilter } from './errores.filter.ts';
import { Agente } from './modules/agente/application/agente.ts';
import { OpenCode } from './modules/agente/infrastructure/opencode.ts';
import { Catalogo } from './modules/catalogo/application/catalogo.ts';
import { CatalogoSql } from './modules/catalogo/infrastructure/catalogo-sql.ts';
import { CatalogoController } from './modules/catalogo/presentation/catalogo.controller.ts';
import { Cuentas } from './modules/cuentas/application/cuentas.ts';
import { CuentasSql } from './modules/cuentas/infrastructure/cuentas-sql.ts';
import { CuentasController } from './modules/cuentas/presentation/cuentas.controller.ts';
import { Publico, SesionGuard } from './modules/cuentas/presentation/sesion.guard.ts';
import { textoDePdf } from './modules/documentos/infrastructure/pdf.ts';
import { Obras } from './modules/especificacion/application/obras.ts';
import { ObrasSql } from './modules/especificacion/infrastructure/obras-sql.ts';
import { ObrasController } from './modules/especificacion/presentation/obras.controller.ts';
import { abrirDb, type Db } from './shared/db.ts';

const DB = Symbol('DB');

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
  controllers: [SaludController, CuentasController, ObrasController, CatalogoController],
  providers: [
    {
      provide: DB,
      useFactory: () =>
        abrirDb({
          url: process.env.DATABASE_URL,
          carpeta: process.env.DATOS_DIR || join(import.meta.dirname, '../.datos'),
        }),
    },
    { provide: Catalogo, inject: [DB], useFactory: (db: Db) => new Catalogo(new CatalogoSql(db)) },
    { provide: Cuentas, inject: [DB], useFactory: (db: Db) => new Cuentas(new CuentasSql(db)) },
    {
      provide: Obras,
      inject: [DB],
      useFactory: async (db: Db) => {
        const repo = new ObrasSql(db);
        await repo.cortarLecturas('La lectura se interrumpió. Intenta de nuevo.');
        const ia = new OpenCode({
          clave: process.env.OPENCODE_API_KEY,
          url: process.env.OPENCODE_BASE_URL,
          modelo: process.env.OPENCODE_MODEL,
        });
        return new Obras(repo, new Agente(ia), textoDePdf);
      },
    },
    { provide: APP_GUARD, useClass: SesionGuard },
    { provide: APP_FILTER, useClass: ErroresFilter },
  ],
})
export class AppModule implements OnApplicationShutdown {
  readonly db: Db;

  constructor(@Inject(DB) db: Db) {
    this.db = db;
  }

  onApplicationShutdown() {
    return this.db.cerrar();
  }
}
