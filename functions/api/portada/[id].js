// Imagen de portada. La URL lleva ?v=N y cambia con cada subida, por eso se puede cachear para siempre.

import { error, metodoNoPermitido } from '../../_lib/http.js';
import { haySesion } from '../../_lib/seguridad.js';
import { ES_ID } from '../../_lib/validar.js';

export async function onRequest({ request, env, params }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return metodoNoPermitido(['GET']);
  const id = String(params.id || '');
  if (!ES_ID.test(id)) return error(404, 'No encontramos esa imagen.');
  const fila = await env.DB.prepare(
    'SELECT p.mime, p.datos, h.estado FROM portadas p JOIN historias h ON h.id = p.historia_id WHERE p.historia_id = ?1',
  ).bind(id).first();
  // La portada de un borrador solo la ve Sara.
  if (!fila || (fila.estado !== 'publicada' && !(await haySesion(env, request)))) {
    return error(404, 'No encontramos esa imagen.');
  }
  const cuerpo = fila.datos instanceof ArrayBuffer ? fila.datos : new Uint8Array(fila.datos);
  return new Response(request.method === 'HEAD' ? null : cuerpo, {
    headers: {
      'Content-Type': fila.mime,
      'Cache-Control': fila.estado === 'publicada' ? 'public, max-age=31536000, immutable' : 'no-store',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}
