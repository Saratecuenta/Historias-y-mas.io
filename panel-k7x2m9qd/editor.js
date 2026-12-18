// Editor de obras (crear y editar).
// Prioridad: que Sara no pierda nunca lo que escribió. Por eso hay copia
// local automática, aviso al salir con cambios y, si la sesión vence a mitad
// de camino, el formulario queda intacto detrás de la pantalla de entrada.

import { TEMAS, TIPOS, IDS_TEMAS, IDS_TIPOS, temaPorId, tipoPorId } from '../js/temas.js';
import { renderizar, contarPalabras, minutosDeLectura } from '../js/formato.js';
import { urlHistoria } from '../js/config.js';
import { nuevoId, ES_ID } from '../js/publicar.js';
import { api, esErrorDeSesion } from './api.js';
import { achicarImagen } from './imagen.js';
import {
  $, el, aviso, preguntar, copiarEnlace, enlaceDeObra, esColor, esPortadaValida, srcPortada, recordarPortada,
  normalizarTexto, numero, plural, hora, fechaYHora, DEMORA_SITIO,
} from './ui.js';

// Los mismos límites del contrato (ARQUITECTURA.md), para avisar antes de mandar.
const LIMITES = {
  titulo: 160, sinopsis: 600, advertencia: 200, etiquetas: 12, etiqueta: 30,
  capitulos: 400, contenido: 1_500_000, tituloCapitulo: 160,
};
const PREFIJO_LOCAL = 'stc_panel_borrador_';
const CADA_CUANTO_COPIA_LOCAL = 3000;
const ESCRITORIO = window.matchMedia('(min-width: 1100px)');

// ---------- Estado ----------
let obra = null;           // datos del formulario + id, slug, estado y portada guardados
let capActual = 0;
let modoMulti = false;     // una obra con capítulos muestra la lista y el título de cada uno
let instantanea = '';      // serialización de lo último que quedó guardado
let sucio = false;
let portadaNueva = null;   // Blob listo para subir al guardar
let portadaQuitada = false;
let urlPortadaLocal = null;
let guardando = false;
let abierto = false;
let cargaActual = 0;
let ultimaCopiaLocal = '';
let temporizadorCopia = null;
let temporizadorVista = null;
let temporizadorContador = null;
let pestanaVista = false;
let estadoMostrado = '';

// ---------- API del módulo (la usa panel.js) ----------

export function iniciarEditor({ alVolver }) {
  construirSelectorTema();
  $('campo-tipo').replaceChildren(...TIPOS.map((t) => el('option', { value: t.id }, t.nombre)));

  $('editor-volver').addEventListener('click', alVolver);
  $('editor-copiar').addEventListener('click', () => obra?.slug && obra.estado === 'publicada' && copiarEnlace(obra.slug));
  $('boton-guardar').addEventListener('click', (e) => guardar(e.currentTarget.dataset.destino));
  $('boton-publicar').addEventListener('click', (e) => guardar(e.currentTarget.dataset.destino));
  $('editor-recuperar-si').addEventListener('click', recuperarCopiaLocal);
  $('editor-recuperar-no').addEventListener('click', descartarCopiaLocalVisible);
  $('panel-escribir').addEventListener('submit', (e) => e.preventDefault());

  // Datos
  enlazar('campo-titulo', 'input', (v) => { obra.titulo = v; });
  enlazar('campo-tipo', 'change', (v) => { obra.tipo = v; });
  enlazar('campo-sinopsis', 'input', (v) => { obra.sinopsis = v; contadorSinopsis(); });
  enlazar('campo-advertencia', 'input', (v) => { obra.advertencia = v; });
  $('campo-destacada').addEventListener('change', (e) => { if (!obra) return; obra.destacada = e.target.checked; huboCambio(); });
  $('selector-tema').addEventListener('change', (e) => {
    if (!obra || e.target.name !== 'categoria') return;
    obra.categoria = e.target.value;
    limpiarError('tema');
    aplicarTema();
    huboCambio();
  });
  $('campo-color').addEventListener('input', (e) => {
    if (!obra) return;
    obra.color = e.target.value.toLowerCase();
    aplicarTema();
    huboCambio();
  });
  $('color-tema').addEventListener('click', () => {
    if (!obra) return;
    obra.color = null;
    aplicarTema();
    huboCambio();
  });

  // Etiquetas
  const inputEtiqueta = $('campo-etiqueta');
  inputEtiqueta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); agregarEtiqueta(inputEtiqueta.value); }
    else if (e.key === 'Backspace' && !inputEtiqueta.value && obra?.etiquetas.length) {
      obra.etiquetas.pop(); dibujarEtiquetas(); huboCambio();
    }
  });
  // En los teclados de celular keydown no siempre informa la coma: miramos el valor.
  inputEtiqueta.addEventListener('input', () => {
    limpiarError('etiquetas');
    if (!inputEtiqueta.value.includes(',')) return;
    const partes = inputEtiqueta.value.split(',');
    const resto = partes.pop();
    for (const p of partes) agregarEtiqueta(p, false);
    inputEtiqueta.value = resto.trimStart();
  });
  inputEtiqueta.addEventListener('blur', () => { if (inputEtiqueta.value.trim()) agregarEtiqueta(inputEtiqueta.value); });
  $('etiquetas-lista').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-indice]');
    if (!b || !obra) return;
    obra.etiquetas.splice(Number(b.dataset.indice), 1);
    dibujarEtiquetas();
    huboCambio();
    inputEtiqueta.focus();
  });
  $('etiquetas-caja').addEventListener('click', (e) => { if (e.target.id === 'etiquetas-caja') inputEtiqueta.focus(); });

  // Capítulos y texto
  const area = $('cap-contenido');
  area.addEventListener('input', () => {
    if (!obra) return;
    obra.capitulos[capActual].contenido = area.value;
    limpiarError('contenido');
    huboCambio({ vista: true, contador: true });
  });
  area.addEventListener('paste', alPegar);
  $('cap-titulo').addEventListener('input', (e) => {
    if (!obra) return;
    obra.capitulos[capActual].titulo = e.target.value;
    limpiarError('capTitulo');
    const boton = $('lista-capitulos').querySelector('[data-accion="elegir"][data-indice="' + capActual + '"] .cap-nombre');
    if (boton) boton.textContent = nombreCapitulo(capActual);
    huboCambio();
  });
  $('lista-capitulos').addEventListener('click', alTocarCapitulos);
  $('boton-agregar-capitulo').addEventListener('click', agregarCapitulo);
  document.querySelector('.barra-formato').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-formato]');
    if (b) aplicarFormato(b.dataset.formato);
  });
  $('boton-importar').addEventListener('click', () => $('importar-archivo').click());
  $('importar-archivo').addEventListener('change', (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (archivo) importarArchivo(archivo);
  });

  // Portada
  const zona = $('portada-zona');
  const elegir = () => $('portada-archivo').click();
  zona.addEventListener('click', elegir);
  zona.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(); } });
  $('portada-cambiar').addEventListener('click', elegir);
  $('portada-archivo').addEventListener('change', (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (archivo) elegirPortada(archivo);
  });
  zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('arrastrando'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('arrastrando'));
  zona.addEventListener('drop', (e) => {
    e.preventDefault();
    zona.classList.remove('arrastrando');
    const archivo = e.dataTransfer?.files?.[0];
    if (archivo) elegirPortada(archivo);
  });
  $('portada-quitar').addEventListener('click', quitarPortada);
  // Una portada recién subida tarda cerca de un minuto en estar en GitHub Pages:
  // mientras tanto, nada de ícono roto.
  $('portada-img').addEventListener('error', () => {
    if (!$('portada-img').getAttribute('src')) return;
    $('portada-img').hidden = true;
    $('portada-zona-texto').textContent = 'La portada se está publicando: aparece en un minuto. Tocá para cambiarla.';
  });
  $('vp-portada').addEventListener('error', () => { $('vp-portada-caja').hidden = true; });

  // Pestañas Escribir / Vista previa (solo en pantallas angostas)
  $('pestana-escribir').addEventListener('click', () => elegirPestana(false));
  $('pestana-vista').addEventListener('click', () => elegirPestana(true));
  document.querySelector('.pestanas').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    elegirPestana(!pestanaVista);
    $(pestanaVista ? 'pestana-vista' : 'pestana-escribir').focus();
  });
  ESCRITORIO.addEventListener?.('change', () => { if (obra) actualizarVista(); });

  // Ctrl/Cmd + S guarda sin cambiar el estado de la obra.
  $('vista-editor').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (obra) guardar(obra.estado === 'publicada' ? 'publicada' : 'borrador');
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (!hayCambiosSinGuardar()) return;
    guardarCopiaLocal();
    e.preventDefault();
    e.returnValue = '';
  });
  // En el celular la pestaña puede morir en segundo plano sin beforeunload.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') guardarCopiaLocal(); });
  window.addEventListener('pagehide', guardarCopiaLocal);
}

