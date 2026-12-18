// Datos del panel. Ya no hay servidor: las obras son archivos del repositorio
// y cada operación es UN commit hecho con la API de GitHub (ver ARQUITECTURA.md,
// "Guardar una obra = un commit"). Lo privado va cifrado con la clave de datos.
//
// Mismas firmas y respuestas que la versión con servidor, así lista.js y
// editor.js casi no cambian. Un 401 (sin sesión) o un token que GitHub ya no
// acepta no tiran a Sara afuera: avisan a panel.js para que muestre la entrada
// o la conexión ENCIMA de lo que estaba haciendo, y el editor queda intacto.
//
// Sin DOM: lo que depende del navegador (traer llave.json y la plantilla,
// sessionStorage) está en `entorno`, que las pruebas reemplazan.

import { CONFIG, RAIZ, urlDe } from '../js/config.js';
import { abrirLlave, crearLlave, cifrar, descifrar, aB64, deB64, azar, ErrorClave, CLAVE_MINIMA } from '../js/cripto.js';
import {
  validarObra, validarEstado, ErrorValidacion, slugificar, slugLibre, nuevoId, tipoDeImagen, rutaPortada,
  resumenDe, detalleDe, archivosDeObra, indicePublico, carpetasDeObra, MAX_PORTADA, ES_ID, ES_PORTADA, slugValido,
} from '../js/publicar.js';
import { contarPalabras, minutosDeLectura } from '../js/formato.js';
import { crearClienteGitHub, API_GITHUB } from './github.js';

export class ErrorApi extends Error {
  constructor(mensaje, estado, datos) {
    super(mensaje);
    this.name = 'ErrorApi';
    this.estado = estado;
    this.datos = datos || {};
  }
}

let alVencerSesion = () => {};
export function cuandoVenzaLaSesion(funcion) {
  alVencerSesion = funcion;
}

// GitHub no acepta el token (venció, lo revocaron o le faltan permisos): hay que conectar de nuevo.
let alFaltarConexion = () => {};
export function cuandoFalteConexion(funcion) {
  alFaltarConexion = funcion;
}

// Errores que ya resolvió panel.js mostrando otra pantalla: lista y editor no los repiten.
export const esErrorDeSesion = (e) => e?.estado === 401 || !!e?.datos?.conectar;

/* ---------------------------------------------------------------
   Entorno (reemplazable en las pruebas)
   --------------------------------------------------------------- */

const URL_LLAVE = new URL('./llave.json', import.meta.url).href;
// Ruta de llave.json dentro del repositorio, salga de donde salga el panel.
export const RUTA_LLAVE = URL_LLAVE.startsWith(RAIZ) ? URL_LLAVE.slice(RAIZ.length) : 'panel-k7x2m9qd/llave.json';
const RUTA_INDICE = 'datos/panel/indice.json';
const RUTA_PUBLICO = 'datos/historias.json';
const rutaMaestro = (id) => `datos/panel/obras/${id}.json`;
const prefijoPortadas = (id) => `datos/portadas/${id}-`;
const CLAVE_SESION = 'stc_panel_sesion';
const CLAVE_LLAVE_RECIENTE = 'stc_panel_llave_reciente';
const VIGENCIA_LLAVE_RECIENTE = 15 * 60 * 1000;

function almacenSeguro(nombre) {
  try {
    const a = globalThis[nombre];
    a.getItem('x');
    return a;
  } catch {
    return null;
  }
}

async function traerTexto(url) {
  let respuesta;
  try {
    respuesta = await fetch(url, { cache: 'no-store' });
  } catch {
    throw new ErrorApi('No hay conexión. Revisá internet y probá de nuevo.', 0);
  }
  if (respuesta.status === 404) return null;
  if (!respuesta.ok) throw new ErrorApi('No se pudo leer un archivo del panel (error ' + respuesta.status + ').', respuesta.status);
  return respuesta.text();
}

const entorno = {
  baseApi: API_GITHUB,
  fetch: (...args) => globalThis.fetch(...args),
  traerLlave: () => traerTexto(URL_LLAVE),
  traerPlantilla: () => traerTexto(urlDe('lector.html')),
  sesiones: almacenSeguro('sessionStorage'),
  // Solo para la copia de llave.json recién guardada (es pública y va cifrada), nunca la sesión.
  local: almacenSeguro('localStorage'),
  ahora: () => new Date(),
};

// Para las pruebas en Node.
export function ajustarEntorno(cambios) {
  Object.assign(entorno, cambios);
  sesionActual = null;
  plantilla = null;
  indiceEnMemoria = null;
  versionVista.clear();
}

/* ---------------------------------------------------------------
   Sesión: { usuario, dk, token } en memoria y en sessionStorage
   --------------------------------------------------------------- */

