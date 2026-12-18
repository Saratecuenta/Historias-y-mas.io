// Pantalla "Mis obras": listado con el contorno de cada temática, totales,
// búsqueda y acciones rápidas (publicar, destacar, copiar enlace, eliminar).

import { IDS_TEMAS, REACCIONES, temaPorId, tipoPorId } from '/js/temas.js';
import { api } from '/panel-k7x2m9qd/api.js';
import {
  $, el, aviso, preguntar, copiarEnlace, esColor, esPortadaValida,
  sinAcentos, numero, plural, fecha,
} from '/panel-k7x2m9qd/ui.js';

let obras = [];
let cargando = false;
let pedidoActual = 0;
let alEditar = () => {};

export function iniciarLista(opciones) {
  alEditar = opciones.alEditar;
  $('boton-nueva').addEventListener('click', opciones.alNueva);
  $('boton-respaldo').addEventListener('click', descargarRespaldo);
  $('buscador').addEventListener('input', dibujar);
  for (const radio of document.querySelectorAll('input[name="filtro-estado"]')) {
    radio.addEventListener('change', dibujar);
  }
  $('lista-obras').addEventListener('click', alTocarLista);
}

export async function mostrarLista() {
  const pedido = ++pedidoActual;
  cargando = true;
  if (!obras.length) $('obras-estado').textContent = 'Cargando tus obras…';
  try {
    const respuesta = await api.listar();
    if (pedido !== pedidoActual) return;
    obras = Array.isArray(respuesta?.historias) ? respuesta.historias : [];
    cargando = false;
    dibujar();
  } catch (e) {
    if (pedido !== pedidoActual) return;
    cargando = false;
    if (e.estado === 401) return; // panel.js ya muestra la entrada
    $('obras-estado').textContent = 'No se pudieron cargar las obras: ' + e.message;
    aviso(e.message, 'error');
  }
}

// Al salir del panel no tiene que quedar nada de los datos en pantalla.
export function vaciarLista() {
  pedidoActual++;
  obras = [];
  $('lista-obras').replaceChildren();
  $('obras-estado').textContent = '';
  $('buscador').value = '';
  for (const id of ['total-obras', 'total-vistas', 'total-reacciones']) $(id).textContent = '–';
}

const sumaReacciones = (o) => Object.values(o.reacciones || {}).reduce((s, n) => s + (Number(n) || 0), 0);

function dibujarTotales() {
  const publicadas = obras.filter((o) => o.estado === 'publicada').length;
  $('total-obras').textContent = numero(obras.length);
  $('total-obras').title = plural(publicadas, 'publicada', 'publicadas') + ', ' + plural(obras.length - publicadas, 'borrador', 'borradores');
  $('total-vistas').textContent = numero(obras.reduce((s, o) => s + (Number(o.vistas) || 0), 0));
  $('total-reacciones').textContent = numero(obras.reduce((s, o) => s + sumaReacciones(o), 0));
}

function filtradas() {
  const filtro = document.querySelector('input[name="filtro-estado"]:checked')?.value || 'todas';
  const busqueda = sinAcentos($('buscador').value.trim());
  return obras.filter((o) => {
    if (filtro !== 'todas' && o.estado !== filtro) return false;
    if (!busqueda) return true;
    const pajar = sinAcentos([o.titulo, o.sinopsis, temaPorId(o.categoria).nombre, tipoPorId(o.tipo).nombre, ...(o.etiquetas || [])].join(' '));
    return pajar.includes(busqueda);
  });
}

function dibujar() {
  if (cargando && !obras.length) return;
  dibujarTotales();
  const lista = filtradas();
  $('lista-obras').replaceChildren(...lista.map(tarjeta));
  const estado = $('obras-estado');
  if (!obras.length) estado.textContent = 'Todavía no hay obras. Tocá "Nueva obra" para empezar la primera.';
  else if (!lista.length) estado.textContent = 'No hay obras que coincidan con la búsqueda.';
  else if (lista.length !== obras.length) estado.textContent = 'Mostrando ' + lista.length + ' de ' + obras.length + '.';
  else estado.textContent = '';
}

