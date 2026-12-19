import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { MercadoPublico } from '../infrastructure/mercado-publico.ts';

@Controller('licitaciones')
export class LicitacionesController {
  readonly mercado: MercadoPublico;

  constructor(@Inject(MercadoPublico) mercado: MercadoPublico) {
    this.mercado = mercado;
  }

  /** Código, enlace con el código o enlace «?qs=…» de la ficha del portal. */
  @Get()
  buscar(@Query('texto') texto?: string) {
    if (!texto?.trim() || texto.length > 500) throw new ErrorNegocio('invalido', 'Pega el código o el enlace de la licitación.');
    return this.mercado.licitacion(texto);
  }

  @Get(':codigo')
  ver(@Param('codigo') codigo: string) {
    return this.mercado.licitacion(codigo);
  }
}
