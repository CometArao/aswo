import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  AprobarCubicacion,
  CambioPedido,
  DatoPersona,
  Decision,
  DisenoAprobado,
  LineasLista,
  MaterialesPartida,
  MensajePersona,
  NuevaObra,
  NuevaPartida,
  type Usuario,
} from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { validar } from '../../../shared/validar.ts';
import { Quien } from '../../cuentas/presentation/sesion.guard.ts';
import { Cotizaciones } from '../../cotizacion/application/cotizaciones.ts';
import { Obras } from '../application/obras.ts';

const MAX_PDF = 20 * 1024 * 1024;

function exigirPdf(archivo: Uint8Array): void {
  if (Buffer.from(archivo.subarray(0, 5)).toString('latin1') !== '%PDF-') {
    throw new ErrorNegocio('invalido', 'El archivo debe ser un PDF.');
  }
}

@Controller('obras')
export class ObrasController {
  readonly obras: Obras;
  readonly cotizaciones: Cotizaciones;

  constructor(@Inject(Obras) obras: Obras, @Inject(Cotizaciones) cotizaciones: Cotizaciones) {
    this.obras = obras;
    this.cotizaciones = cotizaciones;
  }

  @Get()
  listar(@Quien() quien: Usuario) {
    return this.obras.listar(quien);
  }

  /** El PDF es opcional: también se puede partir de cero. */
  @Post()
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: MAX_PDF, files: 1 } }))
  crear(@Quien() quien: Usuario, @Body() cuerpo: unknown, @UploadedFile() archivo?: { buffer: Uint8Array }) {
    const { nombre } = validar(NuevaObra, cuerpo);
    if (archivo) exigirPdf(archivo.buffer);
    return this.obras.crear(quien, nombre, archivo?.buffer);
  }

  /** Sube la especificación a una obra que se creó sin ella. */
  @Post(':id/documento')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: MAX_PDF, files: 1 } }))
  subirDocumento(
    @Quien() quien: Usuario,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() archivo?: { buffer: Uint8Array },
  ) {
    if (!archivo) throw new ErrorNegocio('invalido', 'Falta el archivo.');
    exigirPdf(archivo.buffer);
    return this.obras.subirDocumento(quien, id, archivo.buffer);
  }

  @Get(':id')
  ver(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.obras.ver(quien, id);
  }

  @Post(':id/lectura')
  leerDeNuevo(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.obras.leerDeNuevo(quien, id);
  }

  @Put(':id/datos')
  guardarDato(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.obras.guardarDato(quien, id, validar(DatoPersona, cuerpo));
  }

  @Post(':id/partidas')
  sumarPartida(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.obras.sumarPartida(quien, id, validar(NuevaPartida, cuerpo));
  }

  @Post(':id/disenos')
  aprobarDiseno(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.obras.aprobarDiseno(quien, id, validar(DisenoAprobado, cuerpo).partida);
  }

  @Put(':id/materiales')
  guardarMateriales(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.obras.guardarMateriales(quien, id, validar(MaterialesPartida, cuerpo));
  }

  @Post(':id/cubicaciones/aprobacion')
  aprobarCubicacion(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.obras.aprobarCubicacion(quien, id, validar(AprobarCubicacion, cuerpo));
  }

  @Put(':id/lista')
  guardarEnLista(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.obras.guardarEnLista(quien, id, validar(LineasLista, cuerpo).lineas);
  }

  @Delete(':id/lista/:clave')
  quitarDeLista(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Param('clave') clave: string) {
    return this.obras.quitarDeLista(quien, id, clave);
  }

  @Put(':id/pedido')
  guardarPedido(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.obras.guardarPedido(quien, id, validar(CambioPedido, cuerpo));
  }

  @Post(':id/mensajes')
  async conversar(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    const { mensaje } = validar(MensajePersona, cuerpo);
    return this.obras.conversar(quien, id, mensaje, await this.cotizaciones.situacion(quien, id));
  }

  @Post(':id/propuestas/:propuesta/respuesta')
  responder(
    @Quien() quien: Usuario,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('propuesta', ParseUUIDPipe) propuesta: string,
    @Body() cuerpo: unknown,
  ) {
    return this.obras.responder(quien, id, propuesta, validar(Decision, cuerpo));
  }
}