function tarjeta(o) {
  const tema = temaPorId(o.categoria);
  const tipo = tipoPorId(o.tipo);
  const publicada = o.estado === 'publicada';
  const titulo = o.titulo || 'Sin título';

  const li = el('li', { clase: 'obra', 'data-tema': IDS_TEMAS.includes(o.categoria) ? o.categoria : 'marca', 'data-id': o.id });
  if (esColor(o.color)) li.style.setProperty('--acento', o.color);

  const portada = el('div', { clase: 'obra-portada', 'aria-hidden': 'true' });
  if (esPortadaValida(o.portada)) portada.append(el('img', { src: o.portada, alt: '', loading: 'lazy', decoding: 'async' }));
  else portada.append(el('span', { clase: 'obra-portada-icono', texto: tema.icono }));

  const reacciones = REACCIONES
    .filter((r) => Number(o.reacciones?.[r.id]) > 0)
    .map((r) => el('span', { clase: 'obra-reaccion', title: r.texto }, r.emoji + ' ' + numero(o.reacciones[r.id])));

  const cuerpo = el('div', { clase: 'obra-cuerpo' },
    el('div', { clase: 'obra-insignias' },
      el('span', { clase: 'insignia ' + (publicada ? 'insignia-publicada' : 'insignia-borrador'), texto: publicada ? 'Publicada' : 'Borrador' }),
      o.destacada ? el('span', { clase: 'insignia insignia-destacada', texto: '★ Destacada' }) : null),
    el('h2', { clase: 'obra-titulo', texto: titulo }),
    el('p', { clase: 'obra-meta', texto: [tema.icono + ' ' + tema.nombre, tipo.nombre,
      plural(o.numCapitulos || 0, 'capítulo', 'capítulos'), plural(o.palabras || 0, 'palabra', 'palabras')].join(' · ') }),
    el('p', { clase: 'obra-numeros' },
      el('span', { texto: plural(o.vistas || 0, 'vista', 'vistas') }),
      reacciones.length ? reacciones : el('span', { clase: 'obra-sin', texto: 'sin reacciones' })),
    el('p', { clase: 'obra-fecha', texto: 'Actualizada ' + fecha(o.actualizada) + (o.publicada ? ' · Publicada ' + fecha(o.publicada) : '') }),
  );

  const boton = (accion, texto, clase, extra = {}) =>
    el('button', { type: 'button', clase: 'boton ' + clase, 'data-accion': accion, 'data-id': o.id, ...extra }, texto);

  const acciones = el('div', { clase: 'obra-acciones' },
    boton('editar', 'Editar', 'boton-primario', { 'aria-label': 'Editar «' + titulo + '»' }),
    el('a', {
      clase: 'boton boton-fantasma', href: '/historia/' + encodeURIComponent(o.slug), target: '_blank', rel: 'noreferrer',
      'aria-label': 'Ver «' + titulo + '» en el sitio (pestaña nueva)',
    }, 'Ver'),
    boton('estado', publicada ? 'Pasar a borrador' : 'Publicar', publicada ? 'boton-fantasma' : 'boton-secundario',
      { 'aria-label': (publicada ? 'Pasar a borrador «' : 'Publicar «') + titulo + '»' }),
    boton('destacar', o.destacada ? '★ Destacada' : '☆ Destacar', 'boton-fantasma',
      { 'aria-pressed': o.destacada ? 'true' : 'false', 'aria-label': 'Destacar «' + titulo + '»' }),
    boton('copiar', 'Copiar enlace', 'boton-fantasma', { 'aria-label': 'Copiar enlace de «' + titulo + '»' }),
    boton('eliminar', 'Eliminar', 'boton-peligro-suave', { 'aria-label': 'Eliminar «' + titulo + '»' }),
  );

  li.append(portada, cuerpo, acciones);
  return li;
}

async function alTocarLista(evento) {
  const boton = evento.target.closest('button[data-accion]');
  if (!boton) return;
  const obra = obras.find((o) => o.id === boton.dataset.id);
  if (!obra) return;
  const accion = boton.dataset.accion;
  if (accion === 'editar') return alEditar(obra.id);
  if (accion === 'copiar') return copiarEnlace(obra.slug, obra.estado !== 'publicada');
  if (accion === 'estado') return cambiarEstado(obra, boton);
  if (accion === 'destacar') return cambiar(obra, { destacada: !obra.destacada }, boton,
    obra.destacada ? 'Ya no está destacada.' : 'Destacada: aparece primera en el sitio.');
  if (accion === 'eliminar') return eliminar(obra);
}

