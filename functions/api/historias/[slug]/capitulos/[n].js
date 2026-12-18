import { cacheLectura, error, json, metodoNoPermitido } from '../../../../_lib/http.js';
import { obraVisible } from '../../../../_lib/publico.js';

export async function onRequest({ request, env, params }) {
  if (request.method !== 'GET') return metodoNoPermitido(['GET']);
  const n = String(params.n || '');
  if (!/^[1-9]\d{0,2}$/.test(n)) return error(404, 'No encontramos ese capítulo.');
  const { resumen, esAdmin } = await obraVisible(env, request, String(params.slug || ''));
  if (!resumen) return error(404, 'No encontramos esa historia.');
  const cap = await env.DB.prepare('SELECT n, titulo, contenido FROM capitulos WHERE historia_id = ?1 AND n = ?2')
    .bind(resumen.id, Number(n)).first();
  if (!cap) return error(404, 'No encontramos ese capítulo.');
  return json({ n: Number(cap.n), titulo: cap.titulo, contenido: cap.contenido }, 200, cacheLectura(esAdmin));
}
