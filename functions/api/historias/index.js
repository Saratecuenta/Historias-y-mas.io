// Biblioteca pública: solo publicadas, destacadas primero.
// Con sesión de admin también trae los borradores (al final), como dice el contrato
// para todas las rutas de lectura, y sin caché.

import { listarResumenes } from '../../_lib/db.js';
import { cacheLectura, json, metodoNoPermitido } from '../../_lib/http.js';
import { haySesion } from '../../_lib/seguridad.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return metodoNoPermitido(['GET']);
  const esAdmin = await haySesion(env, request);
  const historias = await listarResumenes(env.DB, { soloPublicadas: !esAdmin, ordenPublico: true });
  return json({ historias }, 200, cacheLectura(esAdmin));
}
