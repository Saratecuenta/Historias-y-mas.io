// SaraTeCuenta — biblioteca: temáticas, filtros, "Seguí leyendo" y grilla.

import { CONFIG } from './config.js';
import { TEMAS, TEMA_MARCA, TIPOS, IDS_TEMAS, temaPorId } from './temas.js';
import {
  listarHistorias, leerProgreso, leerAjustes, crearTarjeta, crearPortada, crearDatos,
  aplicarPaleta, el, esNueva, portadaSegura,
} from './api.js';
import { iniciarAmbiente } from './ambiente.js';

const $ = (id) => document.getElementById(id);
const raiz = document.documentElement;

const nodos = {
  riel: $('riel-temas'),
  tipos: $('filtro-tipos'),
  buscador: $('buscador'),
  orden: $('orden'),
  grilla: $('grilla'),
  estado: $('estado'),
  contador: $('contador'),
  tituloGrilla: $('titulo-grilla'),
  destacada: $('destacada'),
  seguir: $('seguir-leyendo'),
  listaSeguir: $('lista-seguir'),
  frase: $('frase-tema'),
  lema: $('lema'),
  instagram: $('boton-instagram'),
  ambiente: $('ambiente'),
  metaColor: document.querySelector('meta[name="theme-color"]'),
};

const estado = {
  historias: [],
  tema: TEMA_MARCA.id,
  tipo: 'todos',
  busqueda: '',
  orden: 'recientes',
};

/* ---------- utilidades ---------- */

// Sin acentos ni mayúsculas: "fantasia" encuentra "Fantasía".
const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function temaDeUrl() {
  try {
    const t = new URLSearchParams(location.search).get('tema');
    return IDS_TEMAS.includes(t) ? t : TEMA_MARCA.id;
  } catch {
    return TEMA_MARCA.id;
  }
}

function reflejarEnUrl(tema) {
  try {
    const url = new URL(location.href);
    if (tema === TEMA_MARCA.id) url.searchParams.delete('tema');
    else url.searchParams.set('tema', tema);
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  } catch {
    /* sin history no pasa nada: la sección igual cambia */
  }
}

/* ---------- ambiente ---------- */

let detenerAmbiente = () => {};
const ambienteApagado = () => leerAjustes().ambiente === false;

function ponerAmbiente(temaId) {
  detenerAmbiente();
  if (ambienteApagado()) return;
  detenerAmbiente = iniciarAmbiente(nodos.ambiente, temaPorId(temaId).efecto, { tema: temaId });
}

/* ---------- tema activo ---------- */

let relojFrase = 0;
function aplicarTema(id, { animar = true } = {}) {
  const tema = temaPorId(id);
  estado.tema = tema.id;
  raiz.dataset.tema = tema.id;
  nodos.metaColor?.setAttribute('content', tema.fondo);

  clearTimeout(relojFrase);
  if (animar && nodos.frase.textContent !== tema.frase) {
    nodos.frase.classList.add('cambiando');
    relojFrase = setTimeout(() => {
      nodos.frase.textContent = tema.frase;
      nodos.frase.classList.remove('cambiando');
    }, 280);
  } else {
    nodos.frase.textContent = tema.frase;
  }

  for (const boton of nodos.riel.querySelectorAll('.chip-tema')) {
    const activo = boton.dataset.valor === tema.id;
    boton.setAttribute('aria-pressed', String(activo));
    if (activo && animar) boton.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }
  nodos.tituloGrilla.textContent = tema.id === TEMA_MARCA.id ? 'Todas las historias' : tema.nombre;
  reflejarEnUrl(tema.id);
  ponerAmbiente(tema.id);
}

/* ---------- riel y filtros ---------- */

function armarRiel() {
  const cuenta = new Map();
  for (const h of estado.historias) cuenta.set(h.categoria, (cuenta.get(h.categoria) || 0) + 1);
  const presentes = TEMAS.filter((t) => cuenta.has(t.id));

  nodos.riel.replaceChildren();
  // Con una sola temática el riel no aporta nada: queda solo "Todas".
  const opciones = [{ ...TEMA_MARCA, cantidad: estado.historias.length }, ...presentes.map((t) => ({ ...t, cantidad: cuenta.get(t.id) }))];
  for (const t of opciones) {
    const boton = el('button', 'chip-tema');
    boton.type = 'button';
    boton.dataset.tema = t.id;
    boton.dataset.valor = t.id;
    boton.setAttribute('aria-pressed', String(t.id === estado.tema));
    boton.append(el('span', 'chip-icono', t.icono), el('span', null, t.nombre), el('span', 'chip-cantidad', String(t.cantidad)));
    boton.querySelector('.chip-icono').setAttribute('aria-hidden', 'true');
    boton.setAttribute('aria-label', `${t.nombre}, ${t.cantidad} ${t.cantidad === 1 ? 'obra' : 'obras'}`);
    nodos.riel.append(boton);
  }
  nodos.riel.closest('.riel').hidden = presentes.length < 2;
}

