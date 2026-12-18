// Esquema de D1 y consultas de obras. El esquema se crea solo la primera vez
// que una instancia atiende un pedido, así no hace falta un paso de migración.

import { IDS_REACCIONES } from '../../public/js/temas.js';
import { minutosDeLectura } from '../../public/js/formato.js';

const ESQUEMA = [
  `CREATE TABLE IF NOT EXISTS historias (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    titulo TEXT NOT NULL,
    tipo TEXT NOT NULL,
    categoria TEXT NOT NULL,
    sinopsis TEXT NOT NULL DEFAULT '',
    etiquetas TEXT NOT NULL DEFAULT '[]',
    advertencia TEXT NOT NULL DEFAULT '',
    color TEXT,
    estado TEXT NOT NULL DEFAULT 'borrador',
    destacada INTEGER NOT NULL DEFAULT 0,
    con_portada INTEGER NOT NULL DEFAULT 0,
    portada_v INTEGER NOT NULL DEFAULT 0,
    num_capitulos INTEGER NOT NULL DEFAULT 0,
    palabras INTEGER NOT NULL DEFAULT 0,
    vistas INTEGER NOT NULL DEFAULT 0,
    creada TEXT NOT NULL,
    actualizada TEXT NOT NULL,
    publicada TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS historias_publicas ON historias (estado, destacada, publicada)`,
  `CREATE TABLE IF NOT EXISTS capitulos (
    historia_id TEXT NOT NULL,
    n INTEGER NOT NULL,
    titulo TEXT NOT NULL DEFAULT '',
    contenido TEXT NOT NULL DEFAULT '',
    palabras INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (historia_id, n)
  )`,
  `CREATE TABLE IF NOT EXISTS portadas (
    historia_id TEXT PRIMARY KEY,
    mime TEXT NOT NULL,
    datos BLOB NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS reacciones (
    historia_id TEXT NOT NULL,
    visitante TEXT NOT NULL,
    tipo TEXT NOT NULL,
    ip_hash TEXT NOT NULL,
    fecha TEXT NOT NULL,
    PRIMARY KEY (historia_id, visitante)
  )`,
  `CREATE INDEX IF NOT EXISTS reacciones_ip ON reacciones (historia_id, ip_hash)`,
  `CREATE TABLE IF NOT EXISTS intentos_login (
    ip_hash TEXT NOT NULL,
    fecha INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS intentos_login_ip ON intentos_login (ip_hash, fecha)`,
  // Contadores con ventana de tiempo para los topes por IP (vistas, reacciones).
  `CREATE TABLE IF NOT EXISTS topes (
    clave TEXT PRIMARY KEY,
    cuenta INTEGER NOT NULL,
    vence INTEGER NOT NULL
  )`,
];

let esquemaListo = null;

export function asegurarEsquema(db) {
  if (!esquemaListo) {
    esquemaListo = db.batch(ESQUEMA.map((sql) => db.prepare(sql))).catch((e) => {
      esquemaListo = null; // reintenta en el próximo pedido
      throw e;
    });
  }
  return esquemaListo;
}

// Suma de reacciones por obra en una sola subconsulta agrupada (sin N consultas).
const SUMAS_REACCIONES = IDS_REACCIONES.map((r) => `SUM(tipo = '${r}') AS r_${r}`).join(', ');
const COLUMNAS_REACCIONES = IDS_REACCIONES.map((r) => `COALESCE(rx.r_${r}, 0) AS r_${r}`).join(', ');

const SELECT_RESUMEN = `SELECT h.*, ${COLUMNAS_REACCIONES}
  FROM historias h
  LEFT JOIN (SELECT historia_id, ${SUMAS_REACCIONES} FROM reacciones GROUP BY historia_id) rx
    ON rx.historia_id = h.id`;

