// Respuestas HTTP comunes. Todas las respuestas de funciones pasan por
// conCabecerasSeguras() para no depender de que cada ruta se acuerde.

// Las mismas que public/_headers pone en los archivos estáticos. La política de
// contenido solo deja correr scripts del propio sitio (nada en línea) y prohíbe
// que la página se muestre dentro de un marco ajeno.
export const CABECERAS_SEGURAS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

export function conCabecerasSeguras(respuesta) {
  // Las respuestas de env.ASSETS.fetch() o fetch() traen cabeceras inmutables.
  const r = new Response(respuesta.body, respuesta);
  for (const [k, v] of Object.entries(CABECERAS_SEGURAS)) r.headers.set(k, v);
  return r;
}

export function json(datos, estado = 200, cabeceras = {}) {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cabeceras },
  });
}

export function error(estado, mensaje, extra = {}) {
  return json({ error: mensaje, ...extra }, estado);
}

export function sinContenido(cabeceras = {}) {
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', ...cabeceras } });
}

export function metodoNoPermitido(permitidos) {
  return json({ error: 'Método no permitido.' }, 405, { Allow: permitidos.join(', ') });
}

// Cache de lectura: con sesión de admin nunca se cachea (puede incluir borradores).
export function cacheLectura(esAdmin) {
  return esAdmin
    ? { 'Cache-Control': 'no-store', Vary: 'Cookie' }
    : { 'Cache-Control': 'public, max-age=30', Vary: 'Cookie' };
}

// Error controlado que el middleware convierte en respuesta JSON.
export class ErrorHttp extends Error {
  constructor(estado, mensaje, extra = {}) {
    super(mensaje);
    this.estado = estado;
    this.extra = extra;
  }
}

const MAX_JSON = 25 * 1024 * 1024;

// Lee el cuerpo JSON con tope de tamaño; siempre devuelve un objeto plano.
export async function leerJson(request) {
  const largo = Number(request.headers.get('Content-Length') || 0);
  if (largo > MAX_JSON) throw new ErrorHttp(413, 'El contenido es demasiado grande.');
  let texto;
  try {
    texto = await request.text();
  } catch {
    throw new ErrorHttp(400, 'No se pudo leer el pedido.');
  }
  if (texto.length > MAX_JSON) throw new ErrorHttp(413, 'El contenido es demasiado grande.');
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    throw new ErrorHttp(400, 'El pedido no es JSON válido.');
  }
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
    throw new ErrorHttp(400, 'El pedido tiene un formato inválido.');
  }
  return datos;
}

// Página 404 del sitio (asset /404). Si todavía no existe, una mínima.
export async function pagina404(env, request) {
  try {
    const r = await env.ASSETS.fetch(new URL('/404', request.url));
    const tipo = r.headers.get('Content-Type') || '';
    if (tipo.includes('text/html')) {
      return conCabecerasSeguras(new Response(r.body, {
        status: 404,
        headers: { 'Content-Type': tipo, 'Cache-Control': 'no-store' },
      }));
    }
  } catch { /* cae a la mínima */ }
  return conCabecerasSeguras(new Response(
    '<!doctype html><meta charset="utf-8"><title>No encontrado · SaraTeCuenta</title><p>Esta página no existe. <a href="/">Volver a SaraTeCuenta</a></p>',
    { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  ));
}
