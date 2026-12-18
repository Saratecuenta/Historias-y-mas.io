// Guardia de /api/admin/*: sesión obligatoria (salvo login) y, en las rutas
// que modifican, Origin igual al del sitio.

import { error } from '../../_lib/http.js';
import { haySesion, origenValido } from '../../_lib/seguridad.js';

const METODOS_LECTURA = ['GET', 'HEAD', 'OPTIONS'];

export async function onRequest(context) {
  const { request, env } = context;
  const ruta = new URL(request.url).pathname.replace(/\/+$/, '');

  if (!METODOS_LECTURA.includes(request.method) && !origenValido(request)) {
    return error(403, 'Pedido rechazado: origen no permitido.');
  }
  // Login no puede pedir sesión; logout solo borra la cookie, aunque ya haya vencido.
  if (ruta === '/api/admin/login' || ruta === '/api/admin/logout') return context.next();

  if (!(await haySesion(env, request))) {
    return error(401, 'Tu sesión venció. Volvé a entrar.');
  }
  return context.next();
}