let sesionActual = null;  // { usuario, dk: Uint8Array, token: string|null }
let claveElegida = null;  // primera vez: la contraseña elegida, solo en memoria, hasta crear la llave
let plantilla = null;     // lector.html, se trae una vez por sesión
let indiceEnMemoria = null; // { commit, obras } de la última lectura o escritura
// id → "actualizada" de la versión que ESTA pestaña vio por última vez (al abrirla o
// al guardarla). Si al reemplazar el repositorio tiene otra, la guardó otra pestaña
// u otro aparato y no se pisa sin preguntar.
const versionVista = new Map();

function guardarSesion(s) {
  sesionActual = s;
  indiceEnMemoria = null;
  try {
    // Una sesión "nueva" (primera vez, sin llave todavía) no se guarda: si se recarga, se empieza de cero.
    if (s.nueva) entorno.sesiones?.removeItem(CLAVE_SESION);
    else entorno.sesiones?.setItem(CLAVE_SESION, JSON.stringify({ usuario: s.usuario, dk: aB64(s.dk), token: s.token }));
  } catch { /* sin almacenamiento: queda solo en memoria hasta recargar */ }
}

function recuperarSesion() {
  if (sesionActual) return sesionActual;
  try {
    const s = JSON.parse(entorno.sesiones?.getItem(CLAVE_SESION) || 'null');
    if (s && typeof s.usuario === 'string' && typeof s.dk === 'string') {
      const dk = deB64(s.dk);
      if (dk.length === 32) sesionActual = { usuario: s.usuario, dk, token: typeof s.token === 'string' && s.token ? s.token : null };
    }
  } catch { sesionActual = null; }
  return sesionActual;
}

function borrarSesion() {
  sesionActual = null;
  claveElegida = null;
  plantilla = null;
  indiceEnMemoria = null;
  try { entorno.sesiones?.removeItem(CLAVE_SESION); } catch { /* nada que borrar */ }
}

function exigirSesion() {
  const s = recuperarSesion();
  if (!s) {
    alVencerSesion();
    throw new ErrorApi('Tu sesión terminó. Volvé a entrar.', 401);
  }
  return s;
}

const MENSAJE_SIN_TOKEN = 'El panel todavía no está conectado con GitHub.';

function cliente(token) {
  return crearClienteGitHub({ token, base: entorno.baseApi, fetch: entorno.fetch });
}

function clienteDeSesion() {
  const s = exigirSesion();
  if (!s.token) {
    alFaltarConexion(MENSAJE_SIN_TOKEN);
    throw new ErrorApi(MENSAJE_SIN_TOKEN, 403, { conectar: true });
  }
  return cliente(s.token);
}

// Traduce los errores de GitHub y de validación a ErrorApi (el idioma del resto del panel).
function comoErrorApi(e, { avisar = true } = {}) {
  if (e instanceof ErrorApi) return e;
  if (e instanceof ErrorValidacion) return new ErrorApi(e.message, 400);
  if (e?.name === 'ErrorGitHub') {
    if (e.tipo === 'token' || e.tipo === 'permiso' || e.tipo === 'solo-lectura') {
      // El token ya no sirve: lo sacamos de la sesión para que una recarga pida conectar.
      if (avisar) {
        if (sesionActual) guardarSesion({ ...sesionActual, token: null });
        alFaltarConexion(e.message);
      }
      return new ErrorApi(e.message, 403, { conectar: true, motivo: e.tipo });
    }
    if (e.tipo === 'red') return new ErrorApi(e.message, 0);
    if (e.tipo === 'limite') return new ErrorApi(e.message, 429);
    if (e.tipo === 'no-encontrado') return new ErrorApi(e.message, 404);
    // 'rama' es la única que dice que otro guardó en el medio (viene del movimiento de la rama);
    // un 409/422 de blobs o árboles es GitHub rechazando el pedido.
    if (e.tipo === 'rama') {
      return new ErrorApi('Alguien más guardó cambios al mismo tiempo. Recargá la lista y probá de nuevo.', 409);
    }
    if (e.tipo === 'conflicto') return new ErrorApi(e.message, 409);
    return new ErrorApi(e.message, e.estado >= 500 ? 503 : 400);
  }
  return new ErrorApi(e?.message || 'Algo falló. Probá de nuevo.', 500);
}

async function conErrores(funcion) {
  try {
    return await funcion();
  } catch (e) {
    throw comoErrorApi(e);
  }
}

/* ---------------------------------------------------------------
   llave.json
   --------------------------------------------------------------- */

const leerJson = (texto, que) => {
  try {
    return JSON.parse(texto);
  } catch {
    throw new ErrorApi(`El archivo ${que} está dañado.`, 500);
  }
};

// GitHub Pages tarda en servir el llave.json nuevo (y lo cachea): durante un rato
// usamos la copia que este navegador acaba de guardar. Es la misma que va al repositorio.
function recordarLlave(llave) {
  try { entorno.local?.setItem(CLAVE_LLAVE_RECIENTE, JSON.stringify({ guardada: Date.now(), llave })); } catch { /* sin espacio */ }
}
function llaveReciente() {
  try {
    const r = JSON.parse(entorno.local?.getItem(CLAVE_LLAVE_RECIENTE) || 'null');
    if (r?.llave && Date.now() - r.guardada < VIGENCIA_LLAVE_RECIENTE) return r.llave;
  } catch { /* copia dañada: se ignora */ }
  return null;
}

