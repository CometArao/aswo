import { Body, Controller, Get, Inject, Post, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { TextoParaVoz } from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { validar } from '../../../shared/validar.ts';
import { ElevenLabs } from '../infrastructure/elevenlabs.ts';

/** Un minuto de voz comprimida pesa menos de 1 MB: más es un error o un abuso. */
const MAX_AUDIO = 5 * 1024 * 1024;

/** Voz del agente. Solo con sesión (guard global): cada llamada gasta créditos de ElevenLabs. */
@Controller('voz')
export class VozController {
  readonly voz: ElevenLabs;

  constructor(@Inject(ElevenLabs) voz: ElevenLabs) {
    this.voz = voz;
  }

  @Get()
  estado() {
    return { disponible: this.voz.disponible };
  }

  @Post('transcribir')
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: MAX_AUDIO, files: 1 } }))
  async transcribir(@UploadedFile() audio?: { buffer: Uint8Array; mimetype: string }) {
    if (!audio?.buffer.length) throw new ErrorNegocio('invalido', 'No llegó el audio.');
    if (!/^(audio|video)\//.test(audio.mimetype)) throw new ErrorNegocio('invalido', 'El archivo no es un audio.');
    const texto = await this.voz.transcribir(audio.buffer, audio.mimetype);
    if (!texto) throw new ErrorNegocio('invalido', 'No te escuché. Acércate al micrófono e intenta de nuevo.');
    return { texto };
  }

  @Post('hablar')
  async hablar(@Body() cuerpo: unknown) {
    const { texto } = validar(TextoParaVoz, cuerpo);
    return new StreamableFile(await this.voz.hablar(texto), { type: 'audio/mpeg' });
  }
}