export function hayCambiosSinGuardar() {
  return abierto && !!obra && (sucio || !!portadaNueva || portadaQuitada);
}

export const editorCargado = () => abierto && !!obra;

// Ruta que corresponde a lo que está abierto (una obra nueva pasa a #/editar/<id> al guardarse).
export const rutaDelEditor = () => (obra?.id ? '#/editar/' + encodeURIComponent(obra.id) : '#/nueva');

// Pregunta qué hacer con los cambios antes de dejar el editor. true = se puede salir.
export async function puedeSalir() {
  if (!hayCambiosSinGuardar()) return true;
  const eleccion = await preguntar({
    titulo: 'Tenés cambios sin guardar',
    mensaje: ['Si salís ahora, se pierde lo que cambiaste desde la última vez que guardaste.'],
    botones: [
      { valor: null, texto: 'Seguir editando' },
      { valor: 'salir', texto: 'Salir sin guardar', tipo: 'peligro' },
      { valor: 'guardar', texto: obra.estado === 'publicada' ? 'Guardar y salir' : 'Guardar borrador y salir', tipo: 'primario' },
    ],
  });
  if (eleccion === 'guardar') return guardar(obra.estado === 'publicada' ? 'publicada' : 'borrador');
  if (eleccion === 'salir') {
    borrarCopiaLocal();
    sucio = false;
    portadaNueva = null;
    portadaQuitada = false;
    return true;
  }
  return false;
}

export async function abrirEditor(id) {
  cerrarEditor();
  abierto = true;
  const carga = ++cargaActual;
  $('editor-cuerpo').hidden = true;
  $('editor-recuperar').hidden = true;
  $('editor-cargando').hidden = !id;
  $('editor-titulo-pantalla').textContent = id ? 'Editar obra' : 'Nueva obra';
  $('editor-insignia').hidden = true;
  $('editor-ver').hidden = true;
  $('editor-copiar').hidden = true;
  mostrarEstado('');

  let base;
  if (id) {
    try {
      const respuesta = await api.obtener(id);
      if (carga !== cargaActual || !abierto) return true;
      if (!respuesta?.historia) throw new Error('La obra llegó vacía.');
      base = desdeServidor(respuesta.historia);
    } catch (e) {
      if (carga !== cargaActual) return true;
      $('editor-cargando').hidden = true;
      if (esErrorDeSesion(e)) { abierto = false; return true; } // la entrada o la conexión ya están a la vista; al volver se reintenta
      aviso('No se pudo abrir la obra: ' + e.message, 'error');
      abierto = false;
      return false;
    }
  } else {
    base = obraVacia();
  }

  obra = base;
  instantanea = serializar();
  sucio = false;
  modoMulti = obra.capitulos.length > 1 || !!obra.capitulos[0].titulo;
  capActual = 0;
  volcarFormulario();
  $('editor-cargando').hidden = true;
  $('editor-cuerpo').hidden = false;
  ofrecerCopiaLocal();
  temporizadorCopia = setInterval(guardarCopiaLocal, CADA_CUANTO_COPIA_LOCAL);
  if (!obra.id) $('campo-titulo').focus({ preventScroll: true });
  return true;
}

export function cerrarEditor() {
  if (abierto && hayCambiosSinGuardar()) guardarCopiaLocal();
  abierto = false;
  cargaActual++;
  clearInterval(temporizadorCopia);
  clearTimeout(temporizadorVista);
  clearTimeout(temporizadorContador);
  temporizadorCopia = null;
  if (urlPortadaLocal) URL.revokeObjectURL(urlPortadaLocal);
  urlPortadaLocal = null;
  portadaNueva = null;
  portadaQuitada = false;
  obra = null;
  sucio = false;
  ultimaCopiaLocal = '';
  estadoMostrado = '';
}

export function alRenovarSesion() {
  if (!editorCargado()) return;
  if (hayCambiosSinGuardar()) mostrarEstado('Sesión renovada. Tus cambios siguen acá: tocá Guardar.', 'alerta');
}

// ---------- Carga y volcado ----------

function obraVacia() {
  return {
    // El id se elige acá, antes del primer intento: si GitHub guardó pero la respuesta
    // no llegó, el segundo "Guardar" cae sobre la misma obra y no crea otra.
    id: null, idNuevo: nuevoId(), slug: '', estado: 'borrador', portada: null,
    titulo: '', tipo: 'relato', categoria: '', sinopsis: '', etiquetas: [], advertencia: '',
    color: null, destacada: false, capitulos: [{ titulo: '', contenido: '' }],
  };
}

function desdeServidor(h) {
  const capitulos = Array.isArray(h.capitulos) && h.capitulos.length
    ? [...h.capitulos].sort((a, b) => (a.n || 0) - (b.n || 0)).map((c) => ({ titulo: c.titulo || '', contenido: c.contenido || '' }))
    : [{ titulo: '', contenido: '' }];
  return {
    id: h.id, slug: h.slug || '', estado: h.estado === 'publicada' ? 'publicada' : 'borrador',
    portada: esPortadaValida(h.portada) ? h.portada : null,
    titulo: h.titulo || '',
    tipo: IDS_TIPOS.includes(h.tipo) ? h.tipo : 'relato',
    categoria: IDS_TEMAS.includes(h.categoria) ? h.categoria : '',
    sinopsis: h.sinopsis || '',
    etiquetas: Array.isArray(h.etiquetas) ? h.etiquetas.map(String) : [],
    advertencia: h.advertencia || '',
    color: esColor(h.color) ? h.color.toLowerCase() : null,
    destacada: !!h.destacada,
    capitulos,
  };
}