const mismaLlave = (a, b) => !!a && !!b && a.iv === b.iv && a.datos === b.datos;

// Abre la primera llave que acepte usuario y contraseña. ErrorClave si ninguna.
async function abrirAlguna(llaves, usuario, clave) {
  let formatoMalo = null;
  for (const llave of llaves) {
    try {
      return { llave, secreto: await abrirLlave(llave, usuario, clave) };
    } catch (e) {
      if (!(e instanceof ErrorClave)) formatoMalo = e;
    }
  }
  if (formatoMalo && llaves.length === 1) throw new ErrorApi('El archivo de la llave está dañado. Hay que volver a crearlo desde la compu.', 500);
  throw new ErrorClave();
}

async function guardarLlave(gh, llave, mensaje) {
  const texto = JSON.stringify(llave, null, 1) + '\n';
  await escribirCon(gh, async () => ({ cambios: new Map([[RUTA_LLAVE, texto]]), mensaje }));
  recordarLlave(llave);
}

// Primera vez: guarda la llave y, en el mismo commit, incorpora al panel las obras
// que ya estén publicadas en el sitio (las de ejemplo), para que aparezcan en
// "Mis obras" y se puedan editar o eliminar. Si la llave apareció en el medio
// (otra pestaña configuró antes), no se pisa.
async function crearPanel(gh, dk, llave) {
  const textoLlave = JSON.stringify(llave, null, 1) + '\n';
  await escribirCon(gh, async (base) => {
    const rutas = new Set(base.rutas);
    if (rutas.has(RUTA_LLAVE)) throw new ErrorApi('El panel ya fue configurado desde otro lado. Recargá la página y entrá con ese usuario y contraseña.', 409);
    const cambios = new Map([[RUTA_LLAVE, textoLlave]]);
    const obras = [];
    if (!rutas.has(RUTA_INDICE) && rutas.has(RUTA_PUBLICO)) {
      const publico = leerJson(await gh.leer(RUTA_PUBLICO, { ref: base.commit }), 'de la biblioteca');
      for (const h of Array.isArray(publico?.historias) ? publico.historias : []) {
        if (!h || !ES_ID.test(String(h.id)) || !slugValido(h.slug) || obras.some((o) => o.id === h.id || o.slug === h.slug)) continue;
        const capitulos = [];
        for (let n = 1; n <= (Number(h.numCapitulos) || 1); n++) {
          const texto = await gh.leer(`datos/obras/${h.slug}/cap-${n}.json`, { ref: base.commit });
          if (texto === null) break;
          const cap = leerJson(texto, 'de un capítulo');
          capitulos.push({ titulo: String(cap.titulo || ''), contenido: String(cap.contenido || '') });
        }
        if (!capitulos.length) continue;
        const portada = typeof h.portada === 'string' && ES_PORTADA.test(h.portada) ? h.portada : null;
        const maestro = {
          id: h.id, slug: h.slug, titulo: String(h.titulo || ''), tipo: h.tipo, categoria: h.categoria,
          sinopsis: String(h.sinopsis || ''), etiquetas: Array.isArray(h.etiquetas) ? h.etiquetas : [],
          advertencia: String(h.advertencia || ''), color: h.color || null, estado: 'publicada', destacada: !!h.destacada,
          portada, portadaV: portada ? Number(portada.match(/-(\d+)\.[a-z]+$/)[1]) : 0,
          creada: h.creada || null, actualizada: h.actualizada || null, publicada: h.publicada || h.creada || null,
          capitulos,
        };
        cambios.set(rutaMaestro(maestro.id), JSON.stringify(await cifrar(dk, maestro)) + '\n');
        obras.push(resumenDe(maestro));
      }
      obras.sort(porActualizada);
      cambios.set(RUTA_INDICE, JSON.stringify(await cifrar(dk, { obras })) + '\n');
    }
    return { cambios, mensaje: 'Configurar el panel', obras: rutas.has(RUTA_INDICE) ? undefined : obras };
  });
  recordarLlave(llave);
}

/* ---------------------------------------------------------------
   Lectura del repositorio
   --------------------------------------------------------------- */

// Cambiar la contraseña rota la clave de datos: una sesión abierta antes (otra
// pestaña u otro aparato) ya no abre nada. Tiene que volver a entrar, y así nunca
// escribe con la clave vieja (toda escritura lee primero el índice).
async function abrirSobre(dk, sobre) {
  if (sobre?.v !== 1 || typeof sobre.iv !== 'string' || typeof sobre.datos !== 'string') {
    throw new ErrorApi('Un archivo cifrado del panel está dañado.', 500);
  }
  try {
    return await descifrar(dk, sobre);
  } catch {
    borrarSesion();
    alVencerSesion();
    throw new ErrorApi('La contraseña del panel se cambió desde otro lado. Entrá de nuevo con la nueva.', 401);
  }
}

