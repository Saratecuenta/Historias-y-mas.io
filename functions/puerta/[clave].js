// /puerta/<clave>: la única entrada al panel. Con la palabra secreta correcta
// devuelve el HTML del panel; con cualquier otra, el 404 de siempre (no da pistas).

import { conCabecerasSeguras, pagina404 } from '../_lib/http.js';
import { igualesTiempoConstante } from '../_lib/seguridad.js';

const CARPETA_PANEL = '/panel-k7x2m9qd/';

// El panel se sirve desde /puerta/…: una ruta relativa ("panel.css") se
// resolvería mal, así que se pasa a absoluta dentro de la carpeta del panel.
function absoluta(valor) {
  if (!valor || /^([a-z][a-z0-9+.-]*:|\/|#|\?)/i.test(valor)) return null;
  return CARPETA_PANEL + valor.replace(/^\.\//, '');
}

const reescribir = (atributo) => ({
  element(el) {
    const nueva = absoluta(el.getAttribute(atributo));
    if (nueva) el.setAttribute(atributo, nueva);
  },
});

export async function onRequest({ request, env, params }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return pagina404(env, request);
  const clave = String(params.clave || '');
  const secreta = String(env.ADMIN_PATH || '');
  if (!secreta || !igualesTiempoConstante(clave, secreta)) return pagina404(env, request);

  const panel = await env.ASSETS.fetch(new URL(CARPETA_PANEL, request.url));
  if (!panel.ok || !(panel.headers.get('Content-Type') || '').includes('text/html')) return pagina404(env, request);

  const html = new HTMLRewriter()
    .on('link[href]', reescribir('href'))
    .on('script[src]', reescribir('src'))
    .on('img[src]', reescribir('src'))
    .transform(panel);

  return conCabecerasSeguras(new Response(request.method === 'HEAD' ? null : html.body, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  }));
}