// Solo lo que edita el formulario (no el estado ni la portada, que van aparte).
function datosEditables(o = obra) {
  return {
    titulo: o.titulo, tipo: o.tipo, categoria: o.categoria, sinopsis: o.sinopsis,
    etiquetas: o.etiquetas, advertencia: o.advertencia, color: o.color, destacada: o.destacada,
    capitulos: o.capitulos.map((c) => ({ titulo: c.titulo, contenido: c.contenido })),
  };
}
const serializar = () => JSON.stringify(datosEditables());

function volcarFormulario() {
  $('campo-titulo').value = obra.titulo;
  $('campo-tipo').value = obra.tipo;
  $('campo-sinopsis').value = obra.sinopsis;
  $('campo-advertencia').value = obra.advertencia;
  $('campo-destacada').checked = obra.destacada;
  $('campo-etiqueta').value = '';
  for (const radio of document.querySelectorAll('#selector-tema input[name="categoria"]')) {
    radio.checked = radio.value === obra.categoria;
  }
  limpiarTodosLosErrores();
  contadorSinopsis();
  dibujarEtiquetas();
  dibujarPortada();
  dibujarCapitulos();
  mostrarCapitulo(capActual, false);
  aplicarTema();
  actualizarCabecera();
  elegirPestana(false);
  mostrarEstado(obra.id ? (obra.estado === 'publicada' ? 'Publicada.' : 'Borrador guardado.') : 'Todavía sin guardar.');
}

function actualizarCabecera() {
  const publicada = obra.estado === 'publicada';
  $('editor-titulo-pantalla').textContent = obra.id ? 'Editar obra' : 'Nueva obra';
  const insignia = $('editor-insignia');
  insignia.hidden = !obra.id;
  insignia.textContent = publicada ? 'Publicada' : 'Borrador';
  insignia.className = 'insignia ' + (publicada ? 'insignia-publicada' : 'insignia-borrador');
  // Los borradores no tienen página: no hay nada que ver ni compartir todavía.
  $('editor-ver').hidden = !(obra.slug && publicada);
  $('editor-copiar').hidden = !(obra.slug && publicada);
  if (obra.slug) $('editor-ver').href = urlHistoria(obra.slug);

  const secundario = $('boton-guardar');
  const principal = $('boton-publicar');
  if (publicada) {
    secundario.textContent = 'Pasar a borrador';
    secundario.dataset.destino = 'borrador';
    principal.textContent = 'Guardar cambios';
    principal.dataset.destino = 'publicada';
  } else {
    secundario.textContent = 'Guardar borrador';
    secundario.dataset.destino = 'borrador';
    principal.textContent = 'Publicar';
    principal.dataset.destino = 'publicada';
  }
}

// ---------- Cambios y estado visible ----------

function enlazar(id, evento, asignar) {
  $(id).addEventListener(evento, (e) => {
    if (!obra) return;
    asignar(e.target.value);
    limpiarError(id.replace('campo-', ''));
    huboCambio({ vista: true });
  });
}

function huboCambio({ vista = true, contador = false } = {}) {
  sucio = true;
  mostrarEstado('Cambios sin guardar', 'alerta');
  if (vista) programarVista();
  if (contador) {
    clearTimeout(temporizadorContador);
    temporizadorContador = setTimeout(actualizarContador, 250);
  }
}

// Solo tocamos el texto si cambia: así el aria-live no repite lo mismo en cada tecla.
function mostrarEstado(texto, tipo = '') {
  const nodo = $('editor-estado');
  const clave = tipo + '|' + texto;
  if (clave === estadoMostrado) return;
  estadoMostrado = clave;
  nodo.textContent = texto;
  nodo.className = 'editor-estado' + (tipo ? ' estado-' + tipo : '');
}

// ---------- Temática y color ----------

function construirSelectorTema() {
  $('selector-tema').replaceChildren(...TEMAS.map((t) =>
    el('label', { clase: 'opcion-tema', 'data-tema': t.id },
      el('input', { type: 'radio', name: 'categoria', value: t.id, clase: 'solo-lectores' }),
      el('span', { clase: 'opcion-tema-cara' },
        el('span', { clase: 'opcion-tema-icono', 'aria-hidden': 'true', texto: t.icono }),
        el('span', { clase: 'opcion-tema-nombre', texto: t.nombre })))));
}

function aplicarTema() {
  const tema = obra.categoria || 'marca';
  for (const nodo of [$('vista-editor'), $('vista-previa')]) {
    nodo.dataset.tema = tema;
    if (obra.color) nodo.style.setProperty('--acento', obra.color);
    else nodo.style.removeProperty('--acento');
  }
  const acentoTema = temaPorId(obra.categoria).acento;
  $('campo-color').value = obra.color || acentoTema;
  $('color-nota').textContent = obra.color ? 'Color propio' : 'Usa el de la temática';
  $('color-tema').hidden = !obra.color;
  programarVista();
}

// ---------- Etiquetas ----------

