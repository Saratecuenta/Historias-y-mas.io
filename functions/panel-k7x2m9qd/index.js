// La carpeta del panel es de archivos estáticos, pero su página solo se entrega
// por /puerta/<clave>: quien pruebe la carpeta directo recibe el 404 de siempre.
// (/puerta la lee con env.ASSETS.fetch, que no pasa por esta función.)

import { pagina404 } from '../_lib/http.js';

export function onRequest({ env, request }) {
  return pagina404(env, request);
}
