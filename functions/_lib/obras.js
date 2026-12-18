// Alta y reemplazo de obras (con sus capítulos) en una sola transacción de D1.

import { contarPalabras } from '../../public/js/formato.js';
import { ErrorHttp } from './http.js';
import { slugificar } from './validar.js';

function nuevoId() {
  const b = crypto.getRandomValues(new Uint8Array(5));
  return 'h_' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

async function slugLibre(db, base, idPropio = '') {
  const { results } = await db.prepare(
    "SELECT slug FROM historias WHERE (slug = ?1 OR slug LIKE ?1 || '-%') AND id <> ?2",
  ).bind(base, idPropio).all();
  const usados = new Set(results.map((r) => r.slug));
  if (!usados.has(base)) return base;
  for (let i = 2; ; i++) {
    const candidato = `${base.slice(0, 74)}-${i}`;
    if (!usados.has(candidato)) return candidato;
  }
}

async function slugOcupado(db, slug, idPropio = '') {
  return !!(await db.prepare('SELECT 1 FROM historias WHERE slug = ?1 AND id <> ?2').bind(slug, idPropio).first());
}

const errorSlug = () => new ErrorHttp(409, 'Ese slug ya lo usa otra obra. Elegí otro.');

function sentenciasCapitulos(db, id, capitulos) {
  return capitulos.map((c, i) => db.prepare(
    'INSERT INTO capitulos (historia_id, n, titulo, contenido, palabras) VALUES (?1, ?2, ?3, ?4, ?5)',
  ).bind(id, i + 1, c.titulo, c.contenido, contarPalabras(c.contenido)));
}

const totalPalabras = (capitulos) => capitulos.reduce((s, c) => s + contarPalabras(c.contenido), 0);

// Si dos pedidos chocan con el mismo slug, el UNIQUE de la tabla lo frena.
function esChoqueDeSlug(e) {
  return /UNIQUE/i.test(String(e && e.message)) && /slug/i.test(String(e && e.message));
}

export async function crearObra(db, obra) {
  let slug;
  if (obra.slug) {
    if (await slugOcupado(db, obra.slug)) throw errorSlug();
    slug = obra.slug;
  } else {
    slug = await slugLibre(db, slugificar(obra.titulo) || 'obra');
  }
  const id = nuevoId();
  const ahora = new Date().toISOString();
  const publicada = obra.estado === 'publicada' ? ahora : null;
  try {
    await db.batch([
      db.prepare(
        `INSERT INTO historias (id, slug, titulo, tipo, categoria, sinopsis, etiquetas, advertencia, color, estado,
           destacada, num_capitulos, palabras, creada, actualizada, publicada)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14, ?15)`,
      ).bind(id, slug, obra.titulo, obra.tipo, obra.categoria, obra.sinopsis, JSON.stringify(obra.etiquetas),
        obra.advertencia, obra.color, obra.estado, obra.destacada ? 1 : 0, obra.capitulos.length,
        totalPalabras(obra.capitulos), ahora, publicada),
      ...sentenciasCapitulos(db, id, obra.capitulos),
    ]);
  } catch (e) {
    if (esChoqueDeSlug(e)) throw errorSlug();
    throw e;
  }
  return id;
}

// Reemplaza datos y capítulos. El slug solo cambia si viene uno distinto,
// para no romper los links ya compartidos en Instagram.
export async function reemplazarObra(db, id, obra) {
  const actual = await db.prepare('SELECT slug, publicada FROM historias WHERE id = ?1').bind(id).first();
  if (!actual) throw new ErrorHttp(404, 'No encontramos esa obra.');
  let slug = actual.slug;
  if (obra.slug && obra.slug !== actual.slug) {
    if (await slugOcupado(db, obra.slug, id)) throw errorSlug();
    slug = obra.slug;
  }
  const ahora = new Date().toISOString();
  const publicada = actual.publicada || (obra.estado === 'publicada' ? ahora : null);
  try {
    await db.batch([
      db.prepare(
        `UPDATE historias SET slug = ?2, titulo = ?3, tipo = ?4, categoria = ?5, sinopsis = ?6, etiquetas = ?7,
           advertencia = ?8, color = ?9, estado = ?10, destacada = ?11, num_capitulos = ?12, palabras = ?13,
           actualizada = ?14, publicada = ?15
         WHERE id = ?1`,
      ).bind(id, slug, obra.titulo, obra.tipo, obra.categoria, obra.sinopsis, JSON.stringify(obra.etiquetas),
        obra.advertencia, obra.color, obra.estado, obra.destacada ? 1 : 0, obra.capitulos.length,
        totalPalabras(obra.capitulos), ahora, publicada),
      db.prepare('DELETE FROM capitulos WHERE historia_id = ?1').bind(id),
      ...sentenciasCapitulos(db, id, obra.capitulos),
    ]);
  } catch (e) {
    if (esChoqueDeSlug(e)) throw errorSlug();
    throw e;
  }
}
