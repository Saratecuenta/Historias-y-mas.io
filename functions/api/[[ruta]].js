// Cualquier ruta de la API que no exista responde JSON (y no la página 404 del sitio).
import { error } from '../_lib/http.js';

export function onRequest() {
  return error(404, 'Esa dirección de la API no existe.');
}
