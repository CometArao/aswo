/**
 * Arma el directorio de ferreterías con datos públicos: OpenStreetMap y el correo que cada una publica en su sitio.
 *   pnpm --filter @aswo/api ferreterias:buscar datos-locales/ferreterias.json
 */
import { writeFile } from 'node:fs/promises';
import { COMUNAS, type FerreteriaNueva } from '@aswo/contracts';
import { comunaCercana } from '../src/modules/cotizacion/domain/distancia.ts';

const AGENTE = { 'user-agent': 'obras-app/0.1' };
const CONSULTA = `[out:json][timeout:90];
area["ISO3166-1"="CL"]->.cl;
nwr["shop"~"^(hardware|doityourself|trade|building_materials|electrical|paint|tiles)$"]["name"](area.cl);
out tags center;`;

interface Elemento {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags: Record<string, string>;
}

const salida = process.argv[2];
if (!salida) throw new Error('Falta la ruta del archivo.');

const r = await fetch('https://overpass-api.de/api/interpreter', {
  method: 'POST',
  headers: AGENTE,
  body: new URLSearchParams({ data: CONSULTA }),
});
if (!r.ok) throw new Error(`OpenStreetMap respondió ${r.status}. Intenta en unos minutos.`);
const { elements } = (await r.json()) as { elements: Elemento[] };

const CORREO = /[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
/** Relleno de plantillas web, y casillas de atención al cliente que no cotizan. */
const NO_SIRVE = /\.(png|jpe?g|gif|svg|webp|css|js)$|sentry|wixpress|example|ejemplo|dominio|tuemail|@(2x|3x)|@(mail|email)\.com$|@sodimac\.cl$/i;
const VENTAS = /^(cotiz|venta|contacto|info|comercial)/i;

const correoEn = (html: string) => {
  const todos = [...new Set((html.match(CORREO) ?? []).map((c) => c.toLowerCase()))].filter((c) => !NO_SIRVE.test(c));
  return todos.find((c) => VENTAS.test(c)) ?? todos[0] ?? null;
};
const pagina = async (url: URL) => {
  const p = await fetch(url, { headers: AGENTE, signal: AbortSignal.timeout(12_000) });
  return p.ok && p.headers.get('content-type')?.includes('html') ? p.text() : '';
};
const visitados = new Map<string, Promise<string | null>>();
/** Mira la portada y, si hace falta, la página de contacto. */
const correoDelSitio = (web: string) => {
  const { origin } = new URL(web);
  const previo = visitados.get(origin);
  if (previo) return previo;
  const nuevo = (async () => {
    const portada = await pagina(new URL(web));
    const directo = correoEn(portada);
    if (directo) return directo;
    const contacto = portada.match(/href=["']([^"']*contact[^"']*)["']/i)?.[1];
    return contacto && new URL(contacto, origin).origin === origin ? correoEn(await pagina(new URL(contacto, origin))) : null;
  })().catch(() => null);
  visitados.set(origin, nuevo);
  return nuevo;
};
const enlace = (w: string | undefined) => {
  const t = w?.split(';')[0]!.trim();
  const url = t && URL.parse(/^https?:/i.test(t) ? t : `https://${t}`);
  return url && /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : null;
};

const ferreterias = await Promise.all(
  elements.map(async ({ type, id, tags: t, ...e }): Promise<FerreteriaNueva | null> => {
    const punto = e.center ?? (e.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lon: e.lon } : null);
    if (!punto) return null;
    const web = enlace(t.website ?? t['contact:website']);
    const propio = correoEn(t.email ?? t['contact:email'] ?? '');
    const telefono = (t.phone ?? t['contact:phone'] ?? t['contact:mobile'] ?? t['contact:whatsapp'])?.split(';')[0]!.trim();
    const ciudad = COMUNAS.find(([n]) => n.toLowerCase() === t['addr:city']?.toLowerCase())?.[0];
    return {
      id: `${type}/${id}`,
      nombre: t.name!.trim().slice(0, 120),
      comuna: ciudad ?? comunaCercana(punto),
      direccion: [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ') || null,
      ...punto,
      correo: propio ?? (web ? await correoDelSitio(web) : null),
      telefono: telefono || null,
      web,
    };
  }),
);
const lista = ferreterias.filter((f) => f !== null);
await writeFile(salida, JSON.stringify(lista));
console.log(`${lista.length} ferreterías, ${lista.filter((f) => f.correo).length} con correo.`);
