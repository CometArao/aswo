import { Body, Controller, Delete, Get, HttpCode, Inject, Post, Put, Req, Res } from '@nestjs/common';
import { AceptarInvitacion, DatosEmpresa, Ingreso, Invitar, Registro, type Usuario } from '@aswo/contracts';
import { z } from 'zod';
import { validar } from '../../../shared/validar.ts';
import { Cuentas, DIAS_SESION } from '../application/cuentas.ts';
import { COOKIE, Publico, Quien, tokenDe, type Peticion } from './sesion.guard.ts';

interface Respuesta {
  cookie(nombre: string, valor: string, opciones: object): void;
  clearCookie(nombre: string, opciones: object): void;
}

// El navegador la manda solo, pero ningún script ni otro sitio puede usarla.
const opciones = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/api',
});

@Controller()
export class CuentasController {
  readonly cuentas: Cuentas;

  constructor(@Inject(Cuentas) cuentas: Cuentas) {
    this.cuentas = cuentas;
  }

  @Publico()
  @Post('cuentas')
  async registrar(@Body() cuerpo: unknown, @Res({ passthrough: true }) res: Respuesta) {
    return this.#entrar(await this.cuentas.registrar(validar(Registro, cuerpo)), res);
  }

  @Publico()
  @Post('sesion')
  async ingresar(@Body() cuerpo: unknown, @Req() req: Peticion, @Res({ passthrough: true }) res: Respuesta) {
    return this.#entrar(await this.cuentas.ingresar(validar(Ingreso, cuerpo), req.ip ?? ''), res);
  }

  @Get('sesion')
  ver(@Quien() quien: Usuario) {
    return quien;
  }

  @Publico()
  @Delete('sesion')
  @HttpCode(204)
  async salir(@Req() req: Peticion, @Res({ passthrough: true }) res: Respuesta) {
    const token = tokenDe(req);
    if (token) await this.cuentas.salir(token);
    res.clearCookie(COOKIE, opciones());
  }

  @Get('equipo')
  equipo(@Quien() quien: Usuario) {
    return this.cuentas.equipo(quien);
  }

  @Put('empresa')
  guardarEmpresa(@Quien() quien: Usuario, @Body() cuerpo: unknown) {
    return this.cuentas.guardarEmpresa(quien, validar(DatosEmpresa, cuerpo));
  }

  @Post('equipo/invitaciones')
  invitar(@Quien() quien: Usuario, @Body() cuerpo: unknown) {
    return this.cuentas.invitar(quien, validar(Invitar, cuerpo).correo);
  }

  // Por POST: el token no debe quedar en la dirección ni en los registros.
  @Publico()
  @Post('invitacion/ver')
  @HttpCode(200)
  invitacion(@Body() cuerpo: unknown) {
    return this.cuentas.invitacion(validar(z.object({ token: z.string().max(100) }), cuerpo).token);
  }

  @Publico()
  @Post('invitacion/aceptar')
  async aceptar(@Body() cuerpo: unknown, @Res({ passthrough: true }) res: Respuesta) {
    return this.#entrar(await this.cuentas.aceptar(validar(AceptarInvitacion, cuerpo)), res);
  }

  #entrar({ usuario, token }: { usuario: Usuario; token: string }, res: Respuesta): Usuario {
    res.cookie(COOKIE, token, { ...opciones(), maxAge: DIAS_SESION * 24 * 60 * 60_000 });
    return usuario;
  }
}
