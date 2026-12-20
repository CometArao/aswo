import { extractText, getDocumentProxy } from 'unpdf';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import {
  AprobarCubicacion,
  CambioParametroPlano,
  CambioPedido,
  DatoPersona,
  Descarte,
  Decision,
  DisenoAprobado,
  LineasLista,
  MAX_ITEMIZADO_MB,
  MAX_PLANOS,
  MaterialesPartida,
  MensajePersona,
  NuevaObra,
  NuevaPartida,
  VincularLicitacion,
  UsarParecido,
  type Usuario,
} from '@aswo/contracts';
import { ErrorNegocio } from '../../../shared/error-negocio.ts';
import { validar } from '../../../shared/validar.ts';
import { Quien } from '../../cuentas/presentation/sesion.guard.ts';
import { Cotizaciones } from '../../cotizacion/application/cotizaciones.ts';
import { Obras } from '../application/obras.ts';
import { MercadoPublico } from '../../licitaciones/infrastructure/mercado-publico.ts';
import { soloDibujo } from '../infrastructure/dibujo.ts';
import { dwgADxf, esDwg } from '../infrastructure/dwg.ts';
import { leerXlsx } from '../infrastructure/xlsx.ts';
import { itemizadoDesdePdf, type TextoPdf } from '../domain/itemizado-pdf.ts';

const MAX_PDF = 35 * 1024 * 1024;

function exigirPdf(archivo: Uint8Array): void {
  if (Buffer.from(archivo.subarray(0, 5)).toString('latin1') !== '%PDF-') {
    throw new ErrorNegocio('invalido', 'El archivo debe ser un PDF.');
  }
}

const MAX_PLANO = 20 * 1024 * 1024;
const MAX_ITEMIZADO = MAX_ITEMIZADO_MB * 1024 * 1024;
/** Un DWG se expande unas 35 veces al pasarlo a DXF: más grande dejaría sin memoria al servidor. */
const MAX_DWG = 10 * 1024 * 1024;

/** Texto de un DXF. Si trae letras que no son UTF-8 (DXF antiguos), se lee como Windows-1252. */
function decodificar(datos: Uint8Array): string {
  const utf8 = new TextDecoder('utf-8').decode(datos);
  return utf8.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(datos) : utf8;
}

/** Un plano en PDF solo aporta lo escrito: no trae líneas que se puedan medir. */
const MAX_PLANO_PDF = 20 * 1024 * 1024;

/** Las posiciones de cada texto del PDF, página a página, para rearmar la tabla del itemizado. */
async function leerItemizadoPdf(bytes: Uint8Array, nombre: string) {
  if (Buffer.from(bytes.subarray(0, 5)).toString('latin1') !== '%PDF-') {
    throw new ErrorNegocio('invalido', `${nombre} no es un PDF.`);
  }
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes));
  } catch {
    throw new ErrorNegocio('invalido', `No pude abrir ${nombre}. Si tiene clave, pide el Excel.`);
  }
  const paginas: TextoPdf[][] = [];
  for (let n = 1; n <= Math.min(pdf.numPages, 60); n++) {
    const contenido = await (await pdf.getPage(n)).getTextContent();
    paginas.push(
      contenido.items.flatMap((it) =>
        'str' in it ? [{ str: it.str.replaceAll('\0', ''), x: it.transform[4], y: it.transform[5], w: it.width, h: it.height || Math.abs(it.transform[3]) }] : [],
      ),
    );
  }
  return itemizadoDesdePdf(paginas);
}

/** Plano DXF de texto, DWG o PDF. El DWG se convierte a DXF y se mide igual; del PDF se lee el texto. */
async function leerPlano(
  archivo: { buffer: Uint8Array; originalname: string },
): Promise<{ nombre: string; texto: string; pdf?: boolean }> {
  const nombre = Buffer.from(archivo.originalname, 'latin1').toString('utf8').slice(0, 120);
  if (/\.pdf$/i.test(nombre)) {
    if (Buffer.from(archivo.buffer.subarray(0, 5)).toString('latin1') !== '%PDF-') {
      throw new ErrorNegocio('invalido', `${nombre} no es un PDF.`);
    }
    if (archivo.buffer.byteLength > MAX_PLANO_PDF) throw new ErrorNegocio('invalido', `${nombre} pesa más de 20 MB.`);
    const pdf = await getDocumentProxy(new Uint8Array(archivo.buffer));
    const { text } = await extractText(pdf, { mergePages: true });
    return { nombre, texto: text.replaceAll('\0', ''), pdf: true };
  }
  if (/\.dwg$/i.test(nombre)) {
    if (!esDwg(archivo.buffer)) throw new ErrorNegocio('invalido', `${nombre} no es un DWG de AutoCAD.`);
    if (archivo.buffer.byteLength > MAX_DWG) {
      throw new ErrorNegocio('invalido', `${nombre} pesa más de 10 MB. Sube solo las láminas que se miden, o expórtalas a DXF.`);
    }
    return { nombre, texto: decodificar(soloDibujo(await dwgADxf(nombre, archivo.buffer))) };
  }
  const inicio = Buffer.from(archivo.buffer.subarray(0, 400)).toString('latin1');
  if (inicio.startsWith('AutoCAD Binary DXF')) {
    throw new ErrorNegocio('invalido', `${nombre} es un DXF binario: guárdalo como DXF ASCII o súbelo como DWG.`);
  }
  // Algunos DXF parten con un comentario (999) antes de la primera sección.
  if (!/\.dxf$/i.test(nombre) || !/^\s*0\s*\r?\n\s*SECTION\s*$/m.test(inicio)) {
    throw new ErrorNegocio('invalido', `${nombre} no es un plano DXF, DWG ni PDF. Expórtalo desde AutoCAD o Revit.`);
  }
  return { nombre, texto: decodificar(soloDibujo(archivo.buffer)) };
}

