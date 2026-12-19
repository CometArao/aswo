import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { PedirCotizacion, type Usuario } from '@aswo/contracts';
import { validar } from '../../../shared/validar.ts';
import { Quien } from '../../cuentas/presentation/sesion.guard.ts';
import { Cotizaciones } from '../application/cotizaciones.ts';

@Controller()
export class CotizacionesController {
  readonly cotizaciones: Cotizaciones;

  constructor(@Inject(Cotizaciones) cotizaciones: Cotizaciones) {
    this.cotizaciones = cotizaciones;
  }

  @Get('proveedores')
  proveedores() {
    return this.cotizaciones.proveedores();
  }

  @Get('obras/:id/cotizaciones')
  listar(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.cotizaciones.listar(quien, id);
  }

  @Post('obras/:id/cotizaciones')
  pedir(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.cotizaciones.pedir(quien, id, validar(PedirCotizacion, cuerpo));
  }

  @Get('cotizaciones/:id/comparacion')
  comparar(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.cotizaciones.comparar(quien, id);
  }
}
