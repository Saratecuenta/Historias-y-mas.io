// Cliente de la API de administración.
// Centraliza credenciales, JSON y errores. Un 401 no tira a Sara afuera:
// avisa a panel.js para que muestre la entrada ENCIMA de lo que estaba
// haciendo, así el editor queda intacto y puede volver a guardar.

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

function mensajeGenerico(estado) {
  if (estado === 401) return 'Tu sesión venció. Volvé a entrar.';
  if (estado === 403) return 'El servidor rechazó el pedido. Recargá la página y probá de nuevo.';
  if (estado === 404) return 'No se encontró lo que buscabas. Puede que ya no exista.';
  if (estado === 413) return 'Es demasiado grande para el servidor.';
  if (estado === 429) return 'Demasiados intentos seguidos. Esperá un rato.';
  if (estado >= 500) return 'El servidor tuvo un problema. Probá de nuevo en un momento.';
  return 'No se pudo completar la acción (error ' + estado + ').';
}

const SIN_CONEXION = 'No hay conexión con el servidor. Revisá internet y probá de nuevo.';

// Devuelve la Response si salió bien; si no, lanza ErrorApi con el mensaje
// del servidor ({error}) tal cual, que ya viene en español para mostrar.
export async function pedirRespuesta(metodo, ruta, { cuerpo, sinAvisoDeSesion = false } = {}) {
  const opciones = {
    method: metodo,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  };
  if (cuerpo !== undefined) {
    if (cuerpo instanceof Blob) {
      opciones.body = cuerpo;
      opciones.headers['Content-Type'] = cuerpo.type || 'application/octet-stream';
    } else {
      opciones.body = JSON.stringify(cuerpo);
      opciones.headers['Content-Type'] = 'application/json';
    }
  }

  let respuesta;
  try {
    respuesta = await fetch(ruta, opciones);
  } catch {
    throw new ErrorApi(SIN_CONEXION, 0);
  }
  if (respuesta.ok) return respuesta;

  let datos = {};
  try {
    datos = (await respuesta.json()) || {};
  } catch {
    datos = {};
  }
  const mensaje = typeof datos.error === 'string' && datos.error.trim() ? datos.error : mensajeGenerico(respuesta.status);
  if (respuesta.status === 401 && !sinAvisoDeSesion) alVencerSesion();
  throw new ErrorApi(mensaje, respuesta.status, datos);
}

export async function pedir(metodo, ruta, opciones) {
  const respuesta = await pedirRespuesta(metodo, ruta, opciones);
  if (respuesta.status === 204) return null;
  const texto = await respuesta.text();
  if (!texto) return null;
  try {
    return JSON.parse(texto);
  } catch {
    throw new ErrorApi('El servidor respondió algo inesperado. Probá de nuevo.', respuesta.status);
  }
}

const historia = (id) => '/api/admin/historias/' + encodeURIComponent(id);

export const api = {
  // sesion y entrar manejan su propio 401: no es "sesión vencida", es "no hay sesión".
  sesion: () => pedir('GET', '/api/admin/sesion', { sinAvisoDeSesion: true }),
  entrar: (usuario, clave) => pedir('POST', '/api/admin/login', { cuerpo: { usuario, clave }, sinAvisoDeSesion: true }),
  salir: () => pedir('POST', '/api/admin/logout', { sinAvisoDeSesion: true }),

  listar: () => pedir('GET', '/api/admin/historias'),
  obtener: (id) => pedir('GET', historia(id)),
  crear: (datos) => pedir('POST', '/api/admin/historias', { cuerpo: datos }),
  reemplazar: (id, datos) => pedir('PUT', historia(id), { cuerpo: datos }),
  cambiar: (id, cambios) => pedir('PATCH', historia(id), { cuerpo: cambios }),
  eliminar: (id) => pedir('DELETE', historia(id)),
  subirPortada: (id, imagen) => pedir('PUT', historia(id) + '/portada', { cuerpo: imagen }),
  quitarPortada: (id) => pedir('DELETE', historia(id) + '/portada'),
  respaldo: () => pedirRespuesta('GET', '/api/admin/respaldo'),
};
