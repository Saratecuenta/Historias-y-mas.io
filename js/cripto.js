// SaraTeCuenta — cifrado del panel.
// El sitio es estático y el repositorio es público, así que no hay servidor
// que guarde secretos. Lo que no puede ver cualquiera va cifrado:
//
//   llave.json   → "sobre" que solo se abre con usuario + contraseña. Adentro
//                  van la clave de datos (dk) y el token de GitHub.
//   datos/panel/ → borradores e índice, cifrados con la clave de datos.
//
// Al cambiar la contraseña, el panel genera una clave de datos nueva y vuelve a
// cifrar todo con ella (la llave vieja queda en el historial público de Git).
// Módulo puro (WebCrypto): corre igual en el navegador y en Node.

const codificador = new TextEncoder();
const decodificador = new TextDecoder();

export const ITERACIONES = 600000; // PBKDF2-SHA256; frena probar contraseñas contra llave.json
export const CLAVE_MINIMA = 12;

export class ErrorClave extends Error {
  constructor(mensaje = 'Usuario o contraseña incorrectos.') {
    super(mensaje);
    this.name = 'ErrorClave';
  }
}

export function aB64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  // De a tramos: String.fromCharCode con un archivo entero desborda la pila.
  for (let i = 0; i < arr.length; i += 0x8000) s += String.fromCharCode.apply(null, arr.subarray(i, i + 0x8000));
  return btoa(s);
}

export function deB64(texto) {
  const s = atob(String(texto));
  const arr = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) arr[i] = s.charCodeAt(i);
  return arr;
}

export const azar = (n) => crypto.getRandomValues(new Uint8Array(n));

// El usuario entra en la derivación: con el usuario mal, la llave tampoco abre.
function material(usuario, clave) {
  return codificador.encode(String(usuario).trim().toLowerCase() + '\n' + String(clave).normalize('NFC'));
}

async function claveDeEnvoltura(usuario, clave, sal, iteraciones) {
  const base = await crypto.subtle.importKey('raw', material(usuario, clave), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

const importarDk = (dk) => crypto.subtle.importKey('raw', dk, 'AES-GCM', false, ['encrypt', 'decrypt']);

// Arma llave.json. Sin `dk` genera una clave de datos nueva (primera vez).
export async function crearLlave(usuario, clave, { dk = azar(32), token = null } = {}) {
  if (!String(usuario).trim()) throw new Error('Falta el usuario.');
  if (String(clave).length < CLAVE_MINIMA) throw new Error(`La contraseña tiene que tener al menos ${CLAVE_MINIMA} caracteres.`);
  const sal = azar(16);
  const iv = azar(12);
  const envoltura = await claveDeEnvoltura(usuario, clave, sal, ITERACIONES);
  const claro = codificador.encode(JSON.stringify({ dk: aB64(dk), token: token || null }));
  const cifrado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, envoltura, claro);
  return {
    v: 1,
    kdf: { nombre: 'PBKDF2', hash: 'SHA-256', iteraciones: ITERACIONES, sal: aB64(sal) },
    iv: aB64(iv),
    datos: aB64(cifrado),
  };
}

// Abre llave.json. Devuelve { dk: Uint8Array(32), token: string|null }.
// Con usuario o contraseña equivocados lanza ErrorClave (AES-GCM detecta la clave mala).
export async function abrirLlave(llave, usuario, clave) {
  if (!llave || llave.v !== 1 || !llave.kdf || llave.kdf.nombre !== 'PBKDF2' || llave.kdf.hash !== 'SHA-256') {
    throw new Error('El archivo de la llave no tiene el formato esperado.');
  }
  const iteraciones = Number(llave.kdf.iteraciones);
  if (!Number.isInteger(iteraciones) || iteraciones < 100000 || iteraciones > 5000000) {
    throw new Error('El archivo de la llave no tiene el formato esperado.');
  }
  let claro;
  try {
    const envoltura = await claveDeEnvoltura(usuario, clave, deB64(llave.kdf.sal), iteraciones);
    claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(llave.iv) }, envoltura, deB64(llave.datos));
  } catch {
    throw new ErrorClave();
  }
  const secreto = JSON.parse(decodificador.decode(claro));
  return { dk: deB64(secreto.dk), token: typeof secreto.token === 'string' && secreto.token ? secreto.token : null };
}

// Cifra cualquier valor serializable con la clave de datos. Devuelve el sobre { v, iv, datos }.
export async function cifrar(dk, valor) {
  const iv = azar(12);
  const cifrado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await importarDk(dk), codificador.encode(JSON.stringify(valor)));
  return { v: 1, iv: aB64(iv), datos: aB64(cifrado) };
}

export async function descifrar(dk, sobre) {
  if (!sobre || sobre.v !== 1 || typeof sobre.iv !== 'string' || typeof sobre.datos !== 'string') {
    throw new Error('El archivo cifrado no tiene el formato esperado.');
  }
  let claro;
  try {
    claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(sobre.iv) }, await importarDk(dk), deB64(sobre.datos));
  } catch {
    throw new Error('No se pudo abrir un archivo cifrado: no corresponde a esta llave.');
  }
  return JSON.parse(decodificador.decode(claro));
}
