// SaraTeCuenta — datos del sitio que se pueden cambiar sin tocar el resto.
// Módulo puro: lo usan las páginas, el panel y los scripts de la compu.

export const CONFIG = {
  nombre: 'SaraTeCuenta',
  lema: 'Historias, novelas y relatos para leer de a poco o de un tirón.',

  // Pegá la URL COMPLETA del perfil, por ejemplo
  //   instagram: 'https://www.instagram.com/saratecuenta/',
  // Si queda vacío, el botón de Instagram no aparece.
  instagram: '',

  // Dirección pública del sitio, CON la barra final. Se usa para que los
  // enlaces compartidos (WhatsApp, Instagram) muestren título e imagen.
  // Si algún día el sitio pasa a un dominio propio, cambiala acá y en 404.html.
  urlSitio: 'https://saratecuenta.github.io/Historias-y-mas.io/',

  // Repositorio de GitHub donde vive el sitio: el panel guarda las obras ahí.
  repositorio: { dueno: 'Saratecuenta', nombre: 'Historias-y-mas.io', rama: 'main' },
};

// Raíz del sitio, esté donde esté publicado (una subcarpeta de github.io, un
// dominio propio o la compu): este archivo vive en <raíz>/js/, así que la raíz
// es la carpeta de arriba. Todas las direcciones internas se arman desde acá.
export const RAIZ = new URL('../', import.meta.url).href;

export function urlDe(ruta) {
  return new URL(String(ruta || '').replace(/^\/+/, ''), RAIZ).href;
}

export function urlHistoria(slug, cap) {
  const url = urlDe('historia/' + encodeURIComponent(slug) + '/');
  return cap && Number(cap) > 1 ? `${url}?cap=${Number(cap)}` : url;
}
