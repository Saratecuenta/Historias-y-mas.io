// Corre antes de toda la API: crea el esquema si hace falta, convierte los
// errores en JSON sin detalles internos y pone las cabeceras de seguridad.

import { asegurarEsquema } from '../_lib/db.js';
import { conCabecerasSeguras, error, ErrorHttp } from '../_lib/http.js';

export async function onRequest(context) {
  let respuesta;
  try {
    await asegurarEsquema(context.env.DB);
    respuesta = await context.next();
  } catch (e) {
    if (e instanceof ErrorHttp) {
      respuesta = error(e.estado, e.message, e.extra);
    } else {
      // El detalle queda en el log de Cloudflare, nunca en la respuesta.
      console.error('Error en la API:', e && e.stack ? e.stack : e);
      respuesta = error(500, 'Algo salió mal. Probá de nuevo en un rato.');
    }
  }
  return conCabecerasSeguras(respuesta);
}
