// SaraTeCuenta — catálogo de temáticas, tipos de obra y reacciones.
// Módulo de DATOS PUROS (sin DOM): lo importan el sitio, el lector, el panel
// y también las funciones del servidor. Los colores viven en css/temas.css;
// acá solo va lo que el JS necesita saber. `fondo` repite el --fondo del CSS
// para el <meta name="theme-color"> y las portadas generadas.

export const TEMAS = [
  { id: 'terror', nombre: 'Terror', icono: '🕯️', efecto: 'niebla', fondo: '#04060b', acento: '#5b8cff', frase: 'No leas esto de noche.' },
  { id: 'suspenso', nombre: 'Suspenso', icono: '🔍', efecto: 'lluvia', fondo: '#0a100f', acento: '#e0a83a', frase: 'Nada es lo que parece.' },
  { id: 'romance', nombre: 'Romance', icono: '🌹', efecto: 'petalos', fondo: '#260d19', acento: '#ff6f91', frase: 'Historias que aceleran el pulso.' },
  { id: 'drama', nombre: 'Drama', icono: '🎭', efecto: 'polvo', fondo: '#14161b', acento: '#c9a27a', frase: 'Lo que duele también se cuenta.' },
  { id: 'fantasia', nombre: 'Fantasía', icono: '🐉', efecto: 'luciernagas', fondo: '#130a2b', acento: '#f5c542', frase: 'Mundos que no existen. Todavía.' },
  { id: 'ciencia-ficcion', nombre: 'Ciencia ficción', icono: '🛸', efecto: 'estrellas', fondo: '#030a16', acento: '#22e4ff', frase: 'El futuro ya empezó.' },
  { id: 'aventura', nombre: 'Aventura', icono: '🧭', efecto: 'hojas', fondo: '#0e1810', acento: '#ff9a3d', frase: 'El camino es la historia.' },
  { id: 'pasion', nombre: 'Pasión', icono: '🔥', efecto: 'brasas', fondo: '#150306', acento: '#ff2e4d', frase: 'Para leer con la puerta cerrada.' },
  { id: 'humor', nombre: 'Humor', icono: '😄', efecto: 'burbujas', fondo: '#fff6dc', acento: '#f0452a', frase: 'Reírse también es leer.' },
  { id: 'poesia', nombre: 'Poesía', icono: '🪶', efecto: 'plumas', fondo: '#f4efe9', acento: '#7d4fbd', frase: 'Pocas palabras, mucho adentro.' },
  { id: 'vida-real', nombre: 'Vida real', icono: '☕', efecto: 'polvo', fondo: '#f6efe4', acento: '#b84a24', frase: 'Pasó de verdad.' },
];

// Tema de la portada del sitio cuando no hay ninguna temática elegida.
export const TEMA_MARCA = { id: 'marca', nombre: 'Todas', icono: '✨', efecto: 'luciernagas', fondo: '#14101c', acento: '#f2a65a', frase: 'Historias para quedarte un rato más.' };

export const TIPOS = [
  { id: 'historia', nombre: 'Historia', plural: 'Historias' },
  { id: 'novela', nombre: 'Novela', plural: 'Novelas' },
  { id: 'relato', nombre: 'Relato', plural: 'Relatos' },
  { id: 'cuento', nombre: 'Cuento', plural: 'Cuentos' },
  { id: 'poema', nombre: 'Poema', plural: 'Poemas' },
];

export const REACCIONES = [
  { id: 'amor', emoji: '❤️', texto: 'Me encantó' },
  { id: 'miedo', emoji: '😱', texto: 'Me dio miedo' },
  { id: 'llanto', emoji: '😢', texto: 'Me hizo llorar' },
  { id: 'risa', emoji: '😂', texto: 'Me hizo reír' },
  { id: 'fuego', emoji: '🔥', texto: 'Quiero más' },
];

export const IDS_TEMAS = TEMAS.map((t) => t.id);
export const IDS_TIPOS = TIPOS.map((t) => t.id);
export const IDS_REACCIONES = REACCIONES.map((r) => r.id);

export function temaPorId(id) {
  return TEMAS.find((t) => t.id === id) || TEMA_MARCA;
}

export function tipoPorId(id) {
  return TIPOS.find((t) => t.id === id) || TIPOS[0];
}
