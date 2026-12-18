// Piezas de interfaz compartidas por las pantallas del panel: crear nodos
// sin innerHTML, avisos flotantes, el diálogo de confirmación y utilidades
// de texto. Todo dato de la API o del formulario entra al DOM como texto.

import { urlDe, urlHistoria } from '../js/config.js';
import { ES_PORTADA } from '../js/publicar.js';

export const $ = (id) => document.getElementById(id);

// Crea un elemento. Los hijos que no son nodos entran como texto, nunca como HTML.
export function el(etiqueta, atributos = {}, ...hijos) {
  const nodo = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos)) {
    if (valor === null || valor === undefined || valor === false) continue;
    if (clave === 'clase') nodo.className = valor;
    else if (clave === 'texto') nodo.textContent = valor;
    else if (clave.startsWith('al') && typeof valor === 'function') nodo.addEventListener(clave.slice(2).toLowerCase(), valor);
    else nodo.setAttribute(clave, valor === true ? '' : String(valor));
  }
  for (const hijo of hijos.flat()) {
    if (hijo === null || hijo === undefined || hijo === false) continue;
    nodo.append(hijo instanceof Node ? hijo : String(hijo));
  }
  return nodo;
}

export const esColor = (valor) => typeof valor === 'string' && /^#[0-9a-f]{6}$/i.test(valor);

// La portada es una ruta del propio sitio (datos/portadas/…); cualquier otra cosa se ignora.
export const esPortadaValida = (valor) => typeof valor === 'string' && ES_PORTADA.test(valor);

// GitHub Pages tarda cerca de un minuto en servir una imagen nueva: la que se
// acaba de subir se muestra desde la memoria del navegador hasta que recargue.
const portadasRecientes = new Map();
export function recordarPortada(ruta, blob) {
  if (!esPortadaValida(ruta) || !blob) return;
  if (portadasRecientes.has(ruta)) URL.revokeObjectURL(portadasRecientes.get(ruta));
  portadasRecientes.set(ruta, URL.createObjectURL(blob));
}
export const srcPortada = (ruta) => portadasRecientes.get(ruta) || urlDe(ruta);

