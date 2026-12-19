import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Cuentas } from '../src/modules/cuentas/application/cuentas.ts';
import { CuentasSql } from '../src/modules/cuentas/infrastructure/cuentas-sql.ts';
import { abrirDb } from '../src/shared/db.ts';

const db = await abrirDb();
after(() => db.cerrar());
const cuentas = new Cuentas(new CuentasSql(db));
const CLAVE = 'una clave larga';
const alta = (correo: string) => cuentas.registrar({ empresa: 'Capo', nombre: 'Ana', correo, clave: CLAVE });

test('registra, ingresa y cierra la sesión', async () => {
  const { usuario } = await alta('ana@prueba.cl');
  assert.equal(usuario.rol, 'dueno');
  const { token } = await cuentas.ingresar({ correo: 'ana@prueba.cl', clave: CLAVE }, 'ip');
  assert.deepEqual(await cuentas.usuarioDe(token), usuario);
  await cuentas.salir(token);
  assert.equal(await cuentas.usuarioDe(token), null);
  await assert.rejects(alta('ana@prueba.cl'), /Ya existe/);
});

test('la base no guarda claves ni tokens en claro', async () => {
  const { token } = await alta('beto@prueba.cl');
  const todo = JSON.stringify([
    await db.sql('select * from usuarios', []),
    await db.sql('select * from sesiones', []),
  ]);
  assert.ok(!todo.includes(CLAVE) && !todo.includes(token));
});

test('el mismo aviso si falla el correo o la clave, y un límite de intentos', async () => {
  await alta('cami@prueba.cl');
  await assert.rejects(cuentas.ingresar({ correo: 'nadie@prueba.cl', clave: 'x' }, 'ip'), /Correo o contraseña/);
  for (let i = 0; i < 8; i++) {
    await assert.rejects(cuentas.ingresar({ correo: 'cami@prueba.cl', clave: 'x' }, 'ip'), /Correo o contraseña/);
  }
  await assert.rejects(cuentas.ingresar({ correo: 'cami@prueba.cl', clave: CLAVE }, 'ip'), /Demasiados/);
  // Desde otra conexión la persona sí puede entrar.
  await cuentas.ingresar({ correo: 'cami@prueba.cl', clave: CLAVE }, 'otra');
});

test('la invitación suma a la empresa, sirve una vez y solo la crea el dueño', async () => {
  const { usuario: duena } = await alta('dani@prueba.cl');
  const { token } = await cuentas.invitar(duena, 'eli@prueba.cl');
  const datos = { token, nombre: 'Eli', clave: CLAVE };
  const { usuario: eli } = await cuentas.aceptar(datos);
  assert.equal(eli.empresa.id, duena.empresa.id);
  assert.equal(eli.correo, 'eli@prueba.cl');
  await assert.rejects(cuentas.aceptar(datos), /no existe o ya venció/);
  await assert.rejects(cuentas.invitar(eli, 'fer@prueba.cl'), /Solo el dueño/);
  assert.equal((await cuentas.equipo(eli)).usuarios.length, 2);
});

test('los datos de la empresa los completa cualquiera del equipo y los ven todos', async () => {
  const { usuario, token } = await alta('iris@prueba.cl');
  assert.equal(usuario.empresa.rut, null);
  const datos = { nombre: 'Capo SpA', rut: '76.086.428-5', giro: 'Construcción', direccion: 'Calle 1' };
  const guardado = await cuentas.guardarEmpresa(usuario, datos);
  assert.deepEqual(guardado.empresa, { id: usuario.empresa.id, ...datos });
  assert.deepEqual((await cuentas.usuarioDe(token))!.empresa, guardado.empresa);
  const { token: invitacion } = await cuentas.invitar(guardado, 'juan@prueba.cl');
  const { usuario: juan } = await cuentas.aceptar({ token: invitacion, nombre: 'Juan', clave: CLAVE });
  assert.equal(juan.empresa.rut, datos.rut);
});

test('una invitación vencida no sirve', async () => {
  const { usuario } = await alta('gabi@prueba.cl');
  const { token } = await cuentas.invitar(usuario, 'hugo@prueba.cl');
  await db.sql("update invitaciones set vence = now() - interval '1 minute' where correo = $1", ['hugo@prueba.cl']);
  await assert.rejects(cuentas.aceptar({ token, nombre: 'Hugo', clave: CLAVE }), /venció/);
});
