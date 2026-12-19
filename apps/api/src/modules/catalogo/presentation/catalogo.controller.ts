import { Body, Controller, Get, HttpCode, Inject, Post, Query } from '@nestjs/common';
import { BuscarProductos, CruzarNombres } from '@aswo/contracts';
import { validar } from '../../../shared/validar.ts';
import { Catalogo } from '../application/catalogo.ts';

@Controller('catalogo')
export class CatalogoController {
  readonly catalogo: Catalogo;

  constructor(@Inject(Catalogo) catalogo: Catalogo) {
    this.catalogo = catalogo;
  }

  @Get()
  buscar(@Query() consulta: unknown) {
    return this.catalogo.buscar(validar(BuscarProductos, consulta));
  }

  @Post('cruce')
  @HttpCode(200)
  cruzar(@Body() cuerpo: unknown) {
    return this.catalogo.cruzar(validar(CruzarNombres, cuerpo).nombres);
  }

  @Get('portada')
  portada() {
    return this.catalogo.portada();
  }

  @Get('por-id')
  porIds(@Query('ids') ids?: string) {
    const lista = (ids ?? '')
      .split(',')
      .map((x) => Number(x.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
    return this.catalogo.porIds(lista);
  }
}
