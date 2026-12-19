import { DOCUMENTOS_VACIOS, type CriterioLicitacion, type DocumentosLicitacion, type PlazoLicitacion } from '@aswo/contracts';

/** Lo que se lee de la ficha pública del portal, que trae más que la API. */
export interface FichaPortal {
  codigo: string | null;
  nombre: string | null;
  descripcion: string | null;
  estado: string | null;
  tipo: string | null;
  organismo: string | null;
  direccion: string | null;
  comuna: string | null;
  region: string | null;
  items: Array<{ numero: number; producto: string; cantidad: number | null; unidad: string | null; categoria: string | null; detalle: string | null }>;
  plazos: PlazoLicitacion[];
  criterios: CriterioLicitacion[];
  documentos: DocumentosLicitacion;
  pago: string | null;
  garantias: string | null;
  subcontratacion: string | null;
  urlAdjuntos: string | null;
}

const MAX_FILAS = 300;
const SIN_DATO = /^(no hay informaci[oó]n|sin observaciones|-)$/i;

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', uuml: 'ü', ordm: 'º', deg: '°' };
const decodificar = (t: string) =>
  t
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTIDADES[n] ?? m);

/** Texto limpio de un fragmento HTML. */
const limpio = (html: string) =>
  decodificar(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

/** El texto del elemento con ese id, o null si no está o dice que no hay información. */
function campo(html: string, id: string): string | null {
  const m = new RegExp(`id="${id}"[^>]*>([\\s\\S]*?)</(?:span|div|td|a|textarea)>`).exec(html);
  const t = m ? limpio(m[1]!) : '';
  return t && !SIN_DATO.test(t) ? t : null;
}

/** Las filas de una grilla del portal: grvX_ctl02_…, grvX_ctl03_…, en orden. */
function filas(html: string, grilla: string, campos: string[]): Array<Record<string, string | null>> {
  const salida: Array<Record<string, string | null>> = [];
  // Se completan todas las columnas pedidas: una que falte queda en null.
  for (let n = 2; n < MAX_FILAS + 2; n++) {
    const fila = `${grilla}_ctl${String(n).padStart(2, '0')}_`;
    if (!html.includes(`id="${fila}`)) break;
    salida.push(Object.fromEntries(campos.map((c) => [c, campo(html, `${fila}${c}`)])) as Record<string, string | null>);
  }
  return salida;
}

/** Desfase de Chile continental en esa fecha, como «-03:00» (cambia con el horario de verano). */
function desfaseChile(fecha: Date): string {
  const nombre = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Santiago', timeZoneName: 'longOffset' })
    .formatToParts(fecha)
    .find((p) => p.type === 'timeZoneName')?.value;
  const m = /GMT([+-]\d{2}:\d{2})/.exec(nombre ?? '');
  return m ? m[1]! : '-04:00';
}

/** «AAAA-MM-DDTHH:mm:ss» en hora de Chile → ISO en UTC. */
export function horaChile(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(local);
  if (!m) return null;
  const sinZona = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? '00'}`;
  const aprox = new Date(`${sinZona}Z`);
  if (Number.isNaN(aprox.getTime())) return null;
  return new Date(`${sinZona}${desfaseChile(aprox)}`).toISOString();
}

/** «14-12-2026 15:30:00» (hora de Chile) → ISO. */
const fechaPortal = (t: string | null) => {
  const m = t && /^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?/.exec(t);
  return m ? horaChile(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:${m[6] ?? '00'}`) : null;
};

const numero = (t: string | null) => {
  if (!t) return null;
  const n = Number(t.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};

const PLAZOS: Array<[string, string]> = [
  ['Publicacion', 'Publicación'],
  ['Inicio', 'Inicio de preguntas'],
  ['Fin', 'Fin de preguntas'],
  ['PublicacionRespuestas', 'Respuestas a las preguntas'],
  ['VisitaTerreno', 'Visita a terreno'],
  ['Cierre', 'Cierre de ofertas'],
  ['ActoAperturaTecnica', 'Apertura técnica'],
  ['ActoAperturaEconomica', 'Apertura económica'],
  ['Adjudicacion', 'Adjudicación'],
  ['FirmaContrato', 'Firma del contrato'],
];

const sinGuion = (t: string) => t.replace(/^[-–•\d.)\s]+/, '').trim();
const textos = (lista: Array<Record<string, string | null>>, c: string) =>
  lista.map((f) => f[c] ?? null).filter((t): t is string => Boolean(t)).map((t) => sinGuion(t).slice(0, 300)).filter(Boolean).slice(0, 40);

