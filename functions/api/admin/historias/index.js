// GET: todas las obras (también borradores) · POST: crea una obra.

import { detalle, listarResumenes, resumenPor } from '../../../_lib/db.js';
import { json, leerJson, metodoNoPermitido } from '../../../_lib/http.js';
import { crearObra } from '../../../_lib/obras.js';
import { validarObra } from '../../../_lib/validar.js';

export async function onRequest({ request, env }) {
  const db = env.DB;
  if (request.method === 'GET') {
    return json({ historias: await listarResumenes(db, { soloPublicadas: false }) });
  }
  if (request.method === 'POST') {
    const obra = validarObra(await leerJson(request));
    const id = await crearObra(db, obra);
    return json({ historia: await detalle(db, await resumenPor(db, 'id', id)) }, 201);
  }
  return metodoNoPermitido(['GET', 'POST']);
}