@Controller('obras')
export class ObrasController {
  readonly obras: Obras;
  readonly cotizaciones: Cotizaciones;

  readonly mercado: MercadoPublico;

  constructor(
    @Inject(Obras) obras: Obras,
    @Inject(Cotizaciones) cotizaciones: Cotizaciones,
    @Inject(MercadoPublico) mercado: MercadoPublico,
  ) {
    this.obras = obras;
    this.cotizaciones = cotizaciones;
    this.mercado = mercado;
  }

  @Get()
  listar(@Quien() quien: Usuario) {
    return this.obras.listar(quien);
  }

  @Delete(':id')
  @HttpCode(204)
  async eliminar(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    await this.obras.eliminar(quien, id);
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

  /** Planos DXF o DWG: se miden con código y no se guardan los archivos. */
  @Post(':id/planos')
  @UseInterceptors(FilesInterceptor('archivos', MAX_PLANOS, { limits: { fileSize: MAX_PLANO, files: MAX_PLANOS } }))
  async subirPlanos(
    @Quien() quien: Usuario,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFiles() archivos?: Array<{ buffer: Uint8Array; originalname: string }>,
  ) {
    if (!archivos?.length) throw new ErrorNegocio('invalido', 'Faltan los planos.');
    // Uno a la vez: LibreDWG trabaja en un solo espacio de memoria.
    const planos = [];
    for (const a of archivos) planos.push(await leerPlano(a));
    return this.obras.subirPlanos(quien, id, planos);
  }

  /** Itemizado o presupuesto en Excel o PDF: se lee con código y no se guarda el archivo. */
  @Post(':id/itemizado')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: MAX_ITEMIZADO, files: 1 } }))
  subirItemizado(
    @Quien() quien: Usuario,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() archivo?: { buffer: Uint8Array; originalname: string },
  ) {
    if (!archivo?.buffer.length) throw new ErrorNegocio('invalido', 'Falta el itemizado.');
    if (/\.pdf$/i.test(archivo.originalname)) {
      return leerItemizadoPdf(archivo.buffer, archivo.originalname).then((hojas) =>
        this.obras.subirItemizado(quien, id, archivo.originalname, hojas),
      );
    }
    let hojas;
    try {
      hojas = leerXlsx(archivo.buffer);
    } catch (e) {
      throw new ErrorNegocio('invalido', e instanceof Error ? e.message : 'No pude leer el Excel.');
    }
    return this.obras.subirItemizado(quien, id, archivo.originalname, hojas);
  }

  /** La licitación se vuelve a leer del portal: la obra no guarda lo que mande el navegador. */
  @Post(':id/licitacion')
  async vincularLicitacion(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    const { texto, partidas } = validar(VincularLicitacion, cuerpo);
    return this.obras.vincularLicitacion(quien, id, await this.mercado.licitacion(texto), partidas);
  }

  @Post(':id/licitacion/partidas')
  licitacionAPartidas(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.obras.licitacionAPartidas(quien, id);
  }

  @Post(':id/licitacion/datos')
  licitacionADatos(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.obras.licitacionADatos(quien, id);
  }

  @Post(':id/licitacion/lista')
  licitacionALista(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.obras.licitacionALista(quien, id);
  }

  @Put(':id/planos/parametros')
  cambiarParametroPlano(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.obras.cambiarParametroPlano(quien, id, validar(CambioParametroPlano, cuerpo));
  }

  @Post(':id/planos/lista')
  pasarPlanosALista(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.obras.pasarPlanosALista(quien, id);
  }

  @Post(':id/planos/cantidades')
  usarCantidadesDePlano(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.obras.usarCantidadesDePlano(quien, id);
  }

  @Post(':id/especificacion/lista')
  pasarEspecificacionALista(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.obras.pasarEspecificacionALista(quien, id);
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

  @Put(':id/descartes')
  descartar(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.obras.descartar(quien, id, validar(Descarte, cuerpo));
  }

  /** Productos reales del catálogo parecidos a lo que no se encontró. Solo sugerencias. */
  @Get(':id/lista/parecidos')
  parecidosDeLista(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.obras.parecidosDeLista(quien, id);
  }

  @Post(':id/lista/parecidos')
  usarParecido(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: unknown) {
    return this.obras.usarParecido(quien, id, validar(UsarParecido, cuerpo));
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
    const { mensaje, viendoRecomendacion, viendo, sigue } = validar(MensajePersona, cuerpo);
    const cancelacion = await this.cotizaciones.cancelarConversando(quien, id, mensaje);
    if (cancelacion) return cancelacion;
    const [situacion, consultas] = await Promise.all([
      this.cotizaciones.situacion(quien, id),
      this.cotizaciones.consultas(quien, id),
    ]);
    const cobertura = await this.cotizaciones.cobertura(quien, id, mensaje, situacion !== null);
    return this.obras.conversar(quien, id, mensaje, situacion, consultas, viendoRecomendacion, cobertura, { viendo, sigue });
  }

  /** La persona se equivocó: lo que el agente esté preparando no se guarda. */
  @Post(':id/mensajes/cancelar')
  @HttpCode(200)
  cancelarRespuesta(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return this.obras.cancelarRespuesta(quien, id);
  }

  /** Se pregunta seguido mientras el agente responde, para mostrar lo que va haciendo. */
  @Get(':id/pasos')
  pasos(@Quien() quien: Usuario, @Param('id', ParseUUIDPipe) id: string) {
    return { enCurso: this.obras.pasosEnCurso(quien, id) };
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
