// /historia/<slug>: toma el lector estático y le completa tema, metadatos
// para compartir (Instagram, WhatsApp) y los datos de la obra, así el lector
// arranca pintado con los colores correctos y los links muestran la portada.

import { textoPlano } from '../../public/js/formato.js';
import { temaPorId } from '../../public/js/temas.js';
import { asegurarEsquema, detalle } from '../_lib/db.js';
import { conCabecerasSeguras, pagina404 } from '../_lib/http.js';
import { obraVisible } from '../_lib/publico.js';

function paginaError() {
  return conCabecerasSeguras(new Response(
    '<!doctype html><meta charset="utf-8"><title>SaraTeCuenta</title><p>No pudimos abrir esta historia. Probá de nuevo en un rato. <a href="/">Volver</a></p>',
    { status: 500, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  ));
}

async function descripcion(db, resumen, tema) {
  if (resumen.sinopsis) return textoPlano(resumen.sinopsis, 200);
  // Sin sinopsis: el comienzo del primer capítulo.
  const cap = await db.prepare('SELECT substr(contenido, 1, 1200) AS inicio FROM capitulos WHERE historia_id = ?1 AND n = 1')
    .bind(resumen.id).first();
  return (cap && textoPlano(cap.inicio, 200)) || tema.frase;
}

export async function onRequest({ request, env, params }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return conCabecerasSeguras(new Response('Método no permitido.', { status: 405, headers: { Allow: 'GET' } }));
  }
  try {
    const db = env.DB;
    await asegurarEsquema(db);
    const { resumen, esAdmin } = await obraVisible(env, request, String(params.slug || ''));
    if (!resumen) return pagina404(env, request);

    const lector = await env.ASSETS.fetch(new URL('/lector', request.url));
    if (!lector.ok) {
      console.error('No se encontró el asset /lector:', lector.status);
      return paginaError();
    }

    const historia = await detalle(db, resumen);
    const tema = temaPorId(historia.categoria);
    // Detrás de un túnel de Cloudflare (COMPARTIR.bat) el pedido llega por http
    // aunque el visitante esté en https: para que las vistas previas de WhatsApp
    // e Instagram apunten bien, se respeta el protocolo que informa el proxy.
    const urlPedido = new URL(request.url);
    const viaHttps = urlPedido.hostname !== 'localhost' && (request.headers.get('X-Forwarded-Proto') || '').split(',')[0].trim() === 'https';
    const origen = viaHttps ? `https://${urlPedido.host}` : urlPedido.origin;
    const canonica = `${origen}/historia/${historia.slug}`;
    const imagen = historia.portada ? origen + historia.portada : `${origen}/img/og.png`;
    const titulo = `${historia.titulo} · SaraTeCuenta`;
    const desc = await descripcion(db, historia, tema);
    // JSON dentro de <script>: sin "<" no se puede cerrar la etiqueta desde los datos.
    const datos = JSON.stringify({ historia }).split('<').join(String.fromCharCode(92) + 'u003c');

    // setAttribute de HTMLRewriter solo escapa las comillas: el resto lo escapamos
    // acá para que un "&amp;" escrito por Sara se vea tal cual y no haya < > sueltos.
    const atributo = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const contenido = (valor) => ({ element(el) { el.setAttribute('content', atributo(valor)); } });

    const reescrita = new HTMLRewriter()
      .on('html', {
        element(el) {
          el.setAttribute('data-tema', historia.categoria);
          if (historia.color) {
            const previo = (el.getAttribute('style') || '').trim().replace(/;?$/, '');
            el.setAttribute('style', `${previo ? previo + '; ' : ''}--acento:${historia.color}`);
          }
        },
      })
      .on('title', { element(el) { el.setInnerContent(titulo); } })
      .on('meta[name="description"]', contenido(desc))
      .on('meta[name="theme-color"]', contenido(tema.fondo))
      .on('meta[property="og:title"]', contenido(historia.titulo))
      .on('meta[property="og:description"]', contenido(desc))
      .on('meta[property="og:image"]', contenido(imagen))
      .on('meta[property="og:url"]', contenido(canonica))
      .on('meta[name="twitter:image"]', contenido(imagen))
      .on('link[rel="canonical"]', { element(el) { el.setAttribute('href', atributo(canonica)); } })
      .on('script#datos-historia', { element(el) { el.setInnerContent(datos, { html: true }); } })
      .transform(lector);

    const respuesta = new Response(request.method === 'HEAD' ? null : reescrita.body, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': esAdmin ? 'no-store' : 'public, max-age=30',
        Vary: 'Cookie',
      },
    });
    // Un borrador en vista previa no tiene que terminar indexado.
    if (historia.estado !== 'publicada') respuesta.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return conCabecerasSeguras(respuesta);
  } catch (e) {
    console.error('Error en /historia:', e && e.stack ? e.stack : e);
    return paginaError();
  }
}