function delTema() {
  return estado.tema === TEMA_MARCA.id ? estado.historias : estado.historias.filter((h) => h.categoria === estado.tema);
}

function armarTipos() {
  const presentes = new Set(delTema().map((h) => h.tipo));
  const tipos = TIPOS.filter((t) => presentes.has(t.id));
  if (estado.tipo !== 'todos' && !presentes.has(estado.tipo)) estado.tipo = 'todos';
  nodos.tipos.replaceChildren();
  nodos.tipos.hidden = tipos.length < 2;
  if (tipos.length < 2) return;
  for (const t of [{ id: 'todos', plural: 'Todo' }, ...tipos]) {
    const boton = el('button', 'chip-tipo', t.plural);
    boton.type = 'button';
    boton.dataset.valor = t.id;
    boton.setAttribute('aria-pressed', String(t.id === estado.tipo));
    nodos.tipos.append(boton);
  }
}

/* ---------- filtrado y orden ---------- */

function filtradas() {
  const q = normalizar(estado.busqueda.trim());
  let lista = delTema();
  if (estado.tipo !== 'todos') lista = lista.filter((h) => h.tipo === estado.tipo);
  if (q) {
    lista = lista.filter((h) => {
      const tema = temaPorId(h.categoria);
      const pajar = normalizar([h.titulo, h.sinopsis, tema.nombre, ...(Array.isArray(h.etiquetas) ? h.etiquetas : [])].join(' '));
      return q.split(/\s+/).every((palabra) => pajar.includes(palabra));
    });
  }
  const fecha = (h) => Date.parse(h.publicada || h.creada || '') || 0;
  return [...lista].sort((a, b) => (estado.orden === 'leidas' ? (b.vistas || 0) - (a.vistas || 0) || fecha(b) - fecha(a) : fecha(b) - fecha(a)));
}

/* ---------- pintar ---------- */

function crearDestacada(obra) {
  const tema = temaPorId(obra.categoria);
  const caja = el('article', 'obra-destacada');
  aplicarPaleta(caja, obra);

  const url = portadaSegura(obra.portada);
  if (url) {
    const fondo = el('img', 'destacada-fondo');
    fondo.src = url;
    fondo.alt = '';
    fondo.setAttribute('aria-hidden', 'true');
    caja.append(fondo);
  }

  const enlace = el('a', 'destacada-enlace');
  enlace.href = '/historia/' + encodeURIComponent(obra.slug);
  const portada = crearPortada(obra, { cargaDiferida: false });

  const cabeza = el('div', 'destacada-cabeza');
  const rotulo = obra.destacada ? 'Destacada' : esNueva(obra) ? 'Recién publicada' : 'Para empezar';
  cabeza.append(
    el('p', 'destacada-rotulo', `${rotulo} · ${tema.icono} ${tema.nombre}`),
    el('h3', 'destacada-titulo', obra.titulo || 'Sin título'),
  );

  const cuerpo = el('div', 'destacada-cuerpo');
  if (obra.sinopsis) cuerpo.append(el('p', 'destacada-sinopsis', obra.sinopsis));
  cuerpo.append(crearDatos(obra));
  if (obra.advertencia) {
    const marcas = el('div', 'tarjeta-marcas');
    marcas.append(el('span', 'insignia insignia-aviso', '⚠︎ ' + obra.advertencia));
    cuerpo.append(marcas);
  }
  // Es un <span> con aspecto de botón: todo el bloque ya es el enlace.
  cuerpo.append(el('span', 'boton boton-primario', 'Empezar a leer'));

  enlace.append(portada, cabeza, cuerpo);
  caja.append(enlace);
  return caja;
}

