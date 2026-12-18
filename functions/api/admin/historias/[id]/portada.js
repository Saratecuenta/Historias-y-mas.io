// Subir o quitar la portada. Se verifica el tipo declarado Y los bytes
// mágicos del archivo, así no se puede colar otra cosa con un Content-Type falso.

import { error, json, metodoNoPermitido, sinContenido } from '../../../../_lib/http.js';
import { ES_ID } from '../../../../_lib/validar.js';

const MAX_BYTES = 700 * 1024;

function tipoReal(b) {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
    && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
    && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  const id = String(params.id || '');
  if (!ES_ID.test(id)) return error(404, 'No encontramos esa obra.');

  if (request.method === 'PUT') {
    const existe = await db.prepare('SELECT 1 FROM historias WHERE id = ?1').bind(id).first();
    if (!existe) return error(404, 'No encontramos esa obra.');

    const declarado = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (!['image/webp', 'image/jpeg', 'image/png'].includes(declarado)) {
      return error(415, 'La portada tiene que ser una imagen WEBP, JPG o PNG.');
    }
    if (Number(request.headers.get('Content-Length') || 0) > MAX_BYTES) {
      return error(413, 'La imagen pesa más de 700 KB. Achicala un poco.');
    }
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > MAX_BYTES) return error(413, 'La imagen pesa más de 700 KB. Achicala un poco.');
    if (bytes.length === 0) return error(400, 'No llegó ninguna imagen.');
    if (tipoReal(bytes) !== declarado) return error(415, 'El archivo no es una imagen válida del tipo indicado.');

    // portada_v solo crece: así la URL cambia y el caché inmutable nunca sirve una imagen vieja.
    const r = await db.batch([
      db.prepare(
        `INSERT INTO portadas (historia_id, mime, datos) VALUES (?1, ?2, ?3)
         ON CONFLICT (historia_id) DO UPDATE SET mime = excluded.mime, datos = excluded.datos`,
      ).bind(id, declarado, bytes.buffer),
      db.prepare(
        'UPDATE historias SET con_portada = 1, portada_v = portada_v + 1, actualizada = ?2 WHERE id = ?1 RETURNING portada_v',
      ).bind(id, new Date().toISOString()),
    ]);
    const v = r[1].results[0].portada_v;
    return json({ portada: `/api/portada/${id}?v=${v}` });
  }

  if (request.method === 'DELETE') {
    const r = await db.batch([
      db.prepare('DELETE FROM portadas WHERE historia_id = ?1').bind(id),
      db.prepare('UPDATE historias SET con_portada = 0, actualizada = ?2 WHERE id = ?1').bind(id, new Date().toISOString()),
    ]);
    if (!r[1].meta.changes) return error(404, 'No encontramos esa obra.');
    return sinContenido();
  }

  return metodoNoPermitido(['PUT', 'DELETE']);
}
