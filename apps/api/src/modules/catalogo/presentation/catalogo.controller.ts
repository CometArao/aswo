import { Controller, Get, Inject, Query } from '@nestjs/common';
import { BuscarProductos } from '@aswo/contracts';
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
}
