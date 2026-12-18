// Cliente mínimo de la API de GitHub para UN repositorio (el del sitio).
// Sin DOM: corre igual en el navegador y en Node (las pruebas lo usan contra
// un GitHub falso, por eso la dirección de la API es un parámetro).
//
// Guardar = un commit atómico: leer la rama → armar un árbol nuevo sobre el
// anterior → commit → mover la rama SIN forzar. Si alguien movió la rama en
// el medio, GitHub rechaza el movimiento y quien llama rehace todo y reintenta.

import { CONFIG } from '../js/config.js';
import { aB64 } from '../js/cripto.js';

export const API_GITHUB = 'https://api.github.com';

export class ErrorGitHub extends Error {
  // tipo: 'token' | 'permiso' | 'solo-lectura' | 'no-encontrado' | 'conflicto' | 'rama' | 'limite' | 'red' | 'otro'
  constructor(mensaje, estado, tipo) {
    super(mensaje);
    this.name = 'ErrorGitHub';
    this.estado = estado;
    this.tipo = tipo;
  }
}

const decodificador = new TextDecoder();

// El "message" de GitHub solo se usa para clasificar, nunca se muestra.
async function mensajeDeGitHub(respuesta) {
  try {
    return String((await respuesta.json())?.message || '');
  } catch {
    return '';
  }
}

// Traduce una respuesta fallida a un mensaje para la autora (nunca el texto crudo de GitHub).
async function traducir(respuesta) {
  const s = respuesta.status;
  const restantes = respuesta.headers.get('x-ratelimit-remaining');
  const limite = () => new ErrorGitHub('GitHub recibió demasiados pedidos seguidos. Esperá unos minutos y probá de nuevo.', s, 'limite');
  if (s === 429 || (s === 403 && (restantes === '0' || respuesta.headers.get('retry-after')))) return limite();
  if (s === 401) return new ErrorGitHub('El token de GitHub venció o fue revocado. Hay que conectar el panel de nuevo.', s, 'token');
  if (s === 403) {
    // Un 403 no siempre es culpa del token (el límite "secundario" puede llegar sin
    // cabeceras): solo se pide conectar de nuevo si GitHub dice que falta permiso.
    const mensaje = await mensajeDeGitHub(respuesta);
    if (/rate limit/i.test(mensaje)) return limite();
    if (/not accessible|permission|SAML|admin rights/i.test(mensaje)) {
      return new ErrorGitHub('El token de GitHub no tiene permiso sobre este repositorio.', s, 'permiso');
    }
    return new ErrorGitHub('GitHub rechazó el pedido por ahora (error 403). Esperá un momento y probá de nuevo; si sigue pasando, conectá el panel otra vez.', s, 'otro');
  }
  // Con un repositorio público, un 404 no habla del token: falta el repositorio o la rama.
  if (s === 404) return new ErrorGitHub('GitHub no encontró el repositorio o la rama. Revisá que siga existiendo con el mismo nombre.', s, 'no-encontrado');
  if (s === 409 || s === 422) return new ErrorGitHub('GitHub rechazó el guardado (error ' + s + '). Recargá la página y probá de nuevo.', s, 'conflicto');
  if (s >= 500) return new ErrorGitHub('GitHub tuvo un problema. Probá de nuevo en un momento.', s, 'otro');
  return new ErrorGitHub('GitHub rechazó el pedido (error ' + s + ').', s, 'otro');
}

// Rutas de archivo dentro de una URL: cada tramo codificado, las barras no.
const rutaUrl = (ruta) => String(ruta).split('/').map(encodeURIComponent).join('/');