function agregarEtiqueta(texto, limpiarInput = true) {
  if (!obra) return;
  const etiqueta = String(texto).replace(/^#+/, '').replace(/\s+/g, ' ').trim();
  if (limpiarInput) $('campo-etiqueta').value = '';
  if (!etiqueta) return;
  if (etiqueta.length > LIMITES.etiqueta) {
    $('campo-etiqueta').value = etiqueta;
    return marcarError('etiquetas', 'Cada etiqueta puede tener hasta ' + LIMITES.etiqueta + ' letras.');
  }
  if (obra.etiquetas.some((e) => e.toLowerCase() === etiqueta.toLowerCase())) return;
  if (obra.etiquetas.length >= LIMITES.etiquetas) {
    $('campo-etiqueta').value = etiqueta;
    return marcarError('etiquetas', 'Llegaste al máximo de ' + LIMITES.etiquetas + ' etiquetas.');
  }
  limpiarError('etiquetas');
  obra.etiquetas.push(etiqueta);
  dibujarEtiquetas();
  huboCambio({ vista: false });
}

function dibujarEtiquetas() {
  $('etiquetas-lista').replaceChildren(...obra.etiquetas.map((t, i) =>
    el('li', { clase: 'chip' },
      el('span', { texto: t }),
      el('button', { type: 'button', clase: 'chip-quitar', 'data-indice': i, 'aria-label': 'Quitar etiqueta ' + t, texto: '×' }))));
  $('contador-etiquetas').textContent = obra.etiquetas.length + ' de ' + LIMITES.etiquetas;
}

function contadorSinopsis() {
  const largo = obra.sinopsis.length;
  const nodo = $('contador-sinopsis');
  nodo.textContent = largo + ' / ' + LIMITES.sinopsis;
  nodo.classList.toggle('contador-pasado', largo > LIMITES.sinopsis);
}

// ---------- Capítulos ----------

function nombreCapitulo(i) {
  const titulo = obra.capitulos[i].titulo.trim();
  return (i + 1) + '. ' + (titulo || 'Sin título');
}

function dibujarCapitulos() {
  $('capitulos-caja').hidden = !modoMulti;
  $('cap-titulo-campo').hidden = !modoMulti;
  $('cap-contenido-label').textContent = modoMulti ? 'Texto del capítulo ' + (capActual + 1) : 'Texto de la obra';
  $('cap-contenido-label').classList.toggle('solo-lectores', !modoMulti);
  if (!modoMulti) { $('lista-capitulos').replaceChildren(); return; }
  const total = obra.capitulos.length;
  $('lista-capitulos').replaceChildren(...obra.capitulos.map((c, i) => {
    const actual = i === capActual;
    return el('li', { clase: 'cap-item' + (actual ? ' cap-actual' : '') },
      el('button', { type: 'button', clase: 'cap-elegir', 'data-accion': 'elegir', 'data-indice': i, 'aria-current': actual ? 'true' : null },
        el('span', { clase: 'cap-nombre', texto: nombreCapitulo(i) }),
        el('span', { clase: 'cap-palabras', texto: plural(contarPalabras(c.contenido), 'palabra', 'palabras') })),
      el('button', { type: 'button', clase: 'cap-boton', 'data-accion': 'subir', 'data-indice': i, disabled: i === 0, 'aria-label': 'Subir capítulo ' + (i + 1), texto: '↑' }),
      el('button', { type: 'button', clase: 'cap-boton', 'data-accion': 'bajar', 'data-indice': i, disabled: i === total - 1, 'aria-label': 'Bajar capítulo ' + (i + 1), texto: '↓' }),
      el('button', { type: 'button', clase: 'cap-boton cap-borrar', 'data-accion': 'eliminar', 'data-indice': i, disabled: total === 1, 'aria-label': 'Eliminar capítulo ' + (i + 1), texto: '×' }));
  }));
}

function mostrarCapitulo(i, enfocar = true) {
  capActual = Math.max(0, Math.min(i, obra.capitulos.length - 1));
  const cap = obra.capitulos[capActual];
  $('cap-titulo').value = cap.titulo;
  $('cap-titulo-label').textContent = 'Título del capítulo ' + (capActual + 1);
  const area = $('cap-contenido');
  area.value = cap.contenido;
  area.scrollTop = 0;
  limpiarError('capTitulo');
  limpiarError('contenido');
  dibujarCapitulos();
  actualizarContador();
  actualizarVista();
  if (enfocar) area.focus({ preventScroll: true });
}

async function alTocarCapitulos(e) {
  const boton = e.target.closest('button[data-accion]');
  if (!boton || !obra) return;
  const i = Number(boton.dataset.indice);
  const accion = boton.dataset.accion;
  if (accion === 'elegir') {
    mostrarCapitulo(i, false);
    $('cap-titulo').focus({ preventScroll: true });
    $('cap-titulo-campo').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return;
  }
  if (accion === 'subir' || accion === 'bajar') {
    const j = accion === 'subir' ? i - 1 : i + 1;
    if (j < 0 || j >= obra.capitulos.length) return;
    [obra.capitulos[i], obra.capitulos[j]] = [obra.capitulos[j], obra.capitulos[i]];
    if (capActual === i) capActual = j;
    else if (capActual === j) capActual = i;
    dibujarCapitulos();
    $('cap-titulo-label').textContent = 'Título del capítulo ' + (capActual + 1);
    huboCambio();
    // El foco sigue al capítulo movido para poder tocar varias veces seguidas.
    const lista = $('lista-capitulos');
    const mismo = lista.querySelector('[data-accion="' + accion + '"][data-indice="' + j + '"]');
    (mismo && !mismo.disabled ? mismo : lista.querySelector('[data-accion="elegir"][data-indice="' + j + '"]'))?.focus();
    aviso('Capítulo movido al lugar ' + (j + 1) + '.', 'info');
    return;
  }
  if (accion === 'eliminar') {
    if (obra.capitulos.length <= 1) return;
    const cap = obra.capitulos[i];
    const palabras = contarPalabras(cap.contenido);
    if (palabras > 0 || cap.titulo.trim()) {
      const ok = await preguntar({
        titulo: '¿Eliminar el capítulo ' + (i + 1) + '?',
        mensaje: ['«' + (cap.titulo.trim() || 'Sin título') + '» tiene ' + plural(palabras, 'palabra', 'palabras') + '. Se quita de la obra cuando guardes.'],
        botones: [{ valor: null, texto: 'Cancelar' }, { valor: 'si', texto: 'Eliminar capítulo', tipo: 'peligro' }],
      });
      if (!ok || !obra) return;
    }
    obra.capitulos.splice(i, 1);
    if (capActual > i || capActual >= obra.capitulos.length) capActual = Math.max(0, capActual - 1);
    mostrarCapitulo(capActual, false);
    huboCambio();
    $('lista-capitulos').querySelector('[data-accion="elegir"][data-indice="' + capActual + '"]')?.focus();
    aviso('Capítulo eliminado.', 'info');
  }
}

function agregarCapitulo() {
  if (!obra) return;
  if (obra.capitulos.length >= LIMITES.capitulos) {
    return marcarError('capitulos', 'Una obra puede tener hasta ' + LIMITES.capitulos + ' capítulos.');
  }
  const eraUnaSola = !modoMulti;
  modoMulti = true;
  obra.capitulos.push({ titulo: '', contenido: '' });
  mostrarCapitulo(obra.capitulos.length - 1, false);
  huboCambio();
  $('cap-titulo').focus();
  if (eraUnaSola) aviso('Ahora la obra tiene capítulos. Lo que ya habías escrito quedó como capítulo 1.', 'info');
}

function actualizarContador() {
  if (!obra) return;
  const cap = obra.capitulos[capActual];
  const palabras = contarPalabras(cap.contenido);
  let texto = plural(palabras, 'palabra', 'palabras') + ' · ' + minutosDeLectura(palabras) + ' min de lectura';
  if (modoMulti) {
    const total = obra.capitulos.reduce((s, c, i) => s + (i === capActual ? palabras : contarPalabras(c.contenido)), 0);
    texto += ' · obra completa: ' + plural(total, 'palabra', 'palabras') + ', ' + minutosDeLectura(total) + ' min';
    const item = $('lista-capitulos').querySelector('[data-indice="' + capActual + '"] .cap-palabras');
    if (item) item.textContent = plural(palabras, 'palabra', 'palabras');
  }
  if (cap.contenido.length > LIMITES.contenido * 0.9) {
    texto += ' · ' + numero(cap.contenido.length) + ' de ' + numero(LIMITES.contenido) + ' caracteres';
  }
  $('contador-texto').textContent = texto;
}

// ---------- Formato del texto ----------

// Reemplaza un tramo del textarea dejando que Ctrl+Z lo deshaga cuando el navegador lo permite.
function reemplazar(inicio, fin, texto) {
  const area = $('cap-contenido');
  area.focus({ preventScroll: true });
  area.setSelectionRange(inicio, fin);
  let hecho = false;
  try { hecho = document.execCommand('insertText', false, texto); } catch { hecho = false; }
  if (!hecho || area.value.slice(inicio, inicio + texto.length) !== texto) {
    area.setRangeText(texto, inicio, fin, 'end');
    area.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function aplicarFormato(tipo) {
  if (!obra) return;
  const area = $('cap-contenido');
  const { selectionStart: inicio, selectionEnd: fin, value } = area;
  if (tipo === 'negrita') return envolver('**', inicio, fin, value);
  if (tipo === 'cursiva') return envolver('*', inicio, fin, value);
  if (tipo === 'subtitulo') return prefijarLineas('# ', /^#{1,2}\s+/, inicio, fin, value);
  if (tipo === 'cita') return prefijarLineas('> ', /^>\s?/, inicio, fin, value);
  if (tipo === 'separador') {
    const antes = value.slice(0, fin);
    const despues = value.slice(fin);
    const previo = !antes ? '' : antes.endsWith('\n\n') ? '' : antes.endsWith('\n') ? '\n' : '\n\n';
    const siguiente = despues.startsWith('\n\n') ? '' : despues.startsWith('\n') ? '\n' : '\n\n';
    const insercion = previo + '***' + siguiente;
    reemplazar(fin, fin, insercion);
    const cursor = fin + insercion.length;
    area.setSelectionRange(cursor, cursor);
  }
}

// formato.js exige que la marca toque letras: los espacios de los bordes quedan afuera.
function envolver(marca, inicio, fin, valor) {
  const area = $('cap-contenido');
  const seleccion = valor.slice(inicio, fin);
  if (!seleccion) {
    reemplazar(inicio, fin, marca + marca);
    area.setSelectionRange(inicio + marca.length, inicio + marca.length);
    return;
  }
  const yaTiene = (t) => t.length > marca.length * 2 && t.startsWith(marca) && t.endsWith(marca)
    && !(marca === '*' && t.startsWith('**') && !t.startsWith('***'));
  const lineas = seleccion.split('\n');
  const sacar = lineas.filter((l) => l.trim()).every((l) => yaTiene(l.trim()));
  const nuevo = lineas.map((l) => {
    const m = l.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!m[2]) return l;
    const centro = sacar ? m[2].slice(marca.length, -marca.length) : marca + m[2] + marca;
    return m[1] + centro + m[3];
  }).join('\n');
  reemplazar(inicio, fin, nuevo);
  area.setSelectionRange(inicio, inicio + nuevo.length);
}

function prefijarLineas(prefijo, patron, inicio, fin, valor) {
  const area = $('cap-contenido');
  const desde = valor.lastIndexOf('\n', inicio - 1) + 1;
  // Si la selección termina justo al principio de una línea, esa línea no cuenta.
  const finReal = fin > inicio && valor[fin - 1] === '\n' ? fin - 1 : fin;
  let hasta = valor.indexOf('\n', finReal);
  if (hasta === -1) hasta = valor.length;
  const lineas = valor.slice(desde, hasta).split('\n');
  const conTexto = lineas.filter((l) => l.trim());
  const sacar = conTexto.length > 0 && conTexto.every((l) => patron.test(l.trimStart()));
  const nuevo = lineas.map((l) => {
    if (!l.trim()) return lineas.length === 1 ? prefijo : l;
    const sinMarca = l.trimStart().replace(patron, '');
    return sacar ? sinMarca : prefijo + sinMarca;
  }).join('\n');
  reemplazar(desde, hasta, nuevo);
  if (lineas.length === 1 && !lineas[0].trim()) area.setSelectionRange(desde + nuevo.length, desde + nuevo.length);
  else area.setSelectionRange(desde, desde + nuevo.length);
}

function alPegar(e) {
  const crudo = e.clipboardData?.getData('text/plain');
  if (!crudo) return;
  const limpio = normalizarTexto(crudo);
  if (limpio === crudo) return; // nada que arreglar: que pegue el navegador
  e.preventDefault();
  const area = $('cap-contenido');
  reemplazar(area.selectionStart, area.selectionEnd, limpio);
}

async function leerTexto(archivo) {
  const bytes = await archivo.arrayBuffer();
  let texto = new TextDecoder('utf-8').decode(bytes);
  // Los .txt viejos de Windows vienen en ANSI: si hay caracteres rotos, probamos así.
  if (texto.includes('\ufffd')) {
    try { texto = new TextDecoder('windows-1252').decode(bytes); } catch { /* nos quedamos con UTF-8 */ }
  }
  return texto;
}

async function importarArchivo(archivo) {
  if (!obra) return;
  if (archivo.size > 6 * 1024 * 1024) return aviso('Ese archivo es demasiado grande para un capítulo.', 'error');
  let texto;
  try {
    texto = await leerTexto(archivo);
  } catch {
    return aviso('No se pudo leer el archivo.', 'error');
  }
  // Markdown: más de dos # se ven como subtítulo chico.
  texto = normalizarTexto(texto).replace(/^#{3,}\s+/gm, '## ').trim();
  if (!texto) return aviso('El archivo está vacío.', 'alerta');

  const cap = obra.capitulos[capActual];
  let modo = 'reemplazar';
  if (cap.contenido.trim()) {
    modo = await preguntar({
      titulo: 'Importar «' + archivo.name + '»',
      mensaje: ['El archivo tiene ' + plural(contarPalabras(texto), 'palabra', 'palabras') + ' y este '
        + (modoMulti ? 'capítulo' : 'texto') + ' ya tiene contenido. ¿Qué hacemos?'],
      botones: [
        { valor: null, texto: 'Cancelar' },
        { valor: 'reemplazar', texto: 'Reemplazar lo que hay', tipo: 'peligro' },
        { valor: 'agregar', texto: 'Agregar al final', tipo: 'primario' },
      ],
      foco: 2,
    });
    if (!modo || !obra) return;
  }
  const area = $('cap-contenido');
  if (modo === 'agregar') {
    const base = area.value.replace(/\s+$/, '');
    reemplazar(base.length, area.value.length, '\n\n' + texto);
  } else {
    reemplazar(0, area.value.length, texto);
  }
  if (!obra.titulo.trim()) {
    obra.titulo = archivo.name.replace(/\.(txt|md)$/i, '').replace(/[_]+/g, ' ').trim().slice(0, LIMITES.titulo);
    $('campo-titulo').value = obra.titulo;
  }
  if (area.value.length > LIMITES.contenido) {
    marcarError('contenido', 'El texto supera el máximo de ' + numero(LIMITES.contenido) + ' caracteres. Dividilo en capítulos.');
  }
  aviso('Texto importado.', 'ok');
}

// ---------- Portada ----------

function dibujarPortada() {
  const img = $('portada-img');
  const fuente = urlPortadaLocal && portadaNueva ? urlPortadaLocal : (!portadaQuitada && obra.portada && srcPortada(obra.portada)) || null;
  if (fuente) {
    img.src = fuente;
    img.hidden = false;
    $('portada-zona-texto').textContent = 'Tocá para cambiar la imagen';
  } else {
    img.removeAttribute('src');
    img.hidden = true;
    $('portada-zona-texto').textContent = 'Tocá para elegir una imagen o arrastrala acá';
  }
  $('portada-zona').classList.toggle('con-imagen', !!fuente);
  $('portada-quitar').hidden = !fuente;
  $('portada-cambiar').textContent = fuente ? 'Cambiar imagen' : 'Elegir imagen';
  const info = $('portada-info');
  if (portadaNueva) info.textContent = 'Lista (' + Math.round(portadaNueva.size / 1024) + ' KB). Se sube al guardar.';
  else if (portadaQuitada) info.textContent = 'Se quita al guardar.';
  else info.textContent = obra.portada ? '' : 'Vertical (3:4) queda mejor. Se achica sola.';
  programarVista();
}

async function elegirPortada(archivo) {
  if (!obra) return;
  limpiarError('portada');
  $('portada-info').textContent = 'Preparando la imagen…';
  try {
    const { blob } = await achicarImagen(archivo);
    if (!obra) return;
    if (urlPortadaLocal) URL.revokeObjectURL(urlPortadaLocal);
    portadaNueva = blob;
    portadaQuitada = false;
    urlPortadaLocal = URL.createObjectURL(blob);
    dibujarPortada();
    mostrarEstado('Cambios sin guardar', 'alerta');
  } catch (e) {
    if (!obra) return;
    dibujarPortada();
    marcarError('portada', e.message);
  }
}

function quitarPortada() {
  if (!obra) return;
  if (urlPortadaLocal) URL.revokeObjectURL(urlPortadaLocal);
  urlPortadaLocal = null;
  portadaNueva = null;
  portadaQuitada = !!obra.portada;
  dibujarPortada();
  if (hayCambiosSinGuardar()) mostrarEstado('Cambios sin guardar', 'alerta');
  $('portada-cambiar').focus();
}

// Se llama después de guardar la obra: una obra nueva necesita su id antes de tener portada.
async function sincronizarPortada() {
  if (portadaNueva) {
    const enviada = portadaNueva;
    const respuesta = await api.subirPortada(obra.id, enviada);
    if (esPortadaValida(respuesta?.portada)) {
      obra.portada = respuesta.portada;
      recordarPortada(respuesta.portada, enviada);
    }
    if (portadaNueva === enviada) {
      portadaNueva = null;
      if (urlPortadaLocal) URL.revokeObjectURL(urlPortadaLocal);
      urlPortadaLocal = null;
    }
  } else if (portadaQuitada) {
    if (obra.portada) await api.quitarPortada(obra.id);
    obra.portada = null;
    portadaQuitada = false;
  }
  dibujarPortada();
}

// ---------- Vista previa ----------

function elegirPestana(vista) {
  pestanaVista = vista;
  $('pestana-escribir').setAttribute('aria-selected', String(!vista));
  $('pestana-vista').setAttribute('aria-selected', String(vista));
  $('pestana-escribir').tabIndex = vista ? -1 : 0;
  $('pestana-vista').tabIndex = vista ? 0 : -1;
  $('vista-editor').classList.toggle('mostrando-vista', vista);
  if (vista && obra) actualizarVista();
}

const vistaVisible = () => ESCRITORIO.matches || pestanaVista;

function programarVista() {
  clearTimeout(temporizadorVista);
  temporizadorVista = setTimeout(actualizarVista, 200);
}

function actualizarVista() {
  if (!obra || !vistaVisible()) return;
  const tema = temaPorId(obra.categoria);
  const tipo = tipoPorId(obra.tipo);
  const cap = obra.capitulos[capActual];

  const fuente = urlPortadaLocal && portadaNueva ? urlPortadaLocal : (!portadaQuitada && obra.portada && srcPortada(obra.portada)) || null;
  $('vp-portada-caja').hidden = !fuente;
  if (fuente) $('vp-portada').src = fuente;
  else $('vp-portada').removeAttribute('src');

  $('vp-meta').textContent = (obra.categoria ? tema.icono + ' ' + tema.nombre + ' · ' : '') + tipo.nombre;
  $('vp-titulo').textContent = obra.titulo.trim() || 'Sin título';
  $('vp-sinopsis').textContent = obra.sinopsis.trim();
  $('vp-sinopsis').hidden = !obra.sinopsis.trim();
  $('vp-aviso').hidden = !obra.advertencia.trim();
  $('vp-aviso').textContent = 'Aviso de contenido: ' + obra.advertencia.trim();
  $('vp-capitulo').hidden = !modoMulti;
  $('vp-capitulo').textContent = 'Capítulo ' + (capActual + 1) + (cap.titulo.trim() ? ': ' + cap.titulo.trim() : '');

  // Única entrada de HTML al DOM: la salida de renderizar(), que escapa todo.
  const html = renderizar(cap.contenido);
  const destino = $('vp-texto');
  if (html) destino.innerHTML = html;
  else destino.replaceChildren(el('p', { clase: 'vp-vacio', texto: 'Todavía no hay texto.' }));
}

// ---------- Validación ----------

const CAMPOS = {
  titulo: ['campo-titulo', 'error-titulo'],
  tema: ['campo-tema', 'error-tema'],
  sinopsis: ['campo-sinopsis', 'error-sinopsis'],
  advertencia: ['campo-advertencia', 'error-advertencia'],
  etiquetas: ['campo-etiqueta', 'error-etiquetas'],
  capTitulo: ['cap-titulo', 'error-cap-titulo'],
  contenido: ['cap-contenido', 'error-contenido'],
  capitulos: ['boton-agregar-capitulo', 'error-capitulos'],
  portada: ['portada-zona', 'error-portada'],
};

function marcarError(campo, mensaje) {
  const [idCampo, idError] = CAMPOS[campo];
  const nodoError = $(idError);
  nodoError.textContent = mensaje;
  nodoError.hidden = false;
  $(idCampo).setAttribute('aria-invalid', 'true');
}

function limpiarError(campo) {
  if (!CAMPOS[campo]) return;
  const [idCampo, idError] = CAMPOS[campo];
  if ($(idCampo).getAttribute('aria-invalid') !== 'true') return;
  $(idCampo).removeAttribute('aria-invalid');
  $(idError).hidden = true;
  $(idError).textContent = '';
}

function limpiarTodosLosErrores() {
  for (const campo of Object.keys(CAMPOS)) limpiarError(campo);
}

function validar(destino) {
  const errores = [];
  const titulo = obra.titulo.trim();
  if (!titulo) errores.push({ campo: 'titulo', mensaje: 'Poné un título.' });
  else if (titulo.length > LIMITES.titulo) errores.push({ campo: 'titulo', mensaje: 'El título puede tener hasta ' + LIMITES.titulo + ' caracteres (tiene ' + titulo.length + ').' });
  if (!IDS_TEMAS.includes(obra.categoria)) errores.push({ campo: 'tema', mensaje: 'Elegí una temática.' });
  // El selector de tipo solo ofrece valores válidos; por las dudas, caemos en el primero.
  if (!IDS_TIPOS.includes(obra.tipo)) obra.tipo = TIPOS[0].id;
  if (obra.sinopsis.trim().length > LIMITES.sinopsis) errores.push({ campo: 'sinopsis', mensaje: 'La sinopsis puede tener hasta ' + LIMITES.sinopsis + ' caracteres.' });
  if (obra.advertencia.trim().length > LIMITES.advertencia) errores.push({ campo: 'advertencia', mensaje: 'El aviso puede tener hasta ' + LIMITES.advertencia + ' caracteres.' });
  if (obra.etiquetas.length > LIMITES.etiquetas || obra.etiquetas.some((t) => t.length > LIMITES.etiqueta)) {
    errores.push({ campo: 'etiquetas', mensaje: 'Hasta ' + LIMITES.etiquetas + ' etiquetas de ' + LIMITES.etiqueta + ' letras como máximo.' });
  } else if ($('campo-etiqueta').value.trim()) {
    // Quedó escrita una etiqueta que no entró (muy larga o sobra): mejor avisar que perderla.
    errores.push({ campo: 'etiquetas', mensaje: 'La etiqueta «' + $('campo-etiqueta').value.trim() + '» no se pudo agregar: acortala o borrala.' });
  }
  if (obra.capitulos.length < 1 || obra.capitulos.length > LIMITES.capitulos) {
    errores.push({ campo: 'capitulos', mensaje: 'La obra tiene que tener entre 1 y ' + LIMITES.capitulos + ' capítulos.' });
  }
  obra.capitulos.forEach((c, i) => {
    const donde = modoMulti ? 'El capítulo ' + (i + 1) : 'El texto';
    if (c.titulo.trim().length > LIMITES.tituloCapitulo) {
      errores.push({ campo: 'capTitulo', capitulo: i, mensaje: 'El título del capítulo ' + (i + 1) + ' puede tener hasta ' + LIMITES.tituloCapitulo + ' caracteres.' });
    }
    if (c.contenido.length > LIMITES.contenido) {
      errores.push({ campo: 'contenido', capitulo: i, mensaje: donde + ' supera el máximo de ' + numero(LIMITES.contenido) + ' caracteres. Dividilo en capítulos.' });
    } else if (destino === 'publicada' && !c.contenido.trim()) {
      // No lo pide el contrato, pero publicar algo vacío siempre es un descuido.
      errores.push({ campo: 'contenido', capitulo: i, mensaje: donde + ' está vacío. Escribí algo antes de publicar (o guardalo como borrador).' });
    }
  });
  return errores;
}

function mostrarErrores(errores) {
  limpiarTodosLosErrores();
  elegirPestana(false);
  // Los errores de un capítulo se ven en el capítulo: abrimos el primero que falla.
  const deCapitulo = errores.find((e) => e.capitulo !== undefined);
  if (deCapitulo) {
    if (deCapitulo.campo === 'capTitulo' && !modoMulti) modoMulti = true;
    if (deCapitulo.capitulo !== capActual || deCapitulo.campo === 'capTitulo') mostrarCapitulo(deCapitulo.capitulo, false);
  }
  const vistos = new Set();
  for (const e of errores) {
    if (e.capitulo !== undefined && e.capitulo !== capActual) continue;
    if (vistos.has(e.campo)) continue;
    vistos.add(e.campo);
    marcarError(e.campo, e.mensaje);
  }
  const primero = errores.find((e) => vistos.has(e.campo));
  if (primero) {
    const nodo = primero.campo === 'tema'
      ? document.querySelector('#selector-tema input[name="categoria"]')
      : $(CAMPOS[primero.campo][0]);
    nodo?.focus({ preventScroll: true });
    (primero.campo === 'tema' ? $('campo-tema') : nodo)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  mostrarEstado(errores.length === 1 ? errores[0].mensaje : 'Hay ' + errores.length + ' cosas para revisar: están marcadas en rojo.', 'error');
}

// ---------- Guardado ----------

function armarCuerpo(destino) {
  return {
    titulo: obra.titulo.trim(),
    tipo: obra.tipo,
    categoria: obra.categoria,
    sinopsis: obra.sinopsis.trim(),
    etiquetas: [...obra.etiquetas],
    advertencia: obra.advertencia.trim(),
    color: obra.color,
    estado: destino,
    destacada: obra.destacada,
    capitulos: obra.capitulos.map((c) => ({ titulo: c.titulo.trim(), contenido: c.contenido })),
  };
}

function bloquearBotones(bloquear) {
  for (const id of ['boton-guardar', 'boton-publicar']) {
    $(id).disabled = bloquear;
    $(id).setAttribute('aria-busy', String(bloquear));
  }
}

const CAMBIO_AJENO = 'cambio-ajeno';

// Devuelve true si la obra quedó guardada en el repositorio.
async function guardar(destino) {
  const resultado = await guardarUnaVez(destino, false);
  if (resultado !== CAMBIO_AJENO) return resultado;
  // Otra pestaña u otro aparato guardó esta obra mientras estaba abierta acá: no se pisa sin preguntar.
  const obraEnConflicto = obra;
  const eleccion = await preguntar({
    titulo: 'Esta obra cambió en otro lado',
    mensaje: [
      'Mientras la tenías abierta, se guardó otra versión desde otra pestaña o aparato. Si guardás la tuya, esa otra versión se pierde.',
      'Si no estás segura, tocá "No guardar": tus cambios quedan en este navegador y podés abrir la obra en otra pestaña para comparar.',
    ],
    botones: [{ valor: null, texto: 'No guardar' }, { valor: 'pisar', texto: 'Guardar mi versión', tipo: 'peligro' }],
  });
  if (!obra || obra !== obraEnConflicto) return false;
  if (eleccion !== 'pisar') {
    mostrarEstado('No se guardó: la obra cambió en otro lado. Tus cambios siguen acá.', 'error');
    return false;
  }
  return guardarUnaVez(destino, true);
}

async function guardarUnaVez(destino, forzar) {
  if (!obra || guardando) return false;
  if (destino !== 'publicada') destino = 'borrador';
  const pendiente = $('campo-etiqueta').value.trim();
  if (pendiente) agregarEtiqueta(pendiente);

  const errores = validar(destino);
  if (errores.length) { mostrarErrores(errores); return false; }
  limpiarTodosLosErrores();

  // Con `forzar` la autora ya confirmó en el primer intento.
  if (destino === 'borrador' && obra.estado === 'publicada' && !forzar) {
    const ok = await preguntar({
      titulo: '¿Pasar a borrador?',
      mensaje: ['Los lectores dejan de verla y su enlace va a mostrar "no encontrada" hasta que la vuelvas a publicar. Tus cambios se guardan igual.'],
      botones: [{ valor: null, texto: 'Cancelar' }, { valor: 'si', texto: 'Pasar a borrador', tipo: 'primario' }],
    });
    if (!ok || !obra) return false;
  }

  guardando = true;
  bloquearBotones(true);
  mostrarEstado(destino === 'publicada' && obra.estado !== 'publicada' ? 'Publicando…' : 'Guardando…');
  const estadoAnterior = obra.estado;
  const eraNueva = !obra.id;
  const cuerpo = armarCuerpo(destino);
  if (eraNueva) cuerpo.id = obra.idNuevo;
  if (forzar) cuerpo.forzar = true;
  const enviado = serializar();
  const obraGuardada = obra;

  try {
    const respuesta = eraNueva ? await api.crear(cuerpo) : await api.reemplazar(obra.id, cuerpo);
    if (obra !== obraGuardada) return true; // salió del editor mientras guardaba
    const h = respuesta?.historia;
    if (!h?.id) throw new Error('No llegó la obra guardada.');
    obra.id = h.id;
    obra.slug = h.slug || obra.slug;
    obra.estado = h.estado === 'publicada' ? 'publicada' : 'borrador';
    if (h.portada !== undefined) obra.portada = esPortadaValida(h.portada) ? h.portada : null;
    instantanea = enviado;
    sucio = serializar() !== instantanea; // si siguió escribiendo mientras guardaba, sigue sucio
    if (eraNueva) {
      borrarCopiaLocal('nueva');
      history.replaceState(null, '', rutaDelEditor());
    }

    let errorPortada = null;
    try {
      await sincronizarPortada();
    } catch (e) {
      errorPortada = e;
    }
    actualizarCabecera();
    if (!hayCambiosSinGuardar()) borrarCopiaLocal();
    else guardarCopiaLocal();

    if (errorPortada) {
      mostrarEstado('La obra se guardó, pero la portada no: ' + errorPortada.message, 'error');
    } else if (sucio) {
      mostrarEstado('Guardado a las ' + hora() + ', pero hay cambios nuevos sin guardar.', 'alerta');
    } else {
      mostrarEstado(obra.estado === 'publicada'
        ? 'Publicada. Guardado a las ' + hora() + '. ' + DEMORA_SITIO
        : 'Borrador guardado a las ' + hora() + '.', 'ok');
    }
    if (obra.estado === 'publicada' && estadoAnterior !== 'publicada') festejarPublicacion();
    else if (obra.estado === 'borrador' && estadoAnterior === 'publicada') aviso('Pasó a borrador: deja de verse en el sitio en más o menos un minuto.', 'info');
    return !errorPortada;
  } catch (e) {
    if (obra !== obraGuardada) return false;
    if (e.datos?.cambioAjeno) {
      guardarCopiaLocal();
      return CAMBIO_AJENO;
    }
    if (e.estado === 401) {
      mostrarEstado('Tu sesión venció. Entrá de nuevo y tocá Guardar otra vez: no se perdió nada.', 'error');
    } else if (esErrorDeSesion(e)) {
      mostrarEstado('Hay que conectar el panel con GitHub. Cuando lo hagas, tocá Guardar otra vez: no se perdió nada.', 'error');
    } else {
      mostrarEstado('No se guardó: ' + e.message, 'error');
      aviso('No se guardó: ' + e.message, 'error');
    }
    guardarCopiaLocal();
    return false;
  } finally {
    guardando = false;
    bloquearBotones(false);
  }
}

async function festejarPublicacion() {
  const slug = obra.slug;
  const eleccion = await preguntar({
    titulo: '¡Publicada!',
    mensaje: ['Su dirección es:', el('p', { clase: 'enlace-destacado', texto: enlaceDeObra(slug) }),
      DEMORA_SITIO + ' Copiá el enlace para compartirlo en Instagram.'],
    botones: [
      { valor: null, texto: 'Listo' },
      { valor: 'ver', texto: 'Ver en el sitio' },
      { valor: 'copiar', texto: 'Copiar enlace', tipo: 'primario' },
    ],
    foco: 2,
  });
  if (eleccion === 'copiar') copiarEnlace(slug);
  if (eleccion === 'ver') window.open(urlHistoria(slug), '_blank', 'noopener,noreferrer');
}

// ---------- Copia local (autoguardado en el navegador) ----------

const claveLocal = (id = obra?.id) => PREFIJO_LOCAL + (id || 'nueva');

function guardarCopiaLocal() {
  if (!abierto || !obra || !sucio) return;
  const datos = serializar();
  if (datos === ultimaCopiaLocal) return;
  try {
    // Una obra nueva lleva su id elegido: si se recupera la copia, se sigue guardando sobre la misma.
    const idNuevo = obra.id ? undefined : obra.idNuevo;
    localStorage.setItem(claveLocal(), JSON.stringify({ version: 1, guardadoEn: new Date().toISOString(), modoMulti, idNuevo, datos: JSON.parse(datos) }));
    ultimaCopiaLocal = datos;
  } catch {
    // Sin espacio o modo privado: no frenamos a nadie, pero lo decimos una vez.
    if (ultimaCopiaLocal !== 'sin-espacio') aviso('No se pudo guardar una copia en este navegador. Tocá Guardar seguido.', 'alerta');
    ultimaCopiaLocal = 'sin-espacio';
  }
}

function borrarCopiaLocal(id) {
  try { localStorage.removeItem(claveLocal(id)); } catch { /* sin almacenamiento */ }
  ultimaCopiaLocal = '';
}

let copiaPendiente = null;

function ofrecerCopiaLocal() {
  copiaPendiente = null;
  let copia = null;
  try { copia = JSON.parse(localStorage.getItem(claveLocal()) || 'null'); } catch { copia = null; }
  if (!copia?.datos || !Array.isArray(copia.datos.capitulos)) return;
  const normalizada = normalizarCopia(copia.datos);
  if (JSON.stringify(normalizada) === instantanea) { borrarCopiaLocal(); return; }
  copiaPendiente = { datos: normalizada, modoMulti: !!copia.modoMulti, idNuevo: ES_ID.test(String(copia.idNuevo)) ? copia.idNuevo : null };
  const cuando = fechaYHora(copia.guardadoEn);
  $('editor-recuperar-texto').textContent = (obra.id
    ? 'Encontramos cambios de esta obra que no llegaron a guardarse'
    : 'Encontramos una obra nueva que no llegó a guardarse')
    + (cuando ? ' (' + cuando + ')' : '') + ' — «' + (normalizada.titulo.trim() || 'Sin título') + '». ¿La recuperás?';
  $('editor-recuperar').hidden = false;
}

// La copia viene del almacenamiento del navegador: la pasamos por el mismo molde que lo guardado.
function normalizarCopia(d) {
  const base = desdeServidor({ ...d, id: 'x', capitulos: (d.capitulos || []).map((c, i) => ({ n: i + 1, ...c })) });
  return datosEditables(base);
}

function recuperarCopiaLocal() {
  if (!obra || !copiaPendiente) return;
  Object.assign(obra, copiaPendiente.datos);
  if (!obra.id && copiaPendiente.idNuevo) obra.idNuevo = copiaPendiente.idNuevo;
  modoMulti = copiaPendiente.modoMulti || obra.capitulos.length > 1;
  capActual = 0;
  copiaPendiente = null;
  $('editor-recuperar').hidden = true;
  volcarFormulario();
  sucio = serializar() !== instantanea;
  mostrarEstado('Recuperado. Todavía no está guardado: tocá Guardar.', 'alerta');
  $('campo-titulo').focus();
}

async function descartarCopiaLocalVisible() {
  const ok = await preguntar({
    titulo: '¿Descartar la copia?',
    mensaje: ['Se borra lo que no se había guardado. No se puede deshacer.'],
    botones: [{ valor: null, texto: 'Cancelar' }, { valor: 'si', texto: 'Descartar', tipo: 'peligro' }],
  });
  if (!ok) return;
  borrarCopiaLocal();
  copiaPendiente = null;
  $('editor-recuperar').hidden = true;
  $('campo-titulo').focus();
}