async function leerIndice(gh, dk, ref) {
  const texto = await gh.leer(RUTA_INDICE, { ref });
  if (texto === null) return [];
  const indice = await abrirSobre(dk, leerJson(texto, 'del índice'));
  return Array.isArray(indice?.obras) ? indice.obras : [];
}

async function leerMaestro(gh, dk, id, ref) {
  const texto = await gh.leer(rutaMaestro(id), { ref });
  if (texto === null) return null;
  return abrirSobre(dk, leerJson(texto, 'de la obra'));
}

async function exigirMaestro(gh, dk, id, ref) {
  if (typeof id !== 'string' || !/^h_[0-9a-f]{10}$/.test(id)) throw new ErrorApi('No se encontró la obra.', 404);
  const m = await leerMaestro(gh, dk, id, ref);
  if (!m) throw new ErrorApi('No se encontró la obra. Puede que ya se haya eliminado.', 404);
  return m;
}

const porActualizada = (a, b) => (Date.parse(b.actualizada || '') || 0) - (Date.parse(a.actualizada || '') || 0);

/* ---------------------------------------------------------------
   Escritura: todo lo que cambia va en UN commit
   --------------------------------------------------------------- */

// `preparar(base)` arma los cambios desde el estado leído; si la rama avanzó en
// el medio, se relee y se vuelve a preparar UNA vez (con datos nuevos).
async function escribirCon(gh, preparar) {
  const intento = async () => {
    const rama = await gh.leerRama();
    const base = { ...rama, rutas: await gh.listarArbol(rama.arbol) };
    const { cambios, mensaje, resultado, obras } = await preparar(base);
    const commit = await gh.confirmar(base, cambios, mensaje);
    if (obras) indiceEnMemoria = { commit: commit || base.commit, obras };
    return resultado;
  };
  try {
    return await intento();
  } catch (e) {
    if (e?.name === 'ErrorGitHub' && e.tipo === 'rama') return intento();
    throw e;
  }
}

async function obtenerPlantilla() {
  if (!plantilla) {
    const texto = await entorno.traerPlantilla();
    if (!texto) throw new ErrorApi('No se pudo leer la plantilla de las páginas (lector.html).', 500);
    plantilla = texto;
  }
  return plantilla;
}

// Lo que deja coherente una obra: maestro, índices, archivos públicos y lo que sobra.
async function cambiosDeObra({ base, dk, obras, maestro, id, slugsViejos = [], borrarPortadas = false }) {
  const cambios = new Map();
  const archivos = maestro && maestro.estado === 'publicada'
    ? archivosDeObra(maestro, await obtenerPlantilla(), CONFIG.urlSitio)
    : new Map();
  const slugs = new Set([...(maestro ? [maestro.slug] : []), ...slugsViejos].filter(Boolean));
  for (const slug of slugs) {
    for (const carpeta of carpetasDeObra(slug)) {
      for (const ruta of base.rutas) if (ruta.startsWith(carpeta) && !archivos.has(ruta)) cambios.set(ruta, null);
    }
  }
  if (borrarPortadas) {
    for (const ruta of base.rutas) if (ruta.startsWith(prefijoPortadas(id))) cambios.set(ruta, null);
  }
  for (const [ruta, texto] of archivos) cambios.set(ruta, texto);

  const resumenes = obras.filter((o) => o.id !== id);
  if (maestro) resumenes.push(resumenDe(maestro));
  resumenes.sort(porActualizada);
  cambios.set(rutaMaestro(id), maestro ? JSON.stringify(await cifrar(dk, maestro)) + '\n' : null);
  cambios.set(RUTA_INDICE, JSON.stringify(await cifrar(dk, { obras: resumenes })) + '\n');
  cambios.set(RUTA_PUBLICO, indicePublico(resumenes));
  return { cambios, obras: resumenes };
}

// El historial de Git es público: el título de un borrador nunca va en el mensaje.
const tituloCommit = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 60);
function mensajeDe(accion, antes, despues) {
  const t = tituloCommit(despues?.titulo || antes?.titulo);
  const publica = despues?.estado === 'publicada';
  const eraPublica = antes?.estado === 'publicada';
  switch (accion) {
    case 'guardar':
      if (publica && !eraPublica) return 'Publicar: ' + t;
      if (publica) return 'Actualizar: ' + t;
      return eraPublica ? 'Pasar a borrador' : 'Guardar borrador';
    case 'destacar':
      if (!publica) return 'Guardar borrador';
      return (despues.destacada ? 'Destacar: ' : 'Quitar destacada: ') + t;
    case 'portada':
      return publica ? 'Portada: ' + t : 'Portada de un borrador';
    case 'eliminar':
      return eraPublica ? 'Eliminar: ' + t : 'Eliminar un borrador';
    default:
      return 'Guardar';
  }
}