export function crearClienteGitHub({ token, repositorio = CONFIG.repositorio, base = API_GITHUB, fetch: traer = globalThis.fetch } = {}) {
  if (!token) throw new ErrorGitHub('Falta el token de GitHub.', 0, 'token');
  const { dueno, nombre, rama } = repositorio;
  const raizRepo = `${String(base).replace(/\/+$/, '')}/repos/${encodeURIComponent(dueno)}/${encodeURIComponent(nombre)}`;

  // El token va SOLO en la cabecera: nunca en la URL ni en un mensaje.
  async function pedir(metodo, ruta, { cuerpo, accept = 'application/vnd.github+json', permitir404 = false } = {}) {
    const opciones = {
      method: metodo,
      // La API manda "max-age=60": sin esto el navegador podría devolver una rama vieja.
      cache: 'no-store',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: accept,
        'X-GitHub-Api-Version': '2022-11-28',
      },
    };
    if (cuerpo !== undefined) {
      opciones.body = JSON.stringify(cuerpo);
      opciones.headers['Content-Type'] = 'application/json';
    }
    let respuesta;
    try {
      respuesta = await traer(raizRepo + ruta, opciones);
    } catch {
      throw new ErrorGitHub('Sin conexión con GitHub. Revisá internet y probá de nuevo.', 0, 'red');
    }
    if (respuesta.status === 404 && permitir404) return null;
    if (!respuesta.ok) throw await traducir(respuesta);
    return respuesta;
  }

  const json = async (respuesta) => {
    try {
      return await respuesta.json();
    } catch {
      throw new ErrorGitHub('GitHub respondió algo inesperado. Probá de nuevo.', respuesta.status, 'otro');
    }
  };

  const puntaDeRama = async () => (await json(await pedir('GET', `/git/ref/heads/${rutaUrl(rama)}`)))?.object?.sha;

  return {
    repositorio: { dueno, nombre, rama },

    // El token sirve si ve el repositorio y puede escribir en él.
    async validar() {
      const datos = await json(await pedir('GET', ''));
      if (!datos?.permissions?.push) {
        throw new ErrorGitHub('El token puede ver el repositorio pero no escribir en él.', 403, 'solo-lectura');
      }
      return { ok: true };
    },

    // Archivo fresco (por la API, no por GitHub Pages). null si no existe.
    // `ref`: rama (por defecto) o un commit, para leer todo desde el mismo punto.
    async leer(ruta, { ref = rama, binario = false } = {}) {
      const respuesta = await pedir('GET', `/contents/${rutaUrl(ruta)}?ref=${encodeURIComponent(ref)}`, {
        accept: 'application/vnd.github.raw+json', permitir404: true,
      });
      if (!respuesta) return null;
      const bytes = new Uint8Array(await respuesta.arrayBuffer());
      return binario ? bytes : decodificador.decode(bytes);
    },

    // Punto de partida de un commit: el commit de la punta y su árbol.
    async leerRama() {
      const commit = await puntaDeRama();
      const datos = await json(await pedir('GET', `/git/commits/${commit}`));
      return { commit, arbol: datos?.tree?.sha };
    },

    // Todas las rutas de archivos del árbol (para saber qué se puede borrar).
    async listarArbol(arbolSha) {
      const datos = await json(await pedir('GET', `/git/trees/${arbolSha}?recursive=1`));
      if (datos.truncated) {
        throw new ErrorGitHub('El repositorio es demasiado grande para leerlo de una vez.', 0, 'otro');
      }
      return new Set((datos.tree || []).filter((e) => e.type === 'blob').map((e) => e.path));
    },

    // Un commit con todos los cambios. `base`: { commit, arbol, rutas } de leerRama + listarArbol.
    // `cambios`: Map ruta → string (texto) | Uint8Array (binario) | null (borrar).
    // Devuelve el sha del commit nuevo, o null si no había nada que cambiar.
    async confirmar(base, cambios, mensaje) {
      const entradas = [];
      for (const [ruta, valor] of cambios) {
        if (valor === null) {
          // Borrar algo que no está da 422: solo se piden las que existen.
          if (base.rutas.has(ruta)) entradas.push({ path: ruta, mode: '100644', type: 'blob', sha: null });
        } else if (valor instanceof Uint8Array) {
          const blob = await json(await pedir('POST', '/git/blobs', { cuerpo: { content: aB64(valor), encoding: 'base64' } }));
          entradas.push({ path: ruta, mode: '100644', type: 'blob', sha: blob.sha });
        } else {
          entradas.push({ path: ruta, mode: '100644', type: 'blob', content: String(valor) });
        }
      }
      if (!entradas.length) return null;
      const arbol = await json(await pedir('POST', '/git/trees', { cuerpo: { base_tree: base.arbol, tree: entradas } }));
      if (arbol.sha === base.arbol) return null; // todo quedó igual: no hace falta un commit vacío
      const commit = await json(await pedir('POST', '/git/commits', {
        cuerpo: { message: mensaje, tree: arbol.sha, parents: [base.commit] },
      }));
      try {
        await pedir('PATCH', `/git/refs/heads/${rutaUrl(rama)}`, { cuerpo: { sha: commit.sha, force: false } });
      } catch (e) {
        // Sin "force", GitHub rechaza si la rama ya no apunta a base.commit.
        if (e.tipo === 'conflicto') throw new ErrorGitHub('La rama cambió mientras se guardaba.', e.estado, 'rama');
        // Se cortó la red: GitHub pudo haber movido la rama igual. Si la punta es este
        // commit, quedó guardado (avisar "no se guardó" haría que se repita, y una obra nueva se duplicaría).
        if (e.tipo === 'red') {
          const punta = await puntaDeRama().catch(() => null);
          if (punta === commit.sha) return commit.sha;
        }
        throw e;
      }
      return commit.sha;
    },
  };
}
