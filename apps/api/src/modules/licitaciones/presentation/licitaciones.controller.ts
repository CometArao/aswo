import { Controller, Get, Inject, Param } from '@nestjs/common';
import { MercadoPublico } from '../infrastructure/mercado-publico.ts';

@Controller('licitaciones')
export class LicitacionesController {
  readonly mercado: MercadoPublico;

  constructor(@Inject(MercadoPublico) mercado: MercadoPublico) {
    this.mercado = mercado;
  }

  @Get(':codigo')
  ver(@Param('codigo') codigo: string) {
    return this.mercado.licitacion(codigo);
  }
}