const slugsDeOtras = (obras, id) => new Set(obras.filter((o) => o.id !== id).map((o) => o.slug));

function errorSlugRepetido() {
  return new ErrorApi('Ya hay otra obra con esa dirección. Elegí otra.', 409);
}

// Vuelca lo que mandó el editor (ya validado) sobre el maestro, nuevo o existente.
function aplicarDatos(m, v, obras, ahora) {
  const usados = slugsDeOtras(obras, m.id);
  if (v.slug) {
    if (v.slug !== m.slug && usados.has(v.slug)) throw errorSlugRepetido();
    m.slug = v.slug;
  } else if (!m.publicada) {
    // Mientras nunca se publicó, la dirección sigue al título: así el título de
    // trabajo de un borrador no queda en la dirección pública. Se fija al publicar
    // por primera vez (desde ahí puede haber enlaces compartidos).
    m.slug = slugLibre(slugificar(v.titulo), usados);
  }
  Object.assign(m, {
    titulo: v.titulo, tipo: v.tipo, categoria: v.categoria, sinopsis: v.sinopsis, etiquetas: v.etiquetas,
    advertencia: v.advertencia, color: v.color, estado: v.estado, destacada: v.destacada, capitulos: v.capitulos,
    actualizada: ahora, publicada: m.publicada || (v.estado === 'publicada' ? ahora : null),
  });
  return m;
}

const MENSAJE_CAMBIO_AJENO = 'Esta obra se guardó desde otra pestaña o aparato después de que la abriste.';

// Detalle para el editor: con el texto de cada capítulo.
function detalleConTexto(m) {
  return {
    ...detalleDe(m),
    capitulos: m.capitulos.map((c, i) => {
      const palabras = contarPalabras(c.contenido);
      return { n: i + 1, titulo: c.titulo || '', contenido: c.contenido, palabras, minutos: minutosDeLectura(palabras) };
    }),
  };
}

// Guarda el maestro que devuelve `modificar(copiaDelMaestro|null, obras, extra)`.
// En `extra` la portada pide { borrarPortadas, archivo: { ruta, bytes } }.
// `puedeNoExistir`: obra nueva con id ya elegido (antes es null si todavía no está).
async function guardarObra(id, modificar, { accion, resultado, puedeNoExistir = false }) {
  const s = exigirSesion();
  const gh = clienteDeSesion();
  let guardado = null;
  const salida = await conErrores(() => escribirCon(gh, async (base) => {
    const obras = await leerIndice(gh, s.dk, base.commit);
    const antes = puedeNoExistir ? await leerMaestro(gh, s.dk, id, base.commit) : await exigirMaestro(gh, s.dk, id, base.commit);
    const extra = {};
    const despues = await modificar(antes ? structuredClone(antes) : null, obras, extra);
    // Al publicar se exige lo mismo que al guardar desde el editor (capítulos con texto).
    validarObra(despues);
    const { cambios, obras: nuevas } = await cambiosDeObra({
      base, dk: s.dk, obras, maestro: despues, id: despues.id,
      slugsViejos: antes && antes.slug !== despues.slug ? [antes.slug] : [],
      borrarPortadas: !!extra.borrarPortadas,
    });
    if (extra.archivo) {
      // La portada nueva se escribe después de borrar todas las anteriores de la obra.
      cambios.set(extra.archivo.ruta, extra.archivo.bytes);
    }
    guardado = despues;
    return { cambios, obras: nuevas, mensaje: mensajeDe(accion, antes, despues), resultado: resultado(despues) };
  }));
  versionVista.set(guardado.id, guardado.actualizada);
  return salida;
}

/* ---------------------------------------------------------------
   Interfaz del panel
   --------------------------------------------------------------- */

const respuestaSesion = (s) => ({ ok: true, usuario: s.usuario, conectado: !!s.token });

