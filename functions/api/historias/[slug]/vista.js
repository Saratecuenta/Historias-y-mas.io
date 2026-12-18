// Suma una vista. Con tope por IP (hasheada): siempre responde 204 para no
// darle pistas a quien intente inflar el contador, pero pasado el tope no suma.

import { sumarTope } from '../../../_lib/db.js';
import { metodoNoPermitido, sinContenido } from '../../../_lib/http.js';
import { obraVisible } from '../../../_lib/publico.js';
import { hashIp } from '../../../_lib/seguridad.js';

// Generoso por obra porque en datos móviles mucha gente comparte la misma IP.
const TOPE_POR_OBRA = 20; // por hora, misma IP y misma obra
const TOPE_GLOBAL = 300; // por hora, misma IP, todas las obras

export async function onRequest({ request, env, params }) {
  if (request.method !== 'POST') return metodoNoPermitido(['POST']);
  const { resumen, esAdmin } = await obraVisible(env, request, String(params.slug || ''));
  // Las visitas de Sara (o de un borrador) no cuentan.
  if (!resumen || esAdmin || resumen.estado !== 'publicada') return sinContenido();
  const db = env.DB;
  const ip = await hashIp(env, request);
  const global = await sumarTope(db, `vg:${ip}`, 3600);
  if (global.cuenta > TOPE_GLOBAL) return sinContenido();
  const obra = await sumarTope(db, `v:${ip}:${resumen.id}`, 3600);
  if (obra.cuenta > TOPE_POR_OBRA) return sinContenido();
  await db.prepare('UPDATE historias SET vistas = vistas + 1 WHERE id = ?1').bind(resumen.id).run();
  return sinContenido();
}