/**
 * Lee la ficha pública de Mercado Público (DetailsAcquisition.aspx) por los id de sus campos.
 * Solo texto público: no se guardan nombres ni correos de funcionarios.
 */
export function leerFichaPortal(html: string): FichaPortal {
  const adjunto = /ViewAttachment\.aspx\?enc=([A-Za-z0-9%+/=]+)/.exec(html.replace(/&amp;/g, '&'))?.[1];
  const ponderacion = (t: string | null) => numero(t?.replace('%', '') ?? null);
  const plazoPago = [campo(html, 'lblFicha7Plazos'), campo(html, 'lblFicha7Opciones')].filter(Boolean).join(' · ');
  return {
    codigo: campo(html, 'lblNumLicitacion'),
    nombre: campo(html, 'lblFicha1Nombre') ?? campo(html, 'lblNombreLicitacion'),
    descripcion: campo(html, 'lblFicha1Descripcion'),
    estado: campo(html, 'lblFicha1Estado'),
    tipo: campo(html, 'lblFicha1Tipo'),
    organismo: campo(html, 'lblFicha2Razon') ?? campo(html, 'lblResponsable'),
    direccion: campo(html, 'lblFicha2Direccion'),
    comuna: campo(html, 'lblFicha2Comuna'),
    region: campo(html, 'lblFicha2Region'),
    items: filas(html, 'grvProducto', ['lblNumero', 'lblProducto', 'lblCantidad', 'lblUnidad', 'lblCategoria', 'lblDescripcion']).flatMap(
      (f, i) =>
        f.lblProducto
          ? [
              {
                numero: Number(f.lblNumero) || i + 1,
                producto: f.lblProducto.slice(0, 200),
                cantidad: numero(f.lblCantidad ?? null),
                unidad: f.lblUnidad ?? null,
                categoria: f.lblCategoria ?? null,
                detalle: f.lblDescripcion?.slice(0, 300) ?? null,
              },
            ]
          : [],
    ),
    plazos: PLAZOS.flatMap(([id, nombre]) => {
      const fecha = fechaPortal(campo(html, `lblFicha3${id}`));
      return fecha ? [{ nombre, fecha }] : [];
    }).sort((a, b) => a.fecha.localeCompare(b.fecha)),
    criterios: filas(html, 'grvCriterios', ['lblNombreCriterio', 'lblPonderacion']).flatMap((f) =>
      f.lblNombreCriterio ? [{ nombre: f.lblNombreCriterio.slice(0, 120), ponderacion: ponderacion(f.lblPonderacion ?? null) }] : [],
    ),
    documentos: {
      ...DOCUMENTOS_VACIOS,
      administrativos: textos(filas(html, 'grvAdministrativo', ['lblDescripcion']), 'lblDescripcion'),
      tecnicos: textos(filas(html, 'grvTecnico', ['lblDescripcion']), 'lblDescripcion'),
      economicos: textos(filas(html, 'grvEconomico', ['lblDescripcion']), 'lblDescripcion'),
      contratar: textos(filas(html, 'grvDocumentosJuridicos', ['lblDocumento']), 'lblDocumento'),
    },
    pago: plazoPago || null,
    garantias: campo(html, 'lblMensajeGarantia') && /no hay/i.test(campo(html, 'lblMensajeGarantia')!)
      ? null
      : textos(filas(html, 'grvGarantias', ['lblTipo', 'lblMonto']).map((f) => ({ t: [f.lblTipo, f.lblMonto].filter(Boolean).join(': ') })), 't').join(' · ') || null,
    subcontratacion: campo(html, 'lblFicha7Subcontratacion'),
    urlAdjuntos: adjunto ? `https://www.mercadopublico.cl/Procurement/Modules/Attachment/ViewAttachment.aspx?enc=${adjunto}` : null,
  };
}
