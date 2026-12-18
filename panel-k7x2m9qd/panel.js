// Punto de entrada del panel: sesión, pantallas de entrada y de conexión con
// GitHub, cambio de contraseña y navegación.
// Las rutas viven en el hash (#/obras, #/nueva, #/editar/<id>): la página es
// estática y así el botón "atrás" del celular funciona sin pedir otra página.

import { RAIZ } from '../js/config.js';
import { CLAVE_MINIMA } from '../js/cripto.js';
import { api, cuandoVenzaLaSesion, cuandoFalteConexion } from './api.js';
import { $, aviso } from './ui.js';
import { iniciarLista, mostrarLista, vaciarLista } from './lista.js';
import {
  iniciarEditor, abrirEditor, cerrarEditor, puedeSalir, hayCambiosSinGuardar,
  editorCargado, rutaDelEditor, alRenovarSesion,
} from './editor.js';

let sesionActiva = false;
let usuarioActual = '';
let vistaActual = null; // 'obras' | 'editor' | null (todavía nada)
let bloqueoHasta = 0;
let temporizadorBloqueo = null;
let fallosSeguidos = 0;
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

// ---------- Pantallas ----------

function mostrarSolo(id) {
  for (const otra of ['cargando-inicial', 'pantalla-entrada', 'pantalla-conectar', 'app']) $(otra).hidden = otra !== id;
}

