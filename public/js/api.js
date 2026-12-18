// SaraTeCuenta — acceso a datos del sitio público.
// Junta lo que comparten la biblioteca y el lector: pedidos a la API,
// almacenamiento local (que el navegador de Instagram a veces bloquea,
// por eso todo va con try/catch) y la tarjeta de obra, que se arma igual
// en los dos lados.

import { temaPorId, tipoPorId } from './temas.js';

/* ---------------------------------------------------------------
   Red
   --------------------------------------------------------------- */

export class ErrorApi extends Error {
  constructor(mensaje, estado = 0) {
    super(mensaje);
    this.estado = estado;
  }
}

async function pedir(ruta, { metodo = 'GET', cuerpo, espera = 15000 } = {}) {
  // Con datos móviles flojos un fetch puede quedar colgado: mejor cortar y
  // ofrecer "reintentar" que dejar al lector mirando un esqueleto eterno.
  const control = typeof AbortController === 'function' ? new AbortController() : null;
  const reloj = control ? setTimeout(() => control.abort(), espera) : 0;
  let respuesta;
  try {
    respuesta = await fetch(ruta, {
      method: metodo,
      headers: cuerpo !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
      signal: control ? control.signal : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ErrorApi('No pudimos conectarnos. Revisá tu conexión y probá de nuevo.', 0);
  } finally {
    clearTimeout(reloj);
  }
  if (respuesta.status === 204) return null;
  let datos = null;
  try {
    datos = await respuesta.json();
  } catch {
    datos = null;
  }
  if (!respuesta.ok) {
    const mensaje = datos && typeof datos.error === 'string' ? datos.error : 'Algo falló del otro lado. Probá de nuevo en un rato.';
    throw new ErrorApi(mensaje, respuesta.status);
  }
  if (datos === null) throw new ErrorApi('La respuesta llegó incompleta. Probá de nuevo.', respuesta.status);
  return datos;
}

const rutaObra = (slug) => '/api/historias/' + encodeURIComponent(slug);

export async function listarHistorias() {
  const datos = await pedir('/api/historias');
  return Array.isArray(datos.historias) ? datos.historias : [];
}

export async function obtenerHistoria(slug) {
  const datos = await pedir(rutaObra(slug));
  return datos.historia;
}

export function obtenerCapitulo(slug, n) {
  return pedir(rutaObra(slug) + '/capitulos/' + encodeURIComponent(n));
}

export function contarVista(slug) {
  // keepalive: si el lector cierra enseguida, la vista igual se manda.
  try {
    fetch(rutaObra(slug) + '/vista', { method: 'POST', keepalive: true, credentials: 'same-origin' }).catch(() => {});
  } catch {
    /* una vista perdida no importa */
  }
}

export function enviarReaccion(slug, visitante, tipo) {
  return pedir(rutaObra(slug) + '/reaccion', { metodo: 'POST', cuerpo: { visitante, tipo } });
}

export function leerReacciones(slug, visitante) {
  return pedir(rutaObra(slug) + '/reaccion?visitante=' + encodeURIComponent(visitante));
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

function generarUuid() {
  try {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  } catch {
    // Navegadores muy viejos sin crypto: alcanza para distinguir visitantes.
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let visitanteEnMemoria = '';

// Si el almacenamiento está bloqueado, el visitante dura lo que dura la
// página: su reacción se guarda igual, solo que no la va a ver marcada después.
export function idVisitante() {
  const guardado = leerGuardado('stc_visitante', '');
  if (typeof guardado === 'string' && UUID.test(guardado)) return guardado;
  if (!visitanteEnMemoria) visitanteEnMemoria = generarUuid();
  guardar('stc_visitante', visitanteEnMemoria);
  return visitanteEnMemoria;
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
   Validaciones de datos que vienen de la API
   --------------------------------------------------------------- */

export function portadaSegura(url) {
  return typeof url === 'string' && url.startsWith('/api/portada/') ? url : '';
}

export function colorSeguro(color) {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : '';
}

export function totalReacciones(reacciones) {
  if (!reacciones || typeof reacciones !== 'object') return 0;
  return Object.values(reacciones).reduce((s, n) => s + (Number(n) || 0), 0);
}

export function esNueva(obra) {
  const fecha = Date.parse(obra.publicada || '');
  return Number.isFinite(fecha) && Date.now() - fecha < 7 * 24 * 3600 * 1000;
}

let formatoCompacto = null;
export function numeroCorto(n) {
  try {
    formatoCompacto ||= new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });
    return formatoCompacto.format(n);
  } catch {
    return String(n);
  }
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
  enlace.href = '/historia/' + encodeURIComponent(obra.slug);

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
  const total = totalReacciones(obra.reacciones);
  if (total > 0) {
    const r = el('span', 'datos-reacciones', '♥︎ ' + numeroCorto(total));
    r.setAttribute('aria-label', `${total} reacciones`);
    datos.append(r);
  }
  return datos;
}

export { aplicarPaleta };
