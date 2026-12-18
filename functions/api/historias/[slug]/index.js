import { detalle } from '../../../_lib/db.js';
import { cacheLectura, error, json, metodoNoPermitido } from '../../../_lib/http.js';
import { obraVisible } from '../../../_lib/publico.js';

export async function onRequest({ request, env, params }) {
  if (request.method !== 'GET') return metodoNoPermitido(['GET']);
  const { resumen, esAdmin } = await obraVisible(env, request, String(params.slug || ''));
  if (!resumen) return error(404, 'No encontramos esa historia.');
  return json({ historia: await detalle(env.DB, resumen) }, 200, cacheLectura(esAdmin));
}
