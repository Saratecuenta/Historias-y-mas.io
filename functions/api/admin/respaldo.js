// Respaldo descargable: todas las obras con sus capítulos (sin imágenes).

import { listarResumenes } from '../../_lib/db.js';
import { json, metodoNoPermitido } from '../../_lib/http.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return metodoNoPermitido(['GET']);
  const db = env.DB;
  const historias = await listarResumenes(db, { soloPublicadas: false });
  const { results } = await db.prepare(
    'SELECT historia_id, n, titulo, contenido FROM capitulos ORDER BY historia_id, n',
  ).all();
  const porObra = new Map();
  for (const c of results) {
    if (!porObra.has(c.historia_id)) porObra.set(c.historia_id, []);
    porObra.get(c.historia_id).push({ n: Number(c.n), titulo: c.titulo, contenido: c.contenido });
  }
  const ahora = new Date().toISOString();
  const datos = {
    sitio: 'SaraTeCuenta',
    version: 1,
    exportado: ahora,
    historias: historias.map((h) => ({ ...h, capitulos: porObra.get(h.id) || [] })),
  };
  return json(datos, 200, {
    'Content-Disposition': `attachment; filename="saratecuenta-respaldo-${ahora.slice(0, 10)}.json"`,
  });
}
