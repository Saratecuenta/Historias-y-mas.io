// SaraTeCuenta — formato de los textos.
// Sara escribe texto plano con unas pocas marcas; acá se convierte a HTML
// seguro. TODO el texto se escapa antes de aplicar las marcas, así que
// nada de lo que se escriba puede inyectar HTML ni scripts.
//
// Marcas admitidas:
//   línea en blanco      → párrafo nuevo
//   salto de línea       → salto de verso (<br>)
//   # Título             → subtítulo grande      ## Título → subtítulo chico
//   *** o --- (solo)     → separador de escena
//   > texto              → cita / carta / mensaje
//   **negrita**   *cursiva*   _cursiva_
//
// Módulo puro (sin DOM): lo usan el lector, el panel y el servidor.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapar(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

function enLinea(textoEscapado) {
  return textoEscapado
    .replace(/\*\*(\S(?:[^*]*?\S)?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(\S(?:[^*]*?\S)?)\*/g, '<em>$1</em>')
    .replace(/(^|[\s(¿¡"«—-])_(\S(?:[^_]*?\S)?)_(?=$|[\s).,;:!?"»—-])/g, '$1<em>$2</em>');
}

const ES_SEPARADOR = /^\s*(\*\s*\*\s*\*|-\s*-\s*-|—\s*—\s*—|⁂)\s*$/;

export function renderizar(texto) {
  const limpio = String(texto ?? '').replace(/\r\n?/g, '\n').replace(/ /g, ' ').trim();
  if (!limpio) return '';
  const bloques = limpio.split(/\n\s*\n+/);
  const html = [];
  for (const bloque of bloques) {
    const lineas = bloque.split('\n').map((l) => l.trimEnd());
    let parrafo = [];
    let cita = [];
    const cerrarParrafo = () => {
      if (parrafo.length) html.push('<p>' + parrafo.map((l) => enLinea(escapar(l.trim()))).join('<br>') + '</p>');
      parrafo = [];
    };
    const cerrarCita = () => {
      if (cita.length) html.push('<blockquote><p>' + cita.map((l) => enLinea(escapar(l))).join('<br>') + '</p></blockquote>');
      cita = [];
    };
    for (const linea of lineas) {
      if (!linea.trim()) continue;
      if (ES_SEPARADOR.test(linea)) {
        cerrarParrafo(); cerrarCita();
        html.push('<hr class="separador">');
      } else if (/^##\s+/.test(linea)) {
        cerrarParrafo(); cerrarCita();
        html.push('<h3>' + enLinea(escapar(linea.replace(/^##\s+/, '').trim())) + '</h3>');
      } else if (/^#\s+/.test(linea)) {
        cerrarParrafo(); cerrarCita();
        html.push('<h2>' + enLinea(escapar(linea.replace(/^#\s+/, '').trim())) + '</h2>');
      } else if (/^>\s?/.test(linea)) {
        cerrarParrafo();
        cita.push(linea.replace(/^>\s?/, '').trim());
      } else {
        cerrarCita();
        parrafo.push(linea);
      }
    }
    cerrarParrafo(); cerrarCita();
  }
  return html.join('\n');
}

// Cantidad de palabras, sin contar las marcas de formato.
export function contarPalabras(texto) {
  const plano = String(texto ?? '')
    .replace(/^\s*(#{1,2}|>)\s?/gm, '')
    .replace(/^\s*(\*\s*\*\s*\*|-\s*-\s*-)\s*$/gm, '')
    .replace(/[*_]/g, '');
  const palabras = plano.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu);
  return palabras ? palabras.length : 0;
}

// Minutos de lectura (220 palabras por minuto, mínimo 1).
export function minutosDeLectura(palabras) {
  return Math.max(1, Math.round((Number(palabras) || 0) / 220));
}

// Texto corrido sin marcas (para extractos y descripciones).
export function textoPlano(texto, largoMaximo = 0) {
  const plano = String(texto ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/^\s*(#{1,2}|>)\s?/gm, '')
    .replace(/^\s*(\*\s*\*\s*\*|-\s*-\s*-)\s*$/gm, '')
    .replace(/\*\*|[*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!largoMaximo || plano.length <= largoMaximo) return plano;
  const corte = plano.slice(0, largoMaximo);
  const ultimoEspacio = corte.lastIndexOf(' ');
  return (ultimoEspacio > largoMaximo * 0.6 ? corte.slice(0, ultimoEspacio) : corte).replace(/[,;:.\s]+$/, '') + '…';
}
