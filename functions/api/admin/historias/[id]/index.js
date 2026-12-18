// Una obra del panel: leer con contenido, reemplazar, cambio rápido y borrar.

import { detalle, resumenPor } from '../../../../_lib/db.js';
import { error, json, leerJson, metodoNoPermitido, sinContenido } from '../../../../_lib/http.js';
import { reemplazarObra } from '../../../../_lib/obras.js';
import { ES_ID, validarDestacada, validarEstado, validarObra } from '../../../../_lib/validar.js';

const noEncontrada = () => error(404, 'No encontramos esa obra.');

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  const id = String(params.id || '');
  if (!ES_ID.test(id)) return noEncontrada();

  switch (request.method) {
    case 'GET': {
      const resumen = await resumenPor(db, 'id', id);
      if (!resumen) return noEncontrada();
      return json({ historia: await detalle(db, resumen, true) });
    }
    case 'PUT': {
      const obra = validarObra(await leerJson(request));
      await reemplazarObra(db, id, obra);
      return json({ historia: await detalle(db, await resumenPor(db, 'id', id)) });
    }
    case 'PATCH': {
      const cuerpo = await leerJson(request);
      const tieneEstado = cuerpo.estado !== undefined;
      const tieneDestacada = cuerpo.destacada !== undefined;
      if (!tieneEstado && !tieneDestacada) return error(400, 'No hay nada para cambiar.');
      const estado = tieneEstado ? validarEstado(cuerpo.estado) : null;
      const destacada = tieneDestacada ? (validarDestacada(cuerpo.destacada) ? 1 : 0) : null;
      const ahora = new Date().toISOString();
      // COALESCE deja igual lo que no vino; publicada se fija una sola vez.
      const r = await db.prepare(
        `UPDATE historias SET
           estado = COALESCE(?2, estado),
           destacada = COALESCE(?3, destacada),
           publicada = CASE WHEN publicada IS NULL AND COALESCE(?2, estado) = 'publicada' THEN ?4 ELSE publicada END,
           actualizada = ?4
         WHERE id = ?1`,
      ).bind(id, estado, destacada, ahora).run();
      if (!r.meta.changes) return noEncontrada();
      return json({ historia: await resumenPor(db, 'id', id) });
    }
    case 'DELETE': {
      const r = await db.batch([
        db.prepare('DELETE FROM reacciones WHERE historia_id = ?1').bind(id),
        db.prepare('DELETE FROM capitulos WHERE historia_id = ?1').bind(id),
        db.prepare('DELETE FROM portadas WHERE historia_id = ?1').bind(id),
        db.prepare('DELETE FROM topes WHERE clave LIKE ?1').bind(`%:${id}`),
        db.prepare('DELETE FROM historias WHERE id = ?1').bind(id),
      ]);
      if (!r[4].meta.changes) return noEncontrada();
      return sinContenido();
    }
    default:
      return metodoNoPermitido(['GET', 'PUT', 'PATCH', 'DELETE']);
  }
}
