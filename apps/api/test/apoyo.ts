import { randomUUID } from 'node:crypto';
import { after } from 'node:test';
import type { CambioParametroPlano, CambioPedido, DatoPersona, Decision, LineaLista, NuevaPartida, Usuario } from '@aswo/contracts';
import { Agente } from '../src/modules/agente/application/agente.ts';
import type { ModeloIA } from '../src/modules/agente/application/modelo-ia.ts';
import { Catalogo } from '../src/modules/catalogo/application/catalogo.ts';
import { CatalogoSql } from '../src/modules/catalogo/infrastructure/catalogo-sql.ts';
import { CuentasSql } from '../src/modules/cuentas/infrastructure/cuentas-sql.ts';
import { Obras } from '../src/modules/especificacion/application/obras.ts';
import { ObrasSql } from '../src/modules/especificacion/infrastructure/obras-sql.ts';
import { abrirDb } from '../src/shared/db.ts';

const db = await abrirDb();
after(() => db.cerrar());
export const catalogo = new Catalogo(new CatalogoSql(db));

/** Obras de una empresa nueva, esperando siempre a que termine la lectura. */
export async function armar(ia: ModeloIA, leerPdf: (a: Uint8Array) => Promise<string[]>, facturacion: Partial<Usuario['empresa']> = {}) {
  const id = randomUUID();
  const empresa = { id: randomUUID(), nombre: 'Capo', rut: null, giro: null, direccion: null, ...facturacion };
  const quien: Usuario = { id, nombre: 'Ana', correo: `${id}@prueba.cl`, rol: 'dueno', empresa };
  await new CuentasSql(db).crearEmpresa(quien, 'sin-clave');
  const obras = new Obras(new ObrasSql(db), new Agente(ia), leerPdf, catalogo);
  const leida = async (obra: string) => {
    for (;;) {
      const v = await obras.ver(quien, obra);
      if (v.estado !== 'leyendo') return v;
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  return {
    crear: async (pdf = new Uint8Array()) => leida((await obras.crear(quien, 'Obra de prueba', pdf)).id),
    crearSinDocumento: async (nombre = 'Obra de prueba') => obras.crear(quien, nombre),
    subirDocumento: async (obra: string, pdf = new Uint8Array()) =>
      leida((await obras.subirDocumento(quien, obra, pdf)).id),
    leerDeNuevo: async (obra: string) => leida((await obras.leerDeNuevo(quien, obra)).id),
    ver: (obra: string) => obras.ver(quien, obra),
    conversar: (obra: string, mensaje: string, compra?: object | null, viendo = false) =>
      obras.conversar(quien, obra, mensaje, compra, {}, viendo),
    enCurso: (obra: string) => obras.pasosEnCurso(quien, obra),
    cancelar: (obra: string) => obras.cancelarRespuesta(quien, obra),
    guardarPedido: (obra: string, p: CambioPedido) => obras.guardarPedido(quien, obra, p),
    responder: (obra: string, propuesta: string, d: Decision) => obras.responder(quien, obra, propuesta, d),
    guardarDato: (obra: string, d: DatoPersona) => obras.guardarDato(quien, obra, d),
    sumarPartida: (obra: string, p: NuevaPartida) => obras.sumarPartida(quien, obra, p),
    guardarEnLista: (obra: string, ...l: LineaLista[]) => obras.guardarEnLista(quien, obra, l),
    descartar: (obra: string, nombre: string, descartar = true) => obras.descartar(quien, obra, { nombre, descartar }),
    quitarDeLista: (obra: string, clave: string) => obras.quitarDeLista(quien, obra, clave),
    subirPlanos: (obra: string, archivos: Array<{ nombre: string; texto: string }>) =>
      obras.subirPlanos(quien, obra, archivos),
    cambiarParametroPlano: (obra: string, c: CambioParametroPlano) => obras.cambiarParametroPlano(quien, obra, c),
    pasarPlanosALista: (obra: string) => obras.pasarPlanosALista(quien, obra),
    subirItemizado: (obra: string, archivo: string, hojas: Parameters<Obras['subirItemizado']>[3]) =>
      obras.subirItemizado(quien, obra, archivo, hojas),
    vincularLicitacion: (obra: string, l: Parameters<Obras['vincularLicitacion']>[2], partidas: boolean) =>
      obras.vincularLicitacion(quien, obra, l, partidas),
    usarCantidadesDePlano: (obra: string) => obras.usarCantidadesDePlano(quien, obra),
    pasarEspecificacionALista: (obra: string) => obras.pasarEspecificacionALista(quien, obra),
    licitacionAPartidas: (obra: string) => obras.licitacionAPartidas(quien, obra),
    licitacionALista: (obra: string) => obras.licitacionALista(quien, obra),
    licitacionADatos: (obra: string) => obras.licitacionADatos(quien, obra),
    parecidosDeLista: (obra: string) => obras.parecidosDeLista(quien, obra),
    usarParecido: (obra: string, u: { clave: string; producto: number }) => obras.usarParecido(quien, obra, u),
  };
}
