import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ElegirOferta,
  PedirCotizacion,
  ProgramarRetiro,
  RecomendarEnvio,
  RegistrarPago,
  RegistrarRecepcion,
  ValidarRetiro,
  VerRetiro,
  type Usuario,
} from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { validar } from '../../../shared/validar.ts';
import { Publico, Quien } from '../../cuentas/presentation/sesion.guard.ts';
import { Cotizaciones } from '../application/cotizaciones.ts';

/** Tope de ASWO para un comprobante. */
const MAX_COMPROBANTE = 10 * 1024 * 1024;

@Controller()
export class CotizacionesController {
  readonly cotizaciones: Cotizaciones;

  constructor(@Inject(Cotizaciones) cotizaciones: Cotizaciones) {
    this.cotizaciones = cotizaciones;
  }

  @Get('envio')
  recomendar(@Quien() quien: Usuario, @Query() consulta: unknown) {
    return this.cotizaciones.recomendar(validar(RecomendarEnvio, consulta), quien);
  }

  @Get('cotizaciones')
  directas(@Quien() quien: Usuario) {
    return this.cotizaciones.directas(quien);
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

  @Post('cotizaciones/:id/compra')
  comprar(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.cotizaciones.comprar(quien, id, validar(ElegirOferta, cuerpo));
  }

  @Get('cotizaciones/:id/orden')
  estadoOrden(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.cotizaciones.estadoOrden(quien, id);
  }

  @Post('cotizaciones/:id/orden')
  reenviarOrden(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.cotizaciones.reenviarOrden(quien, id);
  }

  @Post('cotizaciones/:id/pago')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: MAX_COMPROBANTE, files: 1 } }))
  pagar(
    @Quien() quien: Usuario,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() cuerpo: unknown,
    @UploadedFile() archivo?: { buffer: Uint8Array; originalname: string; mimetype: string },
  ) {
    const comprobante = archivo
      ? { datos: archivo.buffer, nombre: archivo.originalname, tipo: archivo.mimetype }
      : null;
    return this.cotizaciones.registrarPago(quien, id, validar(RegistrarPago, cuerpo).monto, comprobante);
  }

  /** Abre la página de Fintoc. Al terminar, vuelve al mismo sitio desde donde se pidió. */
  @Post('cotizaciones/:id/pago-en-linea')
  pagarEnLinea(
    @Quien() quien: Usuario,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() cuerpo: unknown,
    @Headers('origin') sitio = '',
  ) {
    if (!/^https?:\/\/[\w.-]+(:\d+)?$/.test(sitio)) throw new ErrorNegocio('invalido', 'Abre el pago desde la aplicación.');
    return this.cotizaciones.pagarEnLinea(quien, id, validar(RegistrarPago, cuerpo).monto, sitio);
  }

  @Post('cotizaciones/:id/recepcion')
  @HttpCode(204)
  recibir(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.cotizaciones.registrarRecepcion(quien, id, validar(RegistrarRecepcion, cuerpo).nota);
  }

  @Put('cotizaciones/:id/retiro')
  programarRetiro(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.cotizaciones.programarRetiro(quien, id, validar(ProgramarRetiro, cuerpo).fecha);
  }

  // Los usa la página de la ferretería. Por POST: el token no debe quedar en la dirección ni en los registros.
  @Publico()
  @Post('retiro/ver')
  @HttpCode(200)
  async verRetiro(@Body() cuerpo: unknown) {
    return { retiro: await this.cotizaciones.verRetiro(validar(VerRetiro, cuerpo).token) };
  }

  @Publico()
  @Post('retiro')
  @HttpCode(204)
  validarRetiro(@Body() cuerpo: unknown) {
    const { token, codigo } = validar(ValidarRetiro, cuerpo);
    return this.cotizaciones.validarRetiro(token, codigo);
  }

  @Delete('cotizaciones/:id')
  @HttpCode(204)
  cancelar(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.cotizaciones.cancelar(quien, id);
  }

  @Delete('cotizaciones/:id/compra')
  @HttpCode(204)
  anular(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.cotizaciones.anularCompra(quien, id);
  }
}
