import { Controller, Get, Inject, Param, Query, StreamableFile } from '@nestjs/common';
import { leerDocx, pdfDeTexto } from '../../documentos/infrastructure/docx.ts';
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

  /** Adjuntos de una Compra Ágil, con dónde va cada uno en la obra. */
  @Get(':codigo/adjuntos')
  adjuntos(@Param('codigo') codigo: string) {
    return this.mercado.adjuntosCompraAgil(codigo);
  }

  /** Pasa un adjunto del portal, para subirlo a la obra como si la persona lo hubiera bajado. Con ?pdf=1, un Word llega como PDF. */
  @Get(':codigo/adjuntos/:id')
  async adjunto(@Param('codigo') codigo: string, @Param('id') id: string, @Query('pdf') pdf?: string) {
    if (!/^[0-9A-Fa-f-]{36}$/.test(id)) throw new ErrorNegocio('invalido', 'Ese archivo no existe.');
    let a = await this.mercado.descargarAdjunto(codigo, id);
    // Una especificación en Word se entrega como PDF de texto, para leerla igual que las demás.
    if (pdf === '1' && /\.docx$/i.test(a.nombre)) {
      let word: ReturnType<typeof leerDocx>;
      try {
        word = leerDocx(a.datos);
      } catch (e) {
        throw new ErrorNegocio('invalido', `${a.nombre}: ${e instanceof Error ? e.message : 'no se pudo leer'}`);
      }
      if (word.texto.length < 40 && !word.imagenes.length) throw new ErrorNegocio('invalido', `${a.nombre} no trae texto que se pueda leer.`);
      const nombre = a.nombre.replace(/\.docx$/i, '.pdf');
      a = { nombre, tipo: 'application/pdf', datos: await pdfDeTexto(nombre.replace(/\.pdf$/i, ''), word.texto, word.imagenes) };
    }
    return new StreamableFile(a.datos, {
      type: a.tipo,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(a.nombre)}`,
      length: a.datos.length,
    });
  }

  @Get(':codigo')
  ver(@Param('codigo') codigo: string) {
    return this.mercado.licitacion(codigo);
  }
}
