import { cubicar, optimizar } from '../src/index.ts';
import { condiciones, cotizaciones, especificacion, fichas, tarifaFlete } from './datos.ts';

const clp = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;

const cubicacion = cubicar(especificacion, fichas);
console.log('DATOS SIMULADOS · montos netos, sin IVA\n\nCUBICACIÓN');
for (const i of cubicacion.items) {
  console.log(`- ${i.producto}: ${i.explicacion} (según plano: ${i.envasesPlano})`);
}

const r = optimizar(cubicacion.items, cotizaciones, condiciones, tarifaFlete);
console.log('\nCOMPRA RECOMENDADA');
for (const c of r.plan.compras) {
  console.log(`- ${c.proveedor}, flete ${clp(c.flete)}, ${c.plazoDias} días`);
  for (const l of c.lineas) console.log(`    ${l.envases} × ${l.producto}: ${clp(l.subtotal)}`);
}
console.log(`Total: ${clp(r.plan.total)}`);
if (r.unSoloProveedor) console.log(`Todo en un solo proveedor: ${clp(r.unSoloProveedor.total)}`);
if (r.ahorro) {
  console.log(`Ahorro: ${clp(r.ahorro.monto)} (${(r.ahorro.porcentaje * 100).toFixed(1)} %)`);
}

console.log('\nALERTAS');
for (const a of [...cubicacion.alertas, ...r.alertas]) console.log(`- [${a.nivel}] ${a.mensaje}`);