async function cambiarEstado(obra, boton) {
  if (obra.estado === 'publicada') {
    const ok = await preguntar({
      titulo: '¿Pasar a borrador?',
      mensaje: ['«' + (obra.titulo || 'Sin título') + '» deja de verse en el sitio y su enlace va a mostrar "no encontrada" hasta que la vuelvas a publicar.'],
      botones: [{ valor: null, texto: 'Cancelar' }, { valor: 'si', texto: 'Pasar a borrador', tipo: 'primario' }],
    });
    if (!ok) return;
    return cambiar(obra, { estado: 'borrador' }, boton, 'Pasó a borrador.');
  }
  const actualizada = await cambiar(obra, { estado: 'publicada' }, boton, null);
  if (actualizada) {
    aviso('¡Publicada! Ya la pueden leer.', 'ok', {
      texto: 'Copiar enlace',
      alHacer: () => copiarEnlace(actualizada.slug),
    });
  }
}

// PATCH y reemplazo de la tarjeta en su lugar, devolviendo el foco al mismo botón.
async function cambiar(obra, cambios, boton, mensajeOk) {
  boton.disabled = true;
  boton.setAttribute('aria-busy', 'true');
  try {
    const respuesta = await api.cambiar(obra.id, cambios);
    const nueva = respuesta?.historia ? respuesta.historia : { ...obra, ...cambios };
    const indice = obras.findIndex((o) => o.id === obra.id);
    if (indice >= 0) obras[indice] = nueva;
    const viejo = boton.closest('li.obra');
    const filtroOculta = !filtradas().some((o) => o.id === nueva.id);
    if (viejo && !filtroOculta) {
      const nuevoLi = tarjeta(nueva);
      viejo.replaceWith(nuevoLi);
      nuevoLi.querySelector('button[data-accion="' + boton.dataset.accion + '"]')?.focus();
      dibujarTotales();
    } else {
      dibujar();
      $('obras-titulo').focus();
    }
    if (mensajeOk) aviso(mensajeOk, 'ok');
    return nueva;
  } catch (e) {
    boton.disabled = false;
    boton.removeAttribute('aria-busy');
    if (e.estado !== 401) aviso(e.message, 'error');
    return null;
  }
}

async function eliminar(obra) {
  const titulo = obra.titulo || 'Sin título';
  const confirmado = await preguntar({
    titulo: '¿Eliminar «' + titulo + '»?',
    mensaje: [
      'Se borran para siempre ' + plural(obra.numCapitulos || 0, 'capítulo', 'capítulos') + ', la portada, las vistas y las reacciones.',
      'No se puede deshacer. Si querés guardarla, descargá antes un respaldo.',
    ],
    palabra: { texto: 'Para confirmar, escribí ELIMINAR', valor: 'eliminar' },
    botones: [{ valor: null, texto: 'Cancelar' }, { valor: 'si', texto: 'Eliminar para siempre', tipo: 'peligro', requierePalabra: true }],
  });
  if (!confirmado) return;
  try {
    await api.eliminar(obra.id);
    obras = obras.filter((o) => o.id !== obra.id);
    try { localStorage.removeItem('stc_panel_borrador_' + obra.id); } catch { /* sin almacenamiento */ }
    dibujar();
    $('obras-titulo').focus();
    aviso('«' + titulo + '» se eliminó.', 'ok');
  } catch (e) {
    if (e.estado !== 401) aviso(e.message, 'error');
  }
}

async function descargarRespaldo() {
  const boton = $('boton-respaldo');
  boton.disabled = true;
  const textoOriginal = boton.textContent;
  boton.textContent = 'Preparando…';
  try {
    const respuesta = await api.respaldo();
    const blob = await respuesta.blob();
    const disposicion = respuesta.headers.get('Content-Disposition') || '';
    const nombreServidor = disposicion.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i)?.[1];
    let nombre = 'saratecuenta-respaldo-' + new Date().toISOString().slice(0, 10) + '.json';
    if (nombreServidor) {
      try { nombre = decodeURIComponent(nombreServidor); } catch { nombre = nombreServidor; }
    }
    const url = URL.createObjectURL(blob);
    const enlace = el('a', { href: url, download: nombre, clase: 'fuera-de-pantalla' });
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    aviso('Respaldo descargado. Guardalo en un lugar seguro (no incluye las imágenes).', 'ok');
  } catch (e) {
    if (e.estado !== 401) aviso('No se pudo descargar el respaldo: ' + e.message, 'error');
  } finally {
    boton.disabled = false;
    boton.textContent = textoOriginal;
  }
}
