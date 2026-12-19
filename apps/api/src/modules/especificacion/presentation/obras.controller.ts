import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Decision, MensajePersona } from '@aswo/contracts';
import type { ZodType } from 'zod';
import { Obras } from '../application/obras.ts';

const MAX_PDF = 20 * 1024 * 1024;

function validar<T>(formato: ZodType<T>, datos: unknown): T {
  const r = formato.safeParse(datos);
  if (!r.success) throw new BadRequestException(r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
  return r.data;
}

@Controller('obras')
export class ObrasController {
  readonly obras: Obras;

  constructor(@Inject(Obras) obras: Obras) {
    this.obras = obras;
  }

  @Post()
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: MAX_PDF, files: 1 } }))
  crear(@UploadedFile() archivo?: { buffer: Uint8Array }) {
    const inicio = archivo && Buffer.from(archivo.buffer.subarray(0, 5)).toString('latin1');
    if (!archivo || inicio !== '%PDF-') throw new BadRequestException('Sube un archivo PDF en el campo "archivo".');
    return this.obras.crear(archivo.buffer);
  }

  @Get(':id')
  ver(@Param('id', ParseUUIDPipe) id: string) {
    return this.obras.ver(id);
  }

  @Post(':id/mensajes')
  conversar(@Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.obras.conversar(id, validar(MensajePersona, cuerpo).mensaje);
  }

  @Post(':id/propuestas/:propuesta/respuesta')
  responder(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('propuesta', ParseUUIDPipe) propuesta: string,
    @Body() cuerpo: unknown,
  ) {
    return this.obras.responder(id, propuesta, validar(Decision, cuerpo));
  }
}
