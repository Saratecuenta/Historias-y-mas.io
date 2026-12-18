// SaraTeCuenta — acceso a datos del sitio público.
// Junta lo que comparten la biblioteca y el lector: lectura de los datos publicados,
// almacenamiento local (que el navegador de Instagram a veces bloquea,
// por eso todo va con try/catch) y la tarjeta de obra, que se arma igual
// en los dos lados.

import { urlDe, urlHistoria } from './config.js';
import { IDS_REACCIONES, temaPorId, tipoPorId } from './temas.js';

/* ---------------------------------------------------------------
   Red
   --------------------------------------------------------------- */

export class ErrorApi extends Error {
  constructor(mensaje, estado = 0) {
    super(mensaje);
    this.estado = estado;
  }
}

// El sitio es estático: los datos son archivos JSON publicados junto a las
// páginas. "no-cache" hace que el navegador pregunte si cambiaron, así una
// obra recién publicada aparece sin esperar a que venza el caché.
async function pedir(ruta, { espera = 15000 } = {}) {
  // Con datos móviles flojos un fetch puede quedar colgado: mejor cortar y
  // ofrecer "reintentar" que dejar al lector mirando un esqueleto eterno.
  const control = typeof AbortController === 'function' ? new AbortController() : null;
  const reloj = control ? setTimeout(() => control.abort(), espera) : 0;
  let respuesta;
  try {
    respuesta = await fetch(urlDe(ruta), { cache: 'no-cache', signal: control ? control.signal : undefined });
  } catch {
    throw new ErrorApi('No pudimos conectarnos. Revisá tu conexión y probá de nuevo.', 0);
  } finally {
    clearTimeout(reloj);
  }
  if (respuesta.status === 404) throw new ErrorApi('No encontramos eso. Puede que ya no esté publicado.', 404);
  if (!respuesta.ok) throw new ErrorApi('Algo falló al traer las historias. Probá de nuevo en un rato.', respuesta.status);
  try {
    return await respuesta.json();
  } catch {
    throw new ErrorApi('La respuesta llegó incompleta. Probá de nuevo.', respuesta.status);
  }
}

export async function listarHistorias() {
  let datos;
  try {
    datos = await pedir('datos/historias.json');
  } catch (error) {
    // Sin el archivo todavía no se publicó nada: biblioteca vacía, no un error.
    if (error.estado === 404) return [];
    throw error;
  }
  return Array.isArray(datos.historias) ? datos.historias : [];
}

const ES_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export async function obtenerCapitulo(slug, n) {
  const num = Number(n);
  if (!ES_SLUG.test(String(slug)) || !Number.isInteger(num) || num < 1) throw new ErrorApi('No encontramos ese capítulo.', 404);
  return pedir(`datos/obras/${slug}/cap-${num}.json`);
}

/* ---------------------------------------------------------------
   Reacciones
   --------------------------------------------------------------- */

// Sin servidor no hay dónde sumar las reacciones de todos los lectores: cada
// quien marca la suya y queda recordada en su propio dispositivo.
// stc_reacciones: { [slug]: idDeReaccion }
export function leerReaccion(slug) {
  const todas = leerGuardado('stc_reacciones', {});
  const mia = todas && typeof todas === 'object' ? todas[slug] : null;
  return IDS_REACCIONES.includes(mia) ? mia : null;
}

export function guardarReaccion(slug, tipo) {
  const guardadas = leerGuardado('stc_reacciones', {});
  const todas = guardadas && typeof guardadas === 'object' && !Array.isArray(guardadas) ? guardadas : {};
  if (IDS_REACCIONES.includes(tipo)) todas[slug] = tipo;
  else delete todas[slug];
  return guardar('stc_reacciones', todas);
}

/* ---------------------------------------------------------------
   Almacenamiento (siempre tolerante a fallas)
   --------------------------------------------------------------- */