function pintarSeguir() {
  const progreso = leerProgreso();
  const porSlug = new Map(estado.historias.map((h) => [h.slug, h]));
  const empezadas = Object.entries(progreso)
    .filter(([slug, p]) => porSlug.has(slug) && p && Number(p.avance) > 0.01 && Number(p.avance) < 0.98)
    .sort((a, b) => (b[1].actualizado || 0) - (a[1].actualizado || 0))
    .slice(0, 8);

  nodos.listaSeguir.replaceChildren();
  nodos.seguir.hidden = empezadas.length === 0;
  for (const [slug, p] of empezadas) {
    const obra = porSlug.get(slug);
    const caps = Number(obra.numCapitulos) || 1;
    const cap = Math.min(caps, Math.max(1, Number(p.cap) || 1));
    const avance = Math.round(Math.min(1, Math.max(0, Number(p.avance) || 0)) * 100);

    const enlace = el('a', 'continuar');
    aplicarPaleta(enlace, obra);
    enlace.href = '/historia/' + encodeURIComponent(slug) + (caps > 1 ? `?cap=${cap}` : '');
    const texto = el('span', 'continuar-texto');
    const donde = caps > 1 ? `Capítulo ${cap} de ${caps} · ${avance}%` : `Vas por el ${avance}%`;
    const barra = el('span', 'barra-mini');
    const relleno = el('span');
    relleno.style.width = `${Math.max(4, avance)}%`;
    barra.append(relleno);
    barra.setAttribute('aria-hidden', 'true');
    texto.append(el('span', 'continuar-titulo', obra.titulo), el('span', 'continuar-donde', donde), barra);
    enlace.append(crearPortada(obra), texto);
    nodos.listaSeguir.append(enlace);
  }
}

function mostrarEstado(tipo, { mensaje } = {}) {
  nodos.estado.replaceChildren();
  nodos.estado.hidden = !tipo;
  if (!tipo) return;
  const icono = el('span', 'estado-icono');
  icono.setAttribute('aria-hidden', 'true');
  const titulo = el('p', 'estado-titulo');
  const texto = el('p', 'estado-texto');
  nodos.estado.append(icono, titulo, texto);

  if (tipo === 'vacio') {
    icono.append(el('span', 'pluma', '🪶'));
    titulo.textContent = 'Sara está escribiendo';
    titulo.classList.add('escribiendo');
    texto.textContent = 'Las primeras historias están en camino. Volvé pronto, que la vela sigue prendida.';
    if (urlInstagram()) {
      const ig = el('a', 'boton boton-primario', 'Avisame por Instagram');
      ig.href = urlInstagram();
      ig.target = '_blank';
      ig.rel = 'noopener';
      nodos.estado.append(ig);
    }
  } else if (tipo === 'sin-resultados') {
    icono.textContent = '🔎';
    titulo.textContent = 'No encontramos nada con eso';
    texto.textContent = 'Probá con otra palabra o mirá todas las historias de esta sección.';
    const limpiar = el('button', 'boton', 'Limpiar búsqueda');
    limpiar.type = 'button';
    limpiar.addEventListener('click', () => {
      estado.busqueda = '';
      estado.tipo = 'todos';
      nodos.buscador.value = '';
      armarTipos();
      pintar();
      nodos.buscador.focus();
    });
    nodos.estado.append(limpiar);
  } else if (tipo === 'error') {
    icono.textContent = '🕯️';
    titulo.textContent = 'Se apagó la vela';
    texto.textContent = mensaje || 'No pudimos traer las historias.';
    const reintentar = el('button', 'boton boton-primario', 'Reintentar');
    reintentar.type = 'button';
    reintentar.addEventListener('click', cargar);
    nodos.estado.append(reintentar);
  }
}

function pintar() {
  const lista = filtradas();
  const hayFiltro = Boolean(estado.busqueda.trim()) || estado.tipo !== 'todos';

  // La destacada solo cuando se está mirando la sección completa: con una
  // búsqueda, lo que importa es la lista de coincidencias.
  let destacada = null;
  if (!hayFiltro && lista.length > 0) destacada = lista.find((h) => h.destacada) || (estado.orden === 'recientes' ? lista[0] : null);
  nodos.destacada.replaceChildren();
  nodos.destacada.hidden = !destacada;
  if (destacada) nodos.destacada.append(crearDestacada(destacada));

  const resto = destacada ? lista.filter((h) => h !== destacada) : lista;
  nodos.grilla.replaceChildren();
  resto.forEach((obra, i) => {
    const tarjeta = crearTarjeta(obra);
    tarjeta.style.setProperty('--i', String(i));
    nodos.grilla.append(tarjeta);
  });
  nodos.grilla.setAttribute('aria-busy', 'false');

  const n = lista.length;
  nodos.contador.textContent = n === 1 ? '1 obra' : `${n} obras`;
  if (estado.historias.length === 0) mostrarEstado('vacio');
  else if (n === 0) mostrarEstado('sin-resultados');
  else mostrarEstado(null);
}

