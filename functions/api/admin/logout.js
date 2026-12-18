import { metodoNoPermitido, sinContenido } from '../../_lib/http.js';
import { borrarCookieSesion } from '../../_lib/seguridad.js';

export async function onRequest({ request }) {
  if (request.method !== 'POST') return metodoNoPermitido(['POST']);
  return sinContenido({ 'Set-Cookie': borrarCookieSesion(request) });
}