function almacen(tipo) {
  try {
    return tipo === 'sesion' ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

export function leerGuardado(clave, porDefecto, tipo = 'local') {
  try {
    const crudo = almacen(tipo)?.getItem(clave);
    if (crudo == null) return porDefecto;
    const valor = JSON.parse(crudo);
    return valor ?? porDefecto;
  } catch {
    return porDefecto;
  }
}

export function guardar(clave, valor, tipo = 'local') {
  try {
    almacen(tipo)?.setItem(clave, JSON.stringify(valor));
    return true;
  } catch {
    return false;
  }
}

// stc_progreso: { [slug]: { cap, pos, avance, titulo, categoria, numCapitulos, actualizado } }
export function leerProgreso() {
  const p = leerGuardado('stc_progreso', {});
  return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
}

export function guardarProgreso(slug, datos) {
  const todo = leerProgreso();
  todo[slug] = { ...todo[slug], ...datos, actualizado: Date.now() };
  // Tope para no llenar el almacenamiento con obras de hace meses.
  const claves = Object.keys(todo);
  if (claves.length > 60) {
    claves
      .sort((a, b) => (todo[a].actualizado || 0) - (todo[b].actualizado || 0))
      .slice(0, claves.length - 60)
      .forEach((c) => delete todo[c]);
  }
  guardar('stc_progreso', todo);
}

export function leerAjustes() {
  const a = leerGuardado('stc_ajustes', {});
  return a && typeof a === 'object' ? a : {};
}

/* ---------------------------------------------------------------
   Validaciones de los datos publicados
   --------------------------------------------------------------- */

const ES_PORTADA = /^datos\/portadas\/h_[0-9a-f]{10}-\d{1,6}\.(webp|jpg|png)$/;

// Devuelve la dirección completa de la portada, o '' si la ruta no es de las nuestras.
export function portadaSegura(ruta) {
  return typeof ruta === 'string' && ES_PORTADA.test(ruta) ? urlDe(ruta) : '';
}

export function colorSeguro(color) {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : '';
}

export function esNueva(obra) {
  const fecha = Date.parse(obra.publicada || '');
  return Number.isFinite(fecha) && Date.now() - fecha < 7 * 24 * 3600 * 1000;
}

/* ---------------------------------------------------------------
   DOM: armado sin innerHTML
   --------------------------------------------------------------- */

export function el(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto != null) nodo.textContent = texto;
  return nodo;
}

// Portada 3:4: la imagen de la obra o, si no tiene, una generada con CSS.
export function crearPortada(obra, { cargaDiferida = true } = {}) {
  const caja = el('div', 'portada');
  const url = portadaSegura(obra.portada);
  if (url) {
    const img = el('img', 'portada-img');
    img.src = url;
    img.alt = '';
    img.width = 600;
    img.height = 800;
    img.decoding = 'async';
    if (cargaDiferida) img.loading = 'lazy';
    caja.append(img);
  } else {
    const tema = temaPorId(obra.categoria);
    caja.classList.add('portada-generada');
    caja.append(el('span', 'portada-icono', tema.icono), el('span', 'portada-titulo', obra.titulo || ''));
    caja.setAttribute('aria-hidden', 'true');
  }
  return caja;
}

function aplicarPaleta(nodo, obra) {
  nodo.dataset.tema = temaPorId(obra.categoria).id;
  const color = colorSeguro(obra.color);
  if (color) nodo.style.setProperty('--acento', color);
}

export function crearTarjeta(obra, { cargaDiferida = true } = {}) {
  const tema = temaPorId(obra.categoria);
  const tipo = tipoPorId(obra.tipo);
  const tarjeta = el('article', 'tarjeta');
  aplicarPaleta(tarjeta, obra);

  const enlace = el('a', 'tarjeta-enlace');
  enlace.href = urlHistoria(obra.slug);

  const portada = crearPortada(obra, { cargaDiferida });
  portada.classList.add('tarjeta-portada');
  const marcas = el('div', 'tarjeta-marcas');
  if (esNueva(obra)) marcas.append(el('span', 'insignia insignia-nueva', 'Nueva'));
  if (obra.advertencia) {
    const aviso = el('span', 'insignia insignia-aviso', '⚠︎ ' + obra.advertencia);
    aviso.title = 'Aviso de contenido: ' + obra.advertencia;
    marcas.append(aviso);
  }
  if (marcas.childElementCount) portada.append(marcas);

  const cuerpo = el('div', 'tarjeta-cuerpo');
  const etiquetas = el('p', 'tarjeta-etiquetas');
  etiquetas.append(el('span', 'tarjeta-tipo', tipo.nombre), el('span', 'tarjeta-tema', `${tema.icono} ${tema.nombre}`));
  const titulo = el('h3', 'tarjeta-titulo', obra.titulo || 'Sin título');
  cuerpo.append(etiquetas, titulo);
  if (obra.sinopsis) cuerpo.append(el('p', 'tarjeta-sinopsis', obra.sinopsis));
  cuerpo.append(crearDatos(obra));

  enlace.append(portada, cuerpo);
  tarjeta.append(enlace);
  return tarjeta;
}

export function crearDatos(obra) {
  const datos = el('p', 'datos-obra');
  const minutos = Number(obra.minutos) || 1;
  const partes = [`${minutos} min`];
  const caps = Number(obra.numCapitulos) || 1;
  if (caps > 1) partes.push(`${caps} capítulos`);
  for (const texto of partes) datos.append(el('span', null, texto));
  return datos;
}

export { aplicarPaleta };