function pintarEsqueletos() {
  nodos.grilla.replaceChildren();
  nodos.grilla.setAttribute('aria-busy', 'true');
  for (let i = 0; i < 6; i++) {
    const t = el('div', 'tarjeta esqueleto');
    t.setAttribute('aria-hidden', 'true');
    const enlace = el('div', 'tarjeta-enlace');
    const cuerpo = el('div', 'tarjeta-cuerpo');
    cuerpo.append(el('span', 'linea corta'), el('span', 'linea gruesa'), el('span', 'linea'), el('span', 'linea'), el('span', 'linea corta'));
    enlace.append(el('div', 'portada'), cuerpo);
    t.append(enlace);
    nodos.grilla.append(t);
  }
  nodos.contador.textContent = 'Buscando historias…';
}

/* ---------- carga ---------- */

async function cargar() {
  mostrarEstado(null);
  pintarEsqueletos();
  try {
    // Con la sesión del panel abierta la API también devuelve borradores: la
    // biblioteca muestra siempre lo mismo que ven los lectores.
    estado.historias = (await listarHistorias()).filter((h) => h && typeof h.slug === 'string' && h.estado === 'publicada');
  } catch (error) {
    nodos.grilla.replaceChildren();
    nodos.grilla.setAttribute('aria-busy', 'false');
    nodos.contador.textContent = '';
    mostrarEstado('error', { mensaje: error.message });
    return;
  }
  // Un ?tema= de una temática sin obras publicadas vuelve a "Todas".
  if (estado.tema !== TEMA_MARCA.id && !estado.historias.some((h) => h.categoria === estado.tema)) {
    aplicarTema(TEMA_MARCA.id);
  }
  armarRiel();
  armarTipos();
  pintarSeguir();
  pintar();
}

/* ---------- eventos ---------- */

function urlInstagram() {
  const url = String(CONFIG.instagram || '').trim();
  return /^https:\/\/(www\.)?instagram\.com\//i.test(url) ? url : '';
}

function iniciar() {
  if (CONFIG.lema) nodos.lema.textContent = CONFIG.lema;
  const ig = urlInstagram();
  if (ig) {
    nodos.instagram.href = ig;
    nodos.instagram.hidden = false;
  }
  const anio = $('anio');
  if (anio) anio.textContent = String(new Date().getFullYear());

  aplicarTema(temaDeUrl(), { animar: false });
  // Recién ahora se habilita la transición: la carga no anima desde la marca.
  requestAnimationFrame(() => requestAnimationFrame(() => raiz.classList.add('con-transicion')));

  nodos.riel.addEventListener('click', (e) => {
    const boton = e.target.closest('.chip-tema');
    if (!boton || boton.dataset.valor === estado.tema) return;
    aplicarTema(boton.dataset.valor);
    armarTipos();
    pintar();
  });

  nodos.tipos.addEventListener('click', (e) => {
    const boton = e.target.closest('.chip-tipo');
    if (!boton) return;
    estado.tipo = boton.dataset.valor;
    for (const b of nodos.tipos.children) b.setAttribute('aria-pressed', String(b === boton));
    pintar();
  });

  let relojBusqueda = 0;
  nodos.buscador.addEventListener('input', () => {
    clearTimeout(relojBusqueda);
    relojBusqueda = setTimeout(() => {
      estado.busqueda = nodos.buscador.value;
      pintar();
    }, 160);
  });
  // "Buscar" en el teclado del celular: cerrar el teclado para ver resultados.
  nodos.buscador.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') nodos.buscador.blur();
  });

  nodos.orden.addEventListener('change', () => {
    estado.orden = nodos.orden.value === 'leidas' ? 'leidas' : 'recientes';
    pintar();
  });

  // Al volver con "atrás" desde el lector (bfcache), refrescar el progreso.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && estado.historias.length) pintarSeguir();
  });

  cargar();
}

iniciar();