export function aResumen(fila) {
  const reacciones = {};
  for (const r of IDS_REACCIONES) reacciones[r] = Number(fila[`r_${r}`] || 0);
  let etiquetas = [];
  try { etiquetas = JSON.parse(fila.etiquetas); } catch { /* queda vacío */ }
  return {
    id: fila.id,
    slug: fila.slug,
    titulo: fila.titulo,
    tipo: fila.tipo,
    categoria: fila.categoria,
    sinopsis: fila.sinopsis,
    etiquetas: Array.isArray(etiquetas) ? etiquetas : [],
    advertencia: fila.advertencia,
    color: fila.color || null,
    estado: fila.estado,
    destacada: !!fila.destacada,
    portada: fila.con_portada ? `/api/portada/${fila.id}?v=${fila.portada_v}` : null,
    numCapitulos: Number(fila.num_capitulos),
    palabras: Number(fila.palabras),
    minutos: minutosDeLectura(fila.palabras),
    vistas: Number(fila.vistas),
    reacciones,
    creada: fila.creada,
    actualizada: fila.actualizada,
    publicada: fila.publicada || null,
  };
}

// Orden público: publicadas primero, destacadas arriba, más nuevas antes
// (los borradores solo aparecen con sesión, al final). Orden del panel: última edición.
export async function listarResumenes(db, { soloPublicadas, ordenPublico = soloPublicadas }) {
  const filtro = soloPublicadas ? "WHERE h.estado = 'publicada'" : '';
  const orden = ordenPublico
    ? "ORDER BY (h.estado = 'publicada') DESC, h.destacada DESC, h.publicada DESC, h.actualizada DESC"
    : 'ORDER BY h.actualizada DESC';
  const sql = `${SELECT_RESUMEN} ${filtro} ${orden}`;
  const { results } = await db.prepare(sql).all();
  return results.map(aResumen);
}

export async function resumenPor(db, campo, valor) {
  const col = campo === 'slug' ? 'h.slug' : 'h.id';
  const fila = await db.prepare(`${SELECT_RESUMEN} WHERE ${col} = ?1`).bind(valor).first();
  return fila ? aResumen(fila) : null;
}

// Detalle = resumen + lista de capítulos. Con conContenido, incluye el texto (panel).
export async function detalle(db, resumen, conContenido = false) {
  const columnas = conContenido ? 'n, titulo, contenido, palabras' : 'n, titulo, palabras';
  const { results } = await db.prepare(`SELECT ${columnas} FROM capitulos WHERE historia_id = ?1 ORDER BY n`)
    .bind(resumen.id).all();
  const capitulos = results.map((c) => {
    const cap = { n: Number(c.n), titulo: c.titulo };
    if (conContenido) cap.contenido = c.contenido;
    cap.palabras = Number(c.palabras);
    cap.minutos = minutosDeLectura(c.palabras);
    return cap;
  });
  return { ...resumen, capitulos };
}

export async function reaccionesDe(db, historiaId) {
  const fila = await db.prepare(`SELECT ${SUMAS_REACCIONES} FROM reacciones WHERE historia_id = ?1`).bind(historiaId).first();
  const reacciones = {};
  for (const r of IDS_REACCIONES) reacciones[r] = Number(fila?.[`r_${r}`] || 0);
  return reacciones;
}

// Suma 1 al contador `clave` dentro de una ventana de `segundos` y devuelve
// la cuenta actual y cuándo vence. Un solo UPSERT atómico.
export async function sumarTope(db, clave, segundos) {
  const ahora = Math.floor(Date.now() / 1000);
  const fila = await db.prepare(
    `INSERT INTO topes (clave, cuenta, vence) VALUES (?1, 1, ?2)
     ON CONFLICT (clave) DO UPDATE SET
       cuenta = CASE WHEN topes.vence <= ?3 THEN 1 ELSE topes.cuenta + 1 END,
       vence = CASE WHEN topes.vence <= ?3 THEN ?2 ELSE topes.vence END
     RETURNING cuenta, vence`,
  ).bind(clave, ahora + segundos, ahora).first();
  // De vez en cuando se barren los vencidos para que la tabla no crezca sin fin.
  if (Math.random() < 0.02) {
    await db.prepare('DELETE FROM topes WHERE vence <= ?1').bind(ahora).run();
  }
  return { cuenta: Number(fila.cuenta), reintentarEn: Math.max(1, Number(fila.vence) - ahora) };
}
