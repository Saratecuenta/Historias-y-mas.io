// Búsqueda de obras para lectores: sin sesión solo existen las publicadas;
// con sesión de admin también los borradores (vista previa).

import { resumenPor } from './db.js';
import { haySesion } from './seguridad.js';
import { slugValido } from './validar.js';

export async function obraVisible(env, request, slug) {
  const esAdmin = await haySesion(env, request);
  if (!slugValido(slug)) return { resumen: null, esAdmin };
  const resumen = await resumenPor(env.DB, 'slug', slug);
  if (!resumen || (resumen.estado !== 'publicada' && !esAdmin)) return { resumen: null, esAdmin };
  return { resumen, esAdmin };
}