export function sinAcentos(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

const formatoEntero = new Intl.NumberFormat('es-AR');
export const numero = (n) => formatoEntero.format(Number(n) || 0);

const formatoFecha = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
const formatoHora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit' });
export function fecha(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : formatoFecha.format(d);
}
export function hora(d = new Date()) {
  return formatoHora.format(d);
}
export function fechaYHora(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hoy = new Date();
  const mismoDia = d.toDateString() === hoy.toDateString();
  return (mismoDia ? 'hoy' : formatoFecha.format(d)) + ' a las ' + formatoHora.format(d);
}

export const plural = (n, uno, varios) => numero(n) + ' ' + (Number(n) === 1 ? uno : varios);

export const enlaceDeObra = (slug) => urlHistoria(slug);

// Después de cada commit, GitHub Pages tarda en mostrar el cambio.
export const DEMORA_SITIO = 'Aparece en el sitio en más o menos un minuto.';

// ---------- Texto pegado o importado ----------

// Word y otros editores traen espacios duros, caracteres invisibles y cada
// párrafo en una sola línea. Lo dejamos en el formato de formato.js:
// párrafos separados por una línea en blanco.
export function normalizarTexto(texto) {
  let t = String(texto ?? '')
    .replace(/\r\n?|\u2028|\u2029|\u000b|\f/g, '\n')
    .replace(/[\u00a0\u2007\u2009\u200a\u202f\u205f\u3000]/g, ' ')
    .replace(/[\u200b\u00ad\ufeff]/g, '') // invisibles (no tocamos \u200d: arma emojis)
    .replace(/\t+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .replace(/ +\n/g, '\n')
    .replace(/\n +/g, '\n')
    .replace(/\n{3,}/g, '\n\n');

  // Sin líneas en blanco y con líneas largas es prosa copiada de Word: cada
  // salto es un párrafo. Con líneas cortas (poemas, chats) se respetan los saltos.
  if (!/\n\n/.test(t)) {
    const lineas = t.split('\n').filter((l) => l.trim());
    if (lineas.length > 1) {
      const promedio = lineas.reduce((suma, l) => suma + l.length, 0) / lineas.length;
      if (promedio > 80) t = t.replace(/\n/g, '\n\n');
    }
  }
  return t;
}

// ---------- Avisos flotantes ----------

export function aviso(texto, tipo = 'info', accion = null) {
  const caja = $('avisos');
  const nodo = el('div', { clase: 'aviso aviso-' + tipo, role: tipo === 'error' ? 'alert' : null },
    el('span', { texto }));
  const quitar = () => nodo.remove();
  if (accion) {
    nodo.append(el('button', {
      type: 'button', clase: 'aviso-accion', texto: accion.texto,
      alClick: () => { quitar(); accion.alHacer(); },
    }));
  }
  nodo.append(el('button', { type: 'button', clase: 'aviso-cerrar', 'aria-label': 'Cerrar aviso', texto: '×', alClick: quitar }));
  caja.append(nodo);
  setTimeout(quitar, tipo === 'error' ? 9000 : accion ? 8000 : 4500);
}

// ---------- Diálogo ----------

let cerrarDialogoActual = null;

// Abre el diálogo y resuelve con el `valor` del botón elegido, o null si se
// cancela (Escape, "Cancelar"). `palabra` exige escribir algo para habilitar
// los botones marcados con requierePalabra: es el gesto claro para borrar.
export function preguntar({ titulo, mensaje = [], botones, palabra = null, foco = null }) {
  if (cerrarDialogoActual) cerrarDialogoActual(null);
  const dialogo = $('dialogo');
  const cuerpo = $('dialogo-cuerpo');
  const cajaBotones = $('dialogo-botones');
  const cajaPalabra = $('dialogo-palabra-caja');
  const inputPalabra = $('dialogo-palabra');
  const anterior = document.activeElement;

  $('dialogo-titulo').textContent = titulo;
  cuerpo.replaceChildren(...[].concat(mensaje).map((m) => (m instanceof Node ? m : el('p', { texto: m }))));
  cajaBotones.replaceChildren();

  return new Promise((resolver) => {
    let cerrado = false;
    const nodosBotones = [];
    const requieren = [];

    const cerrar = (valor) => {
      if (cerrado) return;
      cerrado = true;
      cerrarDialogoActual = null;
      dialogo.removeEventListener('cancel', alCancelar);
      dialogo.removeEventListener('keydown', alTecla);
      inputPalabra.removeEventListener('input', alEscribir);
      if (dialogo.open) {
        try { dialogo.close(); } catch { dialogo.removeAttribute('open'); }
      }
      dialogo.removeAttribute('open');
      if (anterior && typeof anterior.focus === 'function' && document.contains(anterior)) anterior.focus();
      resolver(valor);
    };
    const alCancelar = (e) => { e.preventDefault(); cerrar(null); };
    const alTecla = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); cerrar(null); }
      if (e.key === 'Enter' && e.target === inputPalabra) {
        e.preventDefault();
        const habilitado = requieren.find((b) => !b.disabled);
        if (habilitado) habilitado.click();
      }
    };
    const palabraOk = () => !palabra || sinAcentos(inputPalabra.value.trim()) === sinAcentos(palabra.valor);
    const alEscribir = () => { for (const b of requieren) b.disabled = !palabraOk(); };

    for (const b of botones) {
      const nodo = el('button', {
        type: 'button',
        clase: 'boton ' + (b.tipo === 'primario' ? 'boton-primario' : b.tipo === 'peligro' ? 'boton-peligro' : 'boton-fantasma'),
        texto: b.texto,
        alClick: () => cerrar(b.valor ?? null),
      });
      if (b.requierePalabra) { nodo.disabled = true; requieren.push(nodo); }
      nodosBotones.push(nodo);
      cajaBotones.append(nodo);
    }

    if (palabra) {
      cajaPalabra.hidden = false;
      $('dialogo-palabra-label').textContent = palabra.texto;
      inputPalabra.value = '';
      inputPalabra.addEventListener('input', alEscribir);
    } else {
      cajaPalabra.hidden = true;
    }

    dialogo.addEventListener('cancel', alCancelar);
    dialogo.addEventListener('keydown', alTecla);
    cerrarDialogoActual = cerrar;
    if (typeof dialogo.showModal === 'function') {
      try { dialogo.showModal(); } catch { dialogo.setAttribute('open', ''); }
    } else {
      dialogo.setAttribute('open', '');
    }

    // El foco arranca en la opción segura (o donde hay que escribir), nunca en "borrar".
    const destino = palabra ? inputPalabra
      : nodosBotones[foco ?? botones.findIndex((b) => b.tipo !== 'peligro')] || nodosBotones[0];
    if (destino) destino.focus();
  });
}

// ---------- Portapapeles ----------

export async function copiarTexto(texto) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch { /* probamos el método viejo */ }
  const area = el('textarea', { readonly: true, 'aria-hidden': 'true', clase: 'fuera-de-pantalla' });
  area.value = texto;
  document.body.append(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  area.remove();
  return ok;
}

// Copia el enlace de una obra; si el navegador no deja, lo muestra para copiar a mano.
export async function copiarEnlace(slug) {
  // Solo las obras publicadas tienen página: los borradores no ofrecen enlace.
  const enlace = enlaceDeObra(slug);
  if (await copiarTexto(enlace)) {
    aviso('Enlace copiado. Pegalo en tu historia o tu bio de Instagram.', 'ok');
    return;
  }
  const campo = el('input', { type: 'text', readonly: true, clase: 'enlace-manual', 'aria-label': 'Enlace de la obra' });
  campo.value = enlace;
  const promesa = preguntar({
    titulo: 'Copiá el enlace',
    mensaje: [el('p', { texto: 'Tu navegador no dejó copiarlo solo. Mantené apretado el enlace y elegí Copiar.' }), campo],
    botones: [{ valor: 'ok', texto: 'Listo', tipo: 'primario' }],
  });
  campo.focus();
  campo.select();
  await promesa;
}
