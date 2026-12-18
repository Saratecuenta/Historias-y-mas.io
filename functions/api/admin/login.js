// Login del panel: máximo 5 intentos fallidos por IP cada 15 minutos.

import { error, json, leerJson, metodoNoPermitido } from '../../_lib/http.js';
import { crearCookieSesion, hashIp, verificarCredenciales } from '../../_lib/seguridad.js';

const VENTANA = 15 * 60; // segundos
const MAX_FALLIDOS = 5;

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return metodoNoPermitido(['POST']);
  const db = env.DB;
  const ip = await hashIp(env, request);
  const ahora = Math.floor(Date.now() / 1000);

  const previos = await db.prepare(
    'SELECT COUNT(*) AS cuenta, MIN(fecha) AS primero FROM intentos_login WHERE ip_hash = ?1 AND fecha > ?2',
  ).bind(ip, ahora - VENTANA).first();
  if (Number(previos.cuenta) >= MAX_FALLIDOS) {
    const reintentarEn = Math.max(1, Number(previos.primero) + VENTANA - ahora);
    return error(429, `Demasiados intentos. Probá de nuevo en ${Math.ceil(reintentarEn / 60)} minutos.`, { reintentarEn });
  }

  const cuerpo = await leerJson(request);
  const usuario = typeof cuerpo.usuario === 'string' ? cuerpo.usuario.trim().slice(0, 100) : '';
  const clave = typeof cuerpo.clave === 'string' ? cuerpo.clave.slice(0, 200) : '';

  if (!env.ADMIN_USER || !env.ADMIN_PASS_HASH || !env.SESSION_SECRET) {
    console.error('Faltan ADMIN_USER, ADMIN_PASS_HASH o SESSION_SECRET');
    return error(500, 'El panel no está configurado todavía.');
  }

  const ok = usuario !== '' && clave !== '' && (await verificarCredenciales(env, usuario, clave));
  if (!ok) {
    await db.batch([
      db.prepare('INSERT INTO intentos_login (ip_hash, fecha) VALUES (?1, ?2)').bind(ip, ahora),
      // Limpieza de intentos viejos de cualquier IP.
      db.prepare('DELETE FROM intentos_login WHERE fecha <= ?1').bind(ahora - VENTANA),
    ]);
    return error(401, 'Usuario o contraseña incorrectos.');
  }

  await db.prepare('DELETE FROM intentos_login WHERE ip_hash = ?1').bind(ip).run();
  return json({ ok: true, usuario: env.ADMIN_USER }, 200, { 'Set-Cookie': await crearCookieSesion(env, request) });
}