function mostrarEntrada(mensaje = '') {
  mostrarSolo('pantalla-entrada');
  const avisoEntrada = $('entrada-aviso');
  avisoEntrada.textContent = mensaje;
  avisoEntrada.hidden = !mensaje;
  ocultarError();
  const usuario = $('entrada-usuario');
  (usuario.value ? $('entrada-clave') : usuario).focus();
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

// ---------- Entrada ----------

let etiquetaEntrar = 'Entrar'; // la primera vez dice "Crear mi acceso"

// Ya no hay servidor que frene los intentos: esta espera creciente solo evita
// que alguien pruebe contraseñas a mano desde esta pantalla. La protección real
// es que la contraseña sea larga (llave.json se puede probar fuera del panel).
function esperaPorFallos(n) {
  return n < 3 ? 0 : Math.min(60, 5 * 2 ** (n - 3));
}

function bloquearEntrada(segundos) {
  bloqueoHasta = Date.now() + segundos * 1000;
  const boton = $('entrada-boton');
  const espera = $('entrada-espera');
  boton.disabled = true;
  clearInterval(temporizadorBloqueo);
  // Fuera del aria-live: un lector de pantalla no repite la cuenta cada segundo.
  const tic = () => {
    const resta = Math.ceil((bloqueoHasta - Date.now()) / 1000);
    if (resta <= 0) {
      clearInterval(temporizadorBloqueo);
      espera.hidden = true;
      boton.disabled = false;
      return;
    }
    espera.hidden = false;
    espera.textContent = 'Podés volver a intentar en ' + resta + ' s.';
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
  // Abrir la llave tarda (a propósito): en un celular, entre medio segundo y unos segundos.
  boton.textContent = 'Abriendo…';
  try {
    const respuesta = await api.entrar(usuario.value.trim(), clave.value);
    clave.value = '';
    fallosSeguidos = 0;
    await alIniciarSesion(respuesta);
  } catch (err) {
    if (err.estado === 401) {
      fallosSeguidos++;
      mostrarError(err.message || 'Usuario o contraseña incorrectos.');
      clave.value = '';
      clave.focus();
    } else {
      mostrarError(err.message);
    }
  } finally {
    boton.textContent = etiquetaEntrar;
    boton.disabled = false;
    const espera = esperaPorFallos(fallosSeguidos);
    if (espera) bloquearEntrada(espera);
  }
}

async function alIniciarSesion(respuesta) {
  usuarioActual = respuesta.usuario || '';
  if (!respuesta.conectado) {
    const primera = 'Primera vez: seguí los pasos para crear el token, pegalo abajo y repetí la contraseña que acabás de elegir. Con eso queda creado tu acceso.';
    mostrarConectar(respuesta.primeraVez ? primera : respuesta.tokenVencido ? 'GitHub ya no acepta el token que estaba guardado (venció o fue revocado). Generá uno nuevo.' : '');
    return;
  }
  sesionActiva = true;
  mostrarSolo('app');
  const destino = leerRuta(location.hash).hash;
  // Volviendo de una sesión vencida o de reconectar: si el editor sigue cargado, todo queda como estaba.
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
  if (!sesionActiva && $('pantalla-conectar').hidden) return;
  sesionActiva = false;
  mostrarEntrada(vistaActual === 'editor'
    ? 'Tu sesión terminó. Entrá de nuevo: lo que estabas escribiendo sigue acá.'
    : 'Tu sesión terminó. Entrá de nuevo para seguir.');
}

async function salir() {
  if (vistaActual === 'editor' && !(await puedeSalir())) return;
  await api.salir();
  sesionActiva = false;
  usuarioActual = '';
  cerrarEditor();
  vaciarLista();
  vistaActual = null;
  $('vista-obras').hidden = true;
  $('vista-editor').hidden = true;
  history.replaceState(null, '', '#/obras');
  $('entrada-usuario').value = '';
  $('entrada-clave').value = '';
  limpiarConectar();
  mostrarEntrada('Saliste del panel.');
}

// ---------- Conectar con GitHub ----------

function limpiarConectar() {
  $('conectar-token').value = '';
  $('conectar-clave').value = '';
  $('conectar-error').hidden = true;
  $('conectar-resultado').hidden = true;
}

// Se muestra la primera vez y cuando GitHub ya no acepta el token. Lo que
// estaba abierto (el editor con cambios) queda intacto detrás.
function mostrarConectar(mensaje) {
  sesionActiva = false;
  limpiarConectar();
  const caja = $('conectar-aviso');
  caja.textContent = mensaje ? mensaje + (vistaActual === 'editor' ? ' Lo que estabas escribiendo sigue acá.' : '') : '';
  caja.hidden = !mensaje;
  mostrarSolo('pantalla-conectar');
  $('conectar-titulo').focus();
}

async function alConectar(e) {
  e.preventDefault();
  const token = $('conectar-token');
  const clave = $('conectar-clave');
  const error = $('conectar-error');
  const resultado = $('conectar-resultado');
  error.hidden = true;
  resultado.hidden = true;
  if (!token.value.trim() || !clave.value) {
    error.textContent = !token.value.trim() ? 'Pegá el token de GitHub.' : 'Escribí tu contraseña del panel.';
    error.hidden = false;
    (!token.value.trim() ? token : clave).focus();
    return;
  }
  const boton = $('conectar-boton');
  boton.disabled = true;
  boton.textContent = 'Comprobando con GitHub…';
  try {
    await api.conectar(token.value, clave.value);
    limpiarConectar();
    resultado.textContent = 'Listo: el panel quedó conectado con GitHub.';
    resultado.hidden = false;
    aviso('Conectado con GitHub. Ya podés guardar.', 'ok');
    await alIniciarSesion({ usuario: usuarioActual, conectado: true });
  } catch (err) {
    if (err.estado === 401) return; // la sesión terminó: ya se ve la entrada
    error.textContent = err.message;
    error.hidden = false;
    if (err.datos?.campo === 'clave') { clave.value = ''; clave.focus(); } else token.focus();
  } finally {
    boton.disabled = false;
    boton.textContent = 'Conectar';
  }
}

// ---------- Cambiar contraseña ----------

function abrirCambioDeClave() {
  const dialogo = $('dialogo-clave');
  for (const id of ['clave-actual', 'clave-nueva', 'clave-repetir']) $(id).value = '';
  $('clave-error').hidden = true;
  $('form-clave').elements.usuario.value = usuarioActual;
  if (typeof dialogo.showModal === 'function') {
    try { dialogo.showModal(); } catch { dialogo.setAttribute('open', ''); }
  } else {
    dialogo.setAttribute('open', '');
  }
  $('clave-actual').focus();
}

function cerrarCambioDeClave() {
  const dialogo = $('dialogo-clave');
  for (const id of ['clave-actual', 'clave-nueva', 'clave-repetir']) $(id).value = '';
  if (dialogo.open) {
    try { dialogo.close(); } catch { /* sin soporte: lo sacamos a mano */ }
  }
  dialogo.removeAttribute('open');
  $('boton-clave').focus();
}

async function alCambiarClave(e) {
  e.preventDefault();
  const error = $('clave-error');
  const mal = (texto, campo) => {
    error.textContent = texto;
    error.hidden = false;
    if (campo) $(campo).focus();
  };
  error.hidden = true;
  const actual = $('clave-actual').value;
  const nueva = $('clave-nueva').value;
  if (!actual) return mal('Escribí tu contraseña actual.', 'clave-actual');
  if (nueva.length < CLAVE_MINIMA) return mal('La contraseña nueva tiene que tener al menos ' + CLAVE_MINIMA + ' caracteres. Una frase larga es lo más seguro.', 'clave-nueva');
  if (nueva !== $('clave-repetir').value) return mal('Las dos contraseñas nuevas no coinciden.', 'clave-repetir');
  if (nueva === actual) return mal('La contraseña nueva es igual a la actual.', 'clave-nueva');
  const boton = $('clave-guardar');
  boton.disabled = true;
  boton.textContent = 'Cambiando…';
  try {
    await api.cambiarClave(actual, nueva);
    cerrarCambioDeClave();
    aviso('Contraseña cambiada. La próxima vez entrá con la nueva. Si la anterior se filtró, revocá también el token en GitHub.', 'ok');
  } catch (err) {
    if (err.estado === 401 || err.datos?.conectar) { cerrarCambioDeClave(); return; }
    mal(err.message, err.datos?.campo === 'actual' ? 'clave-actual' : err.datos?.campo === 'nueva' ? 'clave-nueva' : null);
  } finally {
    boton.disabled = false;
    boton.textContent = 'Cambiar contraseña';
  }
}

// ---------- Arranque ----------

async function arrancar() {
  cuandoVenzaLaSesion(sesionVencida);
  cuandoFalteConexion(mostrarConectar);
  iniciarLista({
    alEditar: (id) => navegar('#/editar/' + encodeURIComponent(id)),
    alNueva: () => navegar('#/nueva'),
  });
  // El botón "Mis obras" pregunta antes de tocar el historial; el "atrás" del
  // navegador lo resuelve alCambiarHash.
  iniciarEditor({ alVolver: async () => { if (await puedeSalir()) navegar('#/obras'); } });

  $('ver-sitio').href = RAIZ;
  $('clave-minimo').textContent = String(CLAVE_MINIMA);
  $('form-entrada').addEventListener('submit', alEntrar);
  $('entrada-ver-clave').addEventListener('click', (e) => {
    const clave = $('entrada-clave');
    const mostrar = clave.type === 'password';
    clave.type = mostrar ? 'text' : 'password';
    e.currentTarget.setAttribute('aria-pressed', String(mostrar));
    e.currentTarget.textContent = mostrar ? 'Ocultar' : 'Mostrar';
  });
  $('form-conectar').addEventListener('submit', alConectar);
  $('conectar-salir').addEventListener('click', salir);
  $('boton-clave').addEventListener('click', abrirCambioDeClave);
  $('form-clave').addEventListener('submit', alCambiarClave);
  $('clave-cancelar').addEventListener('click', cerrarCambioDeClave);
  $('dialogo-clave').addEventListener('cancel', (e) => { e.preventDefault(); cerrarCambioDeClave(); });
  $('boton-salir').addEventListener('click', salir);
  document.querySelector('.barra-superior .marca').addEventListener('click', async (e) => {
    e.preventDefault();
    if (vistaActual === 'editor' && !(await puedeSalir())) return;
    navegar('#/obras');
  });
  window.addEventListener('hashchange', alCambiarHash);

  try {
    await alIniciarSesion(await api.sesion());
  } catch (e) {
    let mensaje = e.estado === 401 ? '' : e.message;
    if (e.estado === 401) {
      // Sin llave todavía: es la primera vez y acá se elige el acceso.
      const configurado = await api.configurado().catch(() => true);
      if (!configurado) {
        mensaje = `Primera vez: elegí un usuario y una contraseña de al menos ${CLAVE_MINIMA} caracteres (anotala: no se puede recuperar). En el paso siguiente vas a pegar el token de GitHub.`;
        etiquetaEntrar = 'Crear mi acceso';
        $('entrada-boton').textContent = etiquetaEntrar;
      }
    }
    mostrarEntrada(mensaje);
  }
}

arrancar().catch((e) => {
  console.error(e); // nunca lleva el token: los errores de GitHub se arman con mensajes propios
  aviso('Algo falló al abrir el panel. Recargá la página.', 'error');
});
