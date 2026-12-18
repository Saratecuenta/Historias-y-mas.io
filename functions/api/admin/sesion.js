// El middleware de admin ya verificó la cookie: si llega acá, la sesión es válida.
import { json, metodoNoPermitido } from '../../_lib/http.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return metodoNoPermitido(['GET']);
  return json({ ok: true, usuario: env.ADMIN_USER });
}
