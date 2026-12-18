// Punto de entrada del panel: sesión, pantalla de entrada y navegación.
// Las rutas viven en el hash (#/obras, #/nueva, #/editar/<id>) porque el
// servidor entrega esta página en /puerta/<clave>; así el botón "atrás" del
// celular funciona sin tocar la dirección secreta.

import { api, cuandoVenzaLaSesion } from '/panel-k7x2m9qd/api.js';
import { $, aviso } from '/panel-k7x2m9qd/ui.js';
import { iniciarLista, mostrarLista, vaciarLista } from '/panel-k7x2m9qd/lista.js';
import {
  iniciarEditor, abrirEditor, cerrarEditor, puedeSalir, hayCambiosSinGuardar,
  editorCargado, rutaDelEditor, alRenovarSesion,
} from '/panel-k7x2m9qd/editor.js';

let sesionActiva = false;
let vistaActual = null; // 'obras' | 'editor' | null (todavía nada)
let bloqueoHasta = 0;
let temporizadorBloqueo = null;
let navegando = false;

function leerRuta(hash) {
  const h = (hash || '').replace(/^#/, '');
  if (h === '/nueva') return { vista: 'editor', id: null, hash: '#/nueva' };
  const m = h.match(/^\/editar\/([^/]+)$/);
  if (m) {
    let id = m[1];
    try { id = decodeURIComponent(id); } catch { /* lo dejamos como vino */ }
    return { vista: 'editor', id, hash: '#/editar/' + encodeURIComponent(id) };
  }
  return { vista: 'obras', id: null, hash: '#/obras' };
}

const rutaVigente = () => (vistaActual === 'editor' ? rutaDelEditor() : vistaActual === 'obras' ? '#/obras' : '');

// ---------- Vistas ----------

function mostrarVista(nombre) {
  vistaActual = nombre;
  $('vista-obras').hidden = nombre !== 'obras';
  $('vista-editor').hidden = nombre !== 'editor';
}

async function irA(hash, { enfocar = true } = {}) {
  const ruta = leerRuta(hash);
  if (location.hash !== ruta.hash && !(ruta.vista === 'obras' && !location.hash)) {
    history.replaceState(null, '', ruta.hash);
  }
  if (ruta.vista === 'editor') {
    mostrarVista('editor');
    window.scrollTo(0, 0);
    const ok = await abrirEditor(ruta.id);
    if (!ok) return irA('#/obras');
    if (enfocar && ruta.id) $('editor-titulo-pantalla').focus({ preventScroll: true });
    return;
  }
  if (vistaActual === 'editor') cerrarEditor();
  mostrarVista('obras');
  if (enfocar) $('obras-titulo').focus({ preventScroll: true });
  await mostrarLista();
}

async function alCambiarHash() {
  if (!sesionActiva || navegando) return;
  const destino = leerRuta(location.hash).hash;
  const vigente = rutaVigente();
  if (destino === vigente) return;

  if (vistaActual === 'editor' && hayCambiosSinGuardar()) {
    // Volvemos a la dirección del editor mientras se decide, así un segundo
    // "atrás" no deja el panel en un estado intermedio.
    navegando = true;
    history.pushState(null, '', vigente);
    const salir = await puedeSalir();
    navegando = false;
    if (!salir) return;
    history.replaceState(null, '', destino);
  }
  await irA(destino);
}

function navegar(hash) {
  if (location.hash === hash) return;
  location.hash = hash;
}

// ---------- Entrada ----------

function mostrarEntrada(mensaje = '') {
  $('cargando-inicial').hidden = true;
  $('app').hidden = true;
  $('pantalla-entrada').hidden = false;
  const avisoEntrada = $('entrada-aviso');
  avisoEntrada.textContent = mensaje;
  avisoEntrada.hidden = !mensaje;
  ocultarError();
  const usuario = $('entrada-usuario');
  (usuario.value ? $('entrada-clave') : usuario).focus();
}

function mostrarApp() {
  $('cargando-inicial').hidden = true;
  $('pantalla-entrada').hidden = true;
  $('app').hidden = false;
}

function mostrarError(texto) {
  const nodo = $('entrada-error');
  nodo.textContent = texto;
  nodo.hidden = false;
}

function ocultarError() {
  $('entrada-error').hidden = true;
  $('entrada-error').textContent = '';
}

function formatoEspera(segundos) {
  const min = Math.floor(segundos / 60);
  const s = segundos % 60;
  return min ? min + ' min ' + String(s).padStart(2, '0') + ' s' : s + ' s';
}

// 429: bloqueamos el botón con una cuenta regresiva (fuera del aria-live para no repetirla cada segundo).
function bloquearEntrada(segundos) {
  bloqueoHasta = Date.now() + segundos * 1000;
  const boton = $('entrada-boton');
  const espera = $('entrada-espera');
  boton.disabled = true;
  clearInterval(temporizadorBloqueo);
  const tic = () => {
    const resta = Math.ceil((bloqueoHasta - Date.now()) / 1000);
    if (resta <= 0) {
      clearInterval(temporizadorBloqueo);
      espera.hidden = true;
      boton.disabled = false;
      boton.textContent = 'Entrar';
      return;
    }
    espera.hidden = false;
    espera.textContent = 'Podés volver a intentar en ' + formatoEspera(resta) + '.';
  };
  tic();
  temporizadorBloqueo = setInterval(tic, 1000);
}

async function alEntrar(e) {
  e.preventDefault();
  if (Date.now() < bloqueoHasta) return;
  ocultarError();
  const usuario = $('entrada-usuario');
  const clave = $('entrada-clave');
  if (!usuario.value.trim() || !clave.value) {
    mostrarError('Completá usuario y contraseña.');
    (!usuario.value.trim() ? usuario : clave).focus();
    return;
  }
  const boton = $('entrada-boton');
  boton.disabled = true;
  boton.textContent = 'Entrando…';
  let bloqueado = false;
  try {
    await api.entrar(usuario.value.trim(), clave.value);
    clave.value = '';
    bloqueoHasta = 0;
    clearInterval(temporizadorBloqueo);
    $('entrada-espera').hidden = true;
    await alIniciarSesion();
  } catch (err) {
    if (err.estado === 429) {
      bloqueado = true;
      mostrarError(err.message);
      bloquearEntrada(Math.max(1, Math.ceil(Number(err.datos?.reintentarEn) || 60)));
    } else if (err.estado === 401) {
      mostrarError(err.datos?.error ? err.message : 'Usuario o contraseña incorrectos.');
      clave.value = '';
      clave.focus();
    } else {
      mostrarError(err.message);
    }
  } finally {
    if (!bloqueado) {
      boton.disabled = false;
      boton.textContent = 'Entrar';
    }
  }
}

async function alIniciarSesion() {
  sesionActiva = true;
  mostrarApp();
  const destino = leerRuta(location.hash).hash;
  // Volviendo de una sesión vencida: si el editor sigue cargado, todo queda como estaba.
  if (vistaActual === 'editor' && editorCargado() && destino === rutaVigente()) {
    alRenovarSesion();
    return;
  }
  if (vistaActual === 'obras' && destino === '#/obras') {
    await mostrarLista();
    return;
  }
  await irA(destino, { enfocar: false });
}

function sesionVencida() {
  if (!sesionActiva) return;
  sesionActiva = false;
  mostrarEntrada(vistaActual === 'editor'
    ? 'Tu sesión venció. Entrá de nuevo: lo que estabas escribiendo sigue acá.'
    : 'Tu sesión venció. Entrá de nuevo para seguir.');
}

async function salir() {
  if (vistaActual === 'editor' && !(await puedeSalir())) return;
  const boton = $('boton-salir');
  boton.disabled = true;
  try {
    await api.salir();
  } catch {
    // Aunque falle la red, en esta pantalla no queda nada a la vista.
  }
  boton.disabled = false;
  sesionActiva = false;
  cerrarEditor();
  vaciarLista();
  vistaActual = null;
  $('vista-obras').hidden = true;
  $('vista-editor').hidden = true;
  history.replaceState(null, '', '#/obras');
  $('entrada-usuario').value = '';
  $('entrada-clave').value = '';
  mostrarEntrada('Saliste del panel.');
}

// ---------- Arranque ----------

async function arrancar() {
  cuandoVenzaLaSesion(sesionVencida);
  iniciarLista({
    alEditar: (id) => navegar('#/editar/' + encodeURIComponent(id)),
    alNueva: () => navegar('#/nueva'),
  });
  // El botón "Mis obras" pregunta antes de tocar el historial; el "atrás" del
  // navegador lo resuelve alCambiarHash.
  iniciarEditor({ alVolver: async () => { if (await puedeSalir()) navegar('#/obras'); } });

  $('form-entrada').addEventListener('submit', alEntrar);
  $('entrada-ver-clave').addEventListener('click', (e) => {
    const clave = $('entrada-clave');
    const mostrar = clave.type === 'password';
    clave.type = mostrar ? 'text' : 'password';
    e.currentTarget.setAttribute('aria-pressed', String(mostrar));
    e.currentTarget.textContent = mostrar ? 'Ocultar' : 'Mostrar';
  });
  $('boton-salir').addEventListener('click', salir);
  document.querySelector('.barra-superior .marca').addEventListener('click', async (e) => {
    e.preventDefault();
    if (vistaActual === 'editor' && !(await puedeSalir())) return;
    navegar('#/obras');
  });
  window.addEventListener('hashchange', alCambiarHash);

  try {
    await api.sesion();
    await alIniciarSesion();
  } catch (e) {
    mostrarEntrada(e.estado === 401 ? '' : e.message);
  }
}

arrancar().catch((e) => {
  console.error(e);
  aviso('Algo falló al abrir el panel. Recargá la página.', 'error');
});
