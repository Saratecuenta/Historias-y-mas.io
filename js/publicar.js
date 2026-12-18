// SaraTeCuenta — de una obra guardada a los archivos públicos del sitio.
// El sitio es estático: no hay servidor que arme las páginas al vuelo, así que
// cada vez que se guarda una obra se generan acá sus archivos (capítulos,
// página con vista previa para compartir, índice de la biblioteca).
// Módulo puro (sin DOM ni red): lo usan el panel y los scripts de la compu.

import { contarPalabras, minutosDeLectura, textoPlano } from './formato.js';
import { IDS_TEMAS, IDS_TIPOS, temaPorId } from './temas.js';

export const ESTADOS = ['borrador', 'publicada'];
export const MAX_PORTADA = 700 * 1024;
const LARGO_SLUG = 80;
const MAX_CONTENIDO = 1_500_000;

export const ES_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ES_ID = /^h_[0-9a-f]{10}$/;
export const ES_COLOR = /^#[0-9a-f]{6}$/i;
export const ES_PORTADA = /^datos\/portadas\/h_[0-9a-f]{10}-\d{1,6}\.(webp|jpg|png)$/;

export class ErrorValidacion extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = 'ErrorValidacion';
    this.estado = 400;
  }
}
const mal = (mensaje) => { throw new ErrorValidacion(mensaje); };

/* ---------------------------------------------------------------
   Validación de lo que carga la autora
   --------------------------------------------------------------- */

// Saca caracteres de control (salvo salto de línea y tab) que no tienen sentido en un texto.
function limpiarTexto(s, multilinea) {
  const sinControl = s.replace(multilinea ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '');
  return multilinea ? sinControl.replace(/\r\n?/g, '\n') : sinControl.trim();
}

function texto(valor, nombre, { min = 0, max, multilinea = false } = {}) {
  if (valor === undefined || valor === null) valor = '';
  if (typeof valor !== 'string') mal(`El campo "${nombre}" tiene que ser texto.`);
  const limpio = limpiarTexto(valor, multilinea);
  if (limpio.length < min) mal(min === 1 ? `Falta el campo "${nombre}".` : `"${nombre}" es demasiado corto.`);
  if (limpio.length > max) mal(`"${nombre}" supera los ${max.toLocaleString('es-AR')} caracteres.`);
  return limpio;
}

function booleano(valor, nombre) {
  if (valor === undefined || valor === null) return false;
  if (typeof valor !== 'boolean') mal(`El campo "${nombre}" tiene que ser verdadero o falso.`);
  return valor;
}

export function slugificar(valor) {
  return String(valor)
    .normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/ñ/g, 'n')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, LARGO_SLUG)
    .replace(/-+$/g, '');
}

export function slugValido(s) {
  return typeof s === 'string' && s.length <= LARGO_SLUG && ES_SLUG.test(s);
}

// Primer slug libre a partir de `base` ("la-casa", "la-casa-2", …). `usados`: Set de slugs de OTRAS obras.
export function slugLibre(base, usados) {
  const limpio = slugValido(base) ? base : 'obra';
  if (!usados.has(limpio)) return limpio;
  for (let i = 2; ; i++) {
    const candidato = `${limpio.slice(0, LARGO_SLUG - 6)}-${i}`;
    if (!usados.has(candidato)) return candidato;
  }
}