export const api = {
  // false cuando todavía no existe la llave: la pantalla de entrada explica que es la primera vez.
  async configurado() {
    return !!llaveReciente() || (await entorno.traerLlave()) !== null;
  },

  async sesion() {
    const s = recuperarSesion();
    if (!s) throw new ErrorApi('No hay sesión.', 401);
    return respuestaSesion(s);
  },

  async entrar(usuario, clave) {
    const texto = await entorno.traerLlave();
    const reciente = llaveReciente();
    if (texto === null && !reciente) {
      // Primera vez: todavía no hay llave. Se elige usuario y contraseña acá y la
      // llave se crea al conectar con GitHub (el token es lo que autoriza a crearla).
      if (!String(usuario || '').trim()) throw new ErrorApi('Elegí un nombre de usuario.', 400);
      if (String(clave || '').length < CLAVE_MINIMA) {
        throw new ErrorApi(`Es la primera vez: elegí una contraseña de al menos ${CLAVE_MINIMA} caracteres (una frase larga es lo mejor).`, 400);
      }
      const nueva = { usuario: String(usuario).trim(), dk: azar(32), token: null, nueva: true };
      guardarSesion(nueva);
      claveElegida = String(clave);
      return { ...respuestaSesion(nueva), primeraVez: true };
    }
    const publicada = texto === null ? null : leerJson(texto, 'de la llave');
    const llaves = [reciente, publicada].filter(Boolean).filter((l, i, todas) => i === 0 || !mismaLlave(l, todas[0]));

    let abierta;
    try {
      abierta = await abrirAlguna(llaves, usuario, clave);
    } catch (e) {
      if (e instanceof ErrorClave) throw new ErrorApi('Usuario o contraseña incorrectos.', 401);
      throw comoErrorApi(e);
    }
    let { dk, token } = abierta.secreto;
    let tokenVencido = false;

    // Con token, la llave del repositorio (fresca) manda: si la contraseña cambió
    // desde otro aparato, la vieja no tiene que seguir abriendo.
    if (token) {
      try {
        const fresca = await cliente(token).leer(RUTA_LLAVE);
        const llave = fresca === null ? null : leerJson(fresca, 'de la llave');
        if (llave && !mismaLlave(llave, abierta.llave)) {
          ({ dk, token } = await abrirLlave(llave, usuario, clave));
        }
      } catch (e) {
        if (e instanceof ErrorClave) throw new ErrorApi('Usuario o contraseña incorrectos.', 401);
        // Token vencido o sin permiso: entra igual y el panel pide conectar de nuevo.
        // Otros problemas (sin red, límite de pedidos): vale la llave que ya abrió.
        if (e?.name === 'ErrorGitHub' && ['token', 'permiso', 'solo-lectura'].includes(e.tipo)) {
          token = null;
          tokenVencido = true;
        }
      }
    }
    const s = { usuario: String(usuario).trim(), dk, token };
    guardarSesion(s);
    return tokenVencido ? { ...respuestaSesion(s), tokenVencido } : respuestaSesion(s);
  },

  async salir() {
    borrarSesion();
    return null;
  },

  // La contraseña se pide en este paso (no queda guardada en ningún lado): hace falta
  // para volver a cerrar llave.json con el token adentro, y confirma que es la autora.
  async conectar(token, clave) {
    const s = exigirSesion();
    const limpio = String(token || '').trim();
    if (!/^[A-Za-z0-9_]{20,255}$/.test(limpio)) {
      throw new ErrorApi('Eso no parece un token de GitHub. Copiá el texto completo que empieza con github_pat_.', 400, { campo: 'token' });
    }
    const gh = cliente(limpio);
    try {
      await gh.validar();
    } catch (e) {
      if (e?.name !== 'ErrorGitHub') throw comoErrorApi(e, { avisar: false });
      if (e.tipo === 'token') throw new ErrorApi('GitHub no reconoce ese token: puede estar mal copiado o vencido. Generá uno nuevo.', 400, { campo: 'token' });
      if (e.tipo === 'solo-lectura') {
        throw new ErrorApi('Ese token puede leer pero no escribir. En "Repository permissions", Contents tiene que estar en "Read and write".', 400, { campo: 'token' });
      }
      if (e.tipo === 'permiso' || e.tipo === 'no-encontrado') {
        throw new ErrorApi('Ese token no tiene acceso al repositorio ' + CONFIG.repositorio.nombre + '. Revisá el paso "Repository access".', 400, { campo: 'token' });
      }
      throw comoErrorApi(e, { avisar: false });
    }
    return conErrores(async () => {
      const texto = await gh.leer(RUTA_LLAVE);
      if (texto === null) {
        // Primera vez: se crea la llave con el usuario y la contraseña elegidos.
        if (!s.nueva) throw new ErrorApi('No se encontró llave.json en el repositorio.', 404);
        if (String(clave || '').length < CLAVE_MINIMA) {
          throw new ErrorApi(`La contraseña tiene que tener al menos ${CLAVE_MINIMA} caracteres.`, 400, { campo: 'clave' });
        }
        // Un error de tipeo acá dejaría el panel cerrado con una contraseña que nadie conoce.
        if (claveElegida !== null && clave !== claveElegida) {
          throw new ErrorApi('No coincide con la contraseña que elegiste en la pantalla anterior.', 400, { campo: 'clave' });
        }
        const llave = await crearLlave(s.usuario, clave, { dk: s.dk, token: limpio });
        await crearPanel(gh, s.dk, llave);
        claveElegida = null;
        guardarSesion({ usuario: s.usuario, dk: s.dk, token: limpio });
        return { ok: true, primeraVez: true };
      }
      let secreto;
      try {
        secreto = await abrirLlave(leerJson(texto, 'de la llave'), s.usuario, clave);
      } catch (e) {
        if (e instanceof ErrorClave) {
          throw new ErrorApi(s.nueva
            ? 'El panel ya fue configurado con otro usuario o contraseña. Tocá "Salir del panel" y entrá con esos datos.'
            : 'La contraseña no es correcta.', 400, { campo: 'clave' });
        }
        throw e;
      }
      const llave = await crearLlave(s.usuario, clave, { dk: secreto.dk, token: limpio });
      await guardarLlave(gh, llave, 'Conectar el panel con GitHub');
      guardarSesion({ usuario: s.usuario, dk: secreto.dk, token: limpio });
      return { ok: true };
    });
  },

  async cambiarClave(claveActual, claveNueva) {
    const s = exigirSesion();
    if (String(claveNueva || '').length < CLAVE_MINIMA) {
      throw new ErrorApi(`La contraseña nueva tiene que tener al menos ${CLAVE_MINIMA} caracteres.`, 400, { campo: 'nueva' });
    }
    const gh = clienteDeSesion();
    return conErrores(async () => {
      const texto = await gh.leer(RUTA_LLAVE);
      if (texto === null) throw new ErrorApi('No se encontró llave.json en el repositorio.', 404);
      let secreto;
      try {
        secreto = await abrirLlave(leerJson(texto, 'de la llave'), s.usuario, claveActual);
      } catch (e) {
        if (e instanceof ErrorClave) throw new ErrorApi('La contraseña actual no es correcta.', 400, { campo: 'actual' });
        throw e;
      }
      // La llave vieja queda en el historial público de Git y se abre con la contraseña
      // vieja. Por eso la clave de datos se cambia y, en el mismo commit, el índice y
      // todas las obras se vuelven a cifrar: lo que se guarde de acá en adelante no se
      // abre con la contraseña vieja. (El token es el mismo: si la vieja se filtró, hay
      // que revocarlo en GitHub y conectar otro; lo dice el diálogo.)
      const dkNueva = azar(32);
      const llave = await crearLlave(s.usuario, claveNueva, { dk: dkNueva, token: s.token });
      const textoLlave = JSON.stringify(llave, null, 1) + '\n';
      await escribirCon(gh, async (base) => {
        const cambios = new Map([[RUTA_LLAVE, textoLlave]]);
        const obras = await leerIndice(gh, secreto.dk, base.commit);
        if (base.rutas.has(RUTA_INDICE)) cambios.set(RUTA_INDICE, JSON.stringify(await cifrar(dkNueva, { obras })) + '\n');
        // Todos los maestros del árbol (no solo los del índice): ninguno queda con la clave vieja.
        const rutas = [...base.rutas].filter((r) => /^datos\/panel\/obras\/h_[0-9a-f]{10}\.json$/.test(r));
        for (let i = 0; i < rutas.length; i += 4) {
          await Promise.all(rutas.slice(i, i + 4).map(async (ruta) => {
            const texto = await gh.leer(ruta, { ref: base.commit });
            if (texto === null) return;
            const maestro = await abrirSobre(secreto.dk, leerJson(texto, 'de la obra'));
            cambios.set(ruta, JSON.stringify(await cifrar(dkNueva, maestro)) + '\n');
          }));
        }
        return { cambios, mensaje: 'Cambiar la contraseña del panel' };
      });
      recordarLlave(llave);
      guardarSesion({ usuario: s.usuario, dk: dkNueva, token: s.token });
      return { ok: true };
    });
  },

  async listar() {
    const s = exigirSesion();
    const gh = clienteDeSesion();
    return conErrores(async () => {
      const { commit } = await gh.leerRama();
      // Leído en un commit fijo (no "main"): nunca una copia a medio actualizar.
      if (!indiceEnMemoria || indiceEnMemoria.commit !== commit) {
        indiceEnMemoria = { commit, obras: await leerIndice(gh, s.dk, commit) };
      }
      return { historias: [...indiceEnMemoria.obras].sort(porActualizada) };
    });
  },

  async obtener(id) {
    const s = exigirSesion();
    const gh = clienteDeSesion();
    return conErrores(async () => {
      const m = await exigirMaestro(gh, s.dk, id);
      versionVista.set(id, m.actualizada);
      return { historia: detalleConTexto(m) };
    });
  },

  // `datos.id` (opcional): el editor elige el id antes del primer intento. Si un
  // intento anterior llegó a GitHub aunque la respuesta se perdió, se guarda sobre
  // esa misma obra en lugar de crear otra.
  async crear(datos) {
    let v;
    try { v = validarObra(datos); } catch (e) { throw comoErrorApi(e); }
    const id = ES_ID.test(String(datos?.id ?? '')) ? datos.id : nuevoId();
    return guardarObra(id, (antes, obras) => {
      const ahora = entorno.ahora().toISOString();
      const m = antes || {
        id, slug: '', titulo: '', tipo: '', categoria: '', sinopsis: '', etiquetas: [], advertencia: '', color: null,
        estado: 'borrador', destacada: false, portada: null, portadaV: 0, creada: ahora, actualizada: ahora,
        publicada: null, capitulos: [],
      };
      return aplicarDatos(m, v, obras, ahora);
    }, { accion: 'guardar', puedeNoExistir: true, resultado: (m) => ({ historia: detalleDe(m) }) });
  },

  // `datos.forzar === true`: guardar aunque otra pestaña o aparato la haya cambiado (la autora lo eligió).
  async reemplazar(id, datos) {
    let v;
    try { v = validarObra(datos); } catch (e) { throw comoErrorApi(e); }
    return guardarObra(id, (m, obras) => {
      if (versionVista.has(id) && versionVista.get(id) !== m.actualizada && datos.forzar !== true) {
        throw new ErrorApi(MENSAJE_CAMBIO_AJENO, 409, { cambioAjeno: true });
      }
      // El slug de una obra ya publicada no cambia solo (los enlaces compartidos no se rompen).
      return aplicarDatos(m, v, obras, entorno.ahora().toISOString());
    }, { accion: 'guardar', resultado: (m) => ({ historia: detalleDe(m) }) });
  },

  async cambiar(id, cambios = {}) {
    try {
      if (cambios.estado !== undefined) validarEstado(cambios.estado);
      if (cambios.destacada !== undefined && typeof cambios.destacada !== 'boolean') {
        throw new ErrorValidacion('El campo "destacada" tiene que ser verdadero o falso.');
      }
    } catch (e) { throw comoErrorApi(e); }
    const accion = cambios.estado !== undefined ? 'guardar' : 'destacar';
    return guardarObra(id, (m) => {
      const ahora = entorno.ahora().toISOString();
      if (cambios.estado !== undefined) m.estado = cambios.estado;
      if (cambios.destacada !== undefined) m.destacada = cambios.destacada;
      if (m.estado === 'publicada' && !m.publicada) m.publicada = ahora;
      m.actualizada = ahora;
      return m;
    }, { accion, resultado: (m) => ({ historia: resumenDe(m) }) });
  },

  async eliminar(id) {
    const s = exigirSesion();
    const gh = clienteDeSesion();
    const salida = await conErrores(() => escribirCon(gh, async (base) => {
      const obras = await leerIndice(gh, s.dk, base.commit);
      const m = await exigirMaestro(gh, s.dk, id, base.commit);
      const { cambios, obras: nuevas } = await cambiosDeObra({
        base, dk: s.dk, obras, maestro: null, id, slugsViejos: [m.slug], borrarPortadas: true,
      });
      return { cambios, obras: nuevas, mensaje: mensajeDe('eliminar', m, null), resultado: null };
    }));
    versionVista.delete(id);
    return salida;
  },

  async subirPortada(id, blob) {
    let bytes;
    try {
      bytes = new Uint8Array(await blob.arrayBuffer());
    } catch {
      throw new ErrorApi('No se pudo leer la imagen.', 400);
    }
    if (bytes.length > MAX_PORTADA) throw new ErrorApi('La imagen pesa más de 700 KB. Probá con otra.', 400);
    const tipo = tipoDeImagen(bytes);
    if (!tipo) throw new ErrorApi('La portada tiene que ser una imagen WEBP, JPG o PNG.', 400);
    return guardarObra(id, (m, _obras, extra) => {
      // Versión nueva = nombre nuevo: ningún caché muestra la imagen anterior.
      const v = (Number(m.portadaV) || 0) + 1;
      const ruta = rutaPortada(id, v, tipo.ext);
      Object.assign(m, { portada: ruta, portadaV: v, actualizada: entorno.ahora().toISOString() });
      Object.assign(extra, { borrarPortadas: true, archivo: { ruta, bytes } });
      return m;
    }, { accion: 'portada', resultado: (m) => ({ portada: m.portada }) });
  },

  async quitarPortada(id) {
    return guardarObra(id, (m, _obras, extra) => {
      // portadaV no vuelve atrás: la próxima imagen tendrá un nombre que nadie cacheó.
      Object.assign(m, { portada: null, actualizada: entorno.ahora().toISOString() });
      extra.borrarPortadas = true;
      return m;
    }, { accion: 'portada', resultado: () => null });
  },

  async respaldo() {
    const s = exigirSesion();
    const gh = clienteDeSesion();
    return conErrores(async () => {
      const { commit } = await gh.leerRama();
      const obras = await leerIndice(gh, s.dk, commit);
      const maestros = [];
      for (let i = 0; i < obras.length; i += 4) {
        const tanda = await Promise.all(obras.slice(i, i + 4).map((o) => leerMaestro(gh, s.dk, o.id, commit)));
        maestros.push(...tanda.filter(Boolean));
      }
      const contenido = { sitio: CONFIG.nombre, generado: entorno.ahora().toISOString(), obras: maestros };
      return new Blob([JSON.stringify(contenido, null, 1)], { type: 'application/json' });
    });
  },
};
