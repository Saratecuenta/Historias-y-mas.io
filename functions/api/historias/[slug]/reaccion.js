// Reacciones: una por visitante y obra. Topes por IP hasheada para que no se
// puedan inflar con un script que invente visitantes nuevos.

import { IDS_REACCIONES } from '../../../../public/js/temas.js';
import { reaccionesDe, sumarTope } from '../../../_lib/db.js';
import { error, json, leerJson, metodoNoPermitido } from '../../../_lib/http.js';
import { obraVisible } from '../../../_lib/publico.js';
import { hashIp } from '../../../_lib/seguridad.js';
import { ES_VISITANTE } from '../../../_lib/validar.js';

const CAMBIOS_POR_VENTANA = 60; // reacciones puestas/cambiadas/quitadas por IP
const VENTANA = 10 * 60; // segundos
const VISITANTES_POR_IP = 20; // visitantes distintos por IP y obra (datos móviles comparten IP)

async function miReaccion(db, historiaId, visitante) {
  if (!visitante) return null;
  const fila = await db.prepare('SELECT tipo FROM reacciones WHERE historia_id = ?1 AND visitante = ?2')
    .bind(historiaId, visitante).first();
  return fila ? fila.tipo : null;
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  const slug = String(params.slug || '');

  if (request.method === 'GET') {
    const url = new URL(request.url);
    const v = url.searchParams.get('visitante') || '';
    const visitante = ES_VISITANTE.test(v) ? v.toLowerCase() : null;
    const { resumen } = await obraVisible(env, request, slug);
    if (!resumen) return error(404, 'No encontramos esa historia.');
    return json({ reacciones: await reaccionesDe(db, resumen.id), mia: await miReaccion(db, resumen.id, visitante) });
  }

  if (request.method !== 'POST') return metodoNoPermitido(['GET', 'POST']);

  const cuerpo = await leerJson(request);
  if (typeof cuerpo.visitante !== 'string' || !ES_VISITANTE.test(cuerpo.visitante)) {
    return error(400, 'Falta el identificador de visitante.');
  }
  const visitante = cuerpo.visitante.toLowerCase();
  const tipo = cuerpo.tipo ?? null;
  if (tipo !== null && !IDS_REACCIONES.includes(tipo)) return error(400, 'Esa reacción no existe.');

  const { resumen } = await obraVisible(env, request, slug);
  if (!resumen || resumen.estado !== 'publicada') return error(404, 'No encontramos esa historia.');

  const ip = await hashIp(env, request);
  const tope = await sumarTope(db, `rg:${ip}`, VENTANA);
  if (tope.cuenta > CAMBIOS_POR_VENTANA) {
    return error(429, 'Demasiadas reacciones seguidas. Esperá un ratito.', { reintentarEn: tope.reintentarEn });
  }

  if (tipo === null) {
    await db.prepare('DELETE FROM reacciones WHERE historia_id = ?1 AND visitante = ?2').bind(resumen.id, visitante).run();
  } else {
    const previa = await miReaccion(db, resumen.id, visitante);
    if (previa === null) {
      const otros = await db.prepare('SELECT COUNT(*) AS cuenta FROM reacciones WHERE historia_id = ?1 AND ip_hash = ?2')
        .bind(resumen.id, ip).first();
      if (Number(otros.cuenta) >= VISITANTES_POR_IP) {
        return error(429, 'Ya hay muchas reacciones desde tu conexión para esta historia.', { reintentarEn: VENTANA });
      }
    }
    await db.prepare(
      `INSERT INTO reacciones (historia_id, visitante, tipo, ip_hash, fecha) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT (historia_id, visitante) DO UPDATE SET tipo = excluded.tipo, fecha = excluded.fecha`,
    ).bind(resumen.id, visitante, tipo, ip, new Date().toISOString()).run();
  }

  return json({ reacciones: await reaccionesDe(db, resumen.id), mia: tipo });
}