export function nuevoId() {
  const b = crypto.getRandomValues(new Uint8Array(5));
  return 'h_' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function validarEstado(valor) {
  if (!ESTADOS.includes(valor)) mal('El estado tiene que ser "borrador" o "publicada".');
  return valor;
}

// Valida y normaliza lo que manda el editor. Devuelve
// { titulo, slug|null, tipo, categoria, sinopsis, etiquetas, advertencia, color, estado, destacada, capitulos }.
export function validarObra(cuerpo) {
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) mal('Los datos de la obra tienen un formato inválido.');
  const titulo = texto(cuerpo.titulo, 'titulo', { min: 1, max: 160 });

  let slug = null;
  if (cuerpo.slug !== undefined && cuerpo.slug !== null && cuerpo.slug !== '') {
    if (typeof cuerpo.slug !== 'string' || cuerpo.slug.length > 200) mal('El slug tiene un formato inválido.');
    slug = slugificar(cuerpo.slug);
    if (!slugValido(slug)) mal('El slug solo puede tener letras, números y guiones.');
  }

  if (!IDS_TIPOS.includes(cuerpo.tipo)) mal('Elegí un tipo de obra válido.');
  if (!IDS_TEMAS.includes(cuerpo.categoria)) mal('Elegí una temática válida.');

  const sinopsis = texto(cuerpo.sinopsis, 'sinopsis', { max: 600, multilinea: true }).trim();
  const advertencia = texto(cuerpo.advertencia, 'advertencia', { max: 200 });

  let etiquetas = cuerpo.etiquetas ?? [];
  if (!Array.isArray(etiquetas)) mal('Las etiquetas tienen que ser una lista.');
  if (etiquetas.length > 12) mal('Podés poner hasta 12 etiquetas.');
  const vistas = new Set();
  etiquetas = etiquetas.map((e) => texto(e, 'etiqueta', { max: 30 })).filter((e) => {
    const clave = e.toLowerCase();
    if (!e || vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });

  let color = cuerpo.color ?? null;
  if (color !== null) {
    if (typeof color !== 'string' || !ES_COLOR.test(color)) mal('El color tiene que tener el formato #rrggbb.');
    color = color.toLowerCase();
  }

  const estado = validarEstado(cuerpo.estado ?? 'borrador');
  const destacada = booleano(cuerpo.destacada, 'destacada');

  const entrada = cuerpo.capitulos;
  if (!Array.isArray(entrada) || entrada.length < 1) mal('La obra necesita al menos un capítulo.');
  if (entrada.length > 400) mal('Una obra puede tener hasta 400 capítulos.');
  const capitulos = entrada.map((c, i) => {
    if (!c || typeof c !== 'object' || Array.isArray(c)) mal(`El capítulo ${i + 1} tiene un formato inválido.`);
    const tituloCap = texto(c.titulo, `título del capítulo ${i + 1}`, { max: 160 });
    const contenido = texto(c.contenido, `contenido del capítulo ${i + 1}`, { max: MAX_CONTENIDO, multilinea: true });
    if (estado === 'publicada' && !contenido.trim()) mal(`El capítulo ${i + 1} está vacío: completalo o guardá la obra como borrador.`);
    return { titulo: tituloCap, contenido };
  });

  return { titulo, slug, tipo: cuerpo.tipo, categoria: cuerpo.categoria, sinopsis, etiquetas, advertencia, color, estado, destacada, capitulos };
}

// Tipo real de una imagen según sus primeros bytes (no se confía en la extensión).
export function tipoDeImagen(b) {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
    && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return { tipo: 'image/png', ext: 'png' };
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { tipo: 'image/jpeg', ext: 'jpg' };
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
    && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return { tipo: 'image/webp', ext: 'webp' };
  return null;
}

// Ruta pública de la portada de una obra para su versión `v` (la versión cambia
// con cada imagen nueva, así ningún caché muestra la anterior).
export const rutaPortada = (id, v, ext) => `datos/portadas/${id}-${v}.${ext}`;

/* ---------------------------------------------------------------
   De la obra completa ("maestro") a lo que se publica
   --------------------------------------------------------------- */

const palabrasDe = (capitulos) => capitulos.reduce((s, c) => s + contarPalabras(c.contenido), 0);

// Resumen para listados: el maestro sin el texto de los capítulos.
export function resumenDe(obra) {
  const palabras = palabrasDe(obra.capitulos || []);
  return {
    id: obra.id,
    slug: obra.slug,
    titulo: obra.titulo,
    tipo: obra.tipo,
    categoria: obra.categoria,
    sinopsis: obra.sinopsis || '',
    etiquetas: Array.isArray(obra.etiquetas) ? obra.etiquetas : [],
    advertencia: obra.advertencia || '',
    color: obra.color || null,
    estado: obra.estado,
    destacada: !!obra.destacada,
    portada: typeof obra.portada === 'string' && ES_PORTADA.test(obra.portada) ? obra.portada : null,
    numCapitulos: (obra.capitulos || []).length,
    palabras,
    minutos: minutosDeLectura(palabras),
    creada: obra.creada || null,
    actualizada: obra.actualizada || null,
    publicada: obra.publicada || null,
  };
}

// Detalle: resumen + índice de capítulos (sin el contenido).
export function detalleDe(obra) {
  return {
    ...resumenDe(obra),
    capitulos: (obra.capitulos || []).map((c, i) => {
      const palabras = contarPalabras(c.contenido);
      return { n: i + 1, titulo: c.titulo || '', palabras, minutos: minutosDeLectura(palabras) };
    }),
  };
}

// Carpetas públicas que pertenecen a una obra. Al guardar se borra lo que
// haya ahí y no esté en archivosDeObra() (capítulos quitados, obra despublicada).
export function carpetasDeObra(slug) {
  return [`datos/obras/${slug}/`, `historia/${slug}/`];
}

// Índice de la biblioteca: solo publicadas, destacadas primero y después las más nuevas.
export function indicePublico(resumenes) {
  const fecha = (h) => Date.parse(h.publicada || h.creada || '') || 0;
  const historias = resumenes
    .filter((h) => h && h.estado === 'publicada')
    .sort((a, b) => Number(!!b.destacada) - Number(!!a.destacada) || fecha(b) - fecha(a));
  return JSON.stringify({ historias }, null, 1) + '\n';
}

const atributo = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function descripcionDe(obra) {
  if (obra.sinopsis) return textoPlano(obra.sinopsis, 200);
  const inicio = String(obra.capitulos?.[0]?.contenido || '').slice(0, 1200);
  return textoPlano(inicio, 200) || temaPorId(obra.categoria).frase;
}

// Reemplaza una sola aparición; si la plantilla ya no tiene la etiqueta, corta:
// mejor un error al guardar que una página publicada a medio completar.
function reemplazar(html, patron, nuevo, nombre) {
  let hecho = false;
  const salida = html.replace(patron, (...partes) => { hecho = true; return nuevo(...partes); });
  if (!hecho) throw new Error(`La plantilla del lector no tiene "${nombre}".`);
  return salida;
}

// Arma historia/<slug>/index.html a partir de lector.html: tema y colores ya
// puestos (pinta bien desde el primer cuadro), metadatos para compartir y los
// datos de la obra dentro de la página.
export function paginaDeObra(plantilla, obra, urlSitio) {
  const detalle = detalleDe(obra);
  const tema = temaPorId(detalle.categoria);
  const base = String(urlSitio).replace(/\/*$/, '/');
  const canonica = `${base}historia/${detalle.slug}/`;
  const imagen = base + (detalle.portada || 'img/og.png');
  const desc = descripcionDe(obra);
  const meta = (selector) => new RegExp(`(<meta ${selector} content=")[^"]*(")`);
  const poner = (valor) => (_todo, antes, despues) => antes + atributo(valor) + despues;

  let html = String(plantilla);
  // La página queda dos carpetas adentro: las rutas internas suben dos niveles.
  html = html.replace(/\b(href|src)="([^"]*)"/g, (todo, attr, valor) => {
    if (/^([a-z][a-z0-9+.-]*:|\/\/|#|\?)/i.test(valor)) return todo;
    return `${attr}="../../${valor.replace(/^\.\//, '')}"`;
  });
  html = reemplazar(html, /<html\b[^>]*>/, () => {
    const color = detalle.color && ES_COLOR.test(detalle.color) ? ` style="--acento:${detalle.color}"` : '';
    return `<html lang="es" data-tema="${atributo(tema.id)}"${color}>`;
  }, '<html>');
  html = reemplazar(html, /<title>[^<]*<\/title>/, () => `<title>${atributo(detalle.titulo)} · SaraTeCuenta</title>`, '<title>');
  html = reemplazar(html, meta('name="description"'), poner(desc), 'description');
  html = reemplazar(html, meta('name="theme-color"'), poner(tema.fondo), 'theme-color');
  html = reemplazar(html, meta('property="og:title"'), poner(detalle.titulo), 'og:title');
  html = reemplazar(html, meta('property="og:description"'), poner(desc), 'og:description');
  html = reemplazar(html, meta('property="og:image"'), poner(imagen), 'og:image');
  html = reemplazar(html, meta('property="og:url"'), poner(canonica), 'og:url');
  html = reemplazar(html, meta('name="twitter:image"'), poner(imagen), 'twitter:image');
  html = reemplazar(html, /(<link rel="canonical" href=")[^"]*(")/, poner(canonica), 'canonical');
  // JSON dentro de <script>: sin "<" no se puede cerrar la etiqueta desde los datos.
  const datos = JSON.stringify({ historia: detalle }).split('<').join('\\u003c');
  html = reemplazar(html, /(<script id="datos-historia" type="application\/json">)[\s\S]*?(<\/script>)/,
    (_todo, antes, despues) => antes + datos + despues, 'datos-historia');
  return html;
}

// Archivos públicos de UNA obra: Map ruta → texto. Vacío si es un borrador.
// (La imagen de portada se guarda aparte, en datos/portadas/.)
export function archivosDeObra(obra, plantillaLector, urlSitio) {
  const archivos = new Map();
  if (obra.estado !== 'publicada') return archivos;
  if (!slugValido(obra.slug)) throw new Error('La obra no tiene un slug válido.');
  const [carpetaDatos, carpetaPagina] = carpetasDeObra(obra.slug);
  obra.capitulos.forEach((c, i) => {
    archivos.set(`${carpetaDatos}cap-${i + 1}.json`, JSON.stringify({ n: i + 1, titulo: c.titulo || '', contenido: c.contenido }) + '\n');
  });
  archivos.set(`${carpetaPagina}index.html`, paginaDeObra(plantillaLector, obra, urlSitio));
  return archivos;
}
