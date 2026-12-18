// Criptografía de la sesión y del login, todo con WebCrypto (lo único que hay en Workers).

const codificador = new TextEncoder();
export const COOKIE_SESION = 'stc_sesion';
const DURACION_SESION = 7 * 24 * 60 * 60; // segundos

export function aBase64(bytes) {
  let s = '';
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}

export function deBase64(texto) {
  const s = atob(String(texto).replace(/-/g, '+').replace(/_/g, '/'));
  const arr = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) arr[i] = s.charCodeAt(i);
  return arr;
}

const aBase64Url = (bytes) => aBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Comparación en tiempo constante: recorre siempre el largo completo.
export function igualesTiempoConstante(a, b) {
  const x = a instanceof Uint8Array ? a : codificador.encode(String(a));
  const y = b instanceof Uint8Array ? b : codificador.encode(String(b));
  let dif = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) dif |= (x[i % (x.length || 1)] || 0) ^ (y[i % (y.length || 1)] || 0);
  return dif === 0;
}

async function hmac(claveBytes, mensaje) {
  const clave = await crypto.subtle.importKey('raw', claveBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', clave, codificador.encode(mensaje)));
}

function secretoSesion(env) {
  const s = env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET ausente o corto');
  return deBase64(s);
}

// Formato del contrato: pbkdf2$<iteraciones>$<salB64>$<hashB64>.
async function derivar(clave, sal, iteraciones) {
  const base = await crypto.subtle.importKey('raw', codificador.encode(clave), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones }, base, 256);
  return new Uint8Array(bits);
}

// Verifica usuario y clave. Siempre deriva el hash (aunque el usuario esté mal)
// para que el tiempo de respuesta no delate cuál de los dos falló.
export async function verificarCredenciales(env, usuario, clave) {
  const partes = String(env.ADMIN_PASS_HASH || '').split('$');
  const valido = partes.length === 4 && partes[0] === 'pbkdf2';
  const iteraciones = valido ? Math.min(Number(partes[1]) || 0, 100000) : 100000;
  const sal = valido ? deBase64(partes[2]) : new Uint8Array(16);
  const esperado = valido ? deBase64(partes[3]) : new Uint8Array(32);
  const obtenido = await derivar(String(clave), sal, iteraciones || 100000);
  const claveOk = igualesTiempoConstante(obtenido, esperado);
  // El usuario se compara por HMAC para igualar largos y no filtrar nada por tiempo.
  const k = codificador.encode('usuario');
  const usuarioOk = igualesTiempoConstante(await hmac(k, String(usuario)), await hmac(k, String(env.ADMIN_USER || '')));
  return valido && !!env.ADMIN_USER && claveOk && usuarioOk;
}

// La firma incluye el hash de la clave: si Sara cambia la contraseña,
// todas las sesiones abiertas (por ejemplo en un celular perdido) dejan de valer.
async function firmar(env, cuerpo) {
  return aBase64Url(await hmac(secretoSesion(env), `${cuerpo}.${env.ADMIN_USER || ''}.${env.ADMIN_PASS_HASH || ''}`));
}

export async function crearCookieSesion(env, request) {
  const vence = Math.floor(Date.now() / 1000) + DURACION_SESION;
  const aleatorio = aBase64Url(crypto.getRandomValues(new Uint8Array(18)));
  const cuerpo = `${vence}.${aleatorio}`;
  const valor = `${cuerpo}.${await firmar(env, cuerpo)}`;
  return armarCookie(request, valor, DURACION_SESION);
}

export function borrarCookieSesion(request) {
  return armarCookie(request, '', 0);
}

function armarCookie(request, valor, maxAge) {
  const seguro = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE_SESION}=${valor}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${seguro}`;
}

function leerCookie(request, nombre) {
  const cabecera = request.headers.get('Cookie') || '';
  for (const parte of cabecera.split(';')) {
    const i = parte.indexOf('=');
    if (i > 0 && parte.slice(0, i).trim() === nombre) return parte.slice(i + 1).trim();
  }
  return null;
}

// Devuelve true si la cookie de sesión es auténtica y no venció.
export async function haySesion(env, request) {
  try {
    const valor = leerCookie(request, COOKIE_SESION);
    if (!valor || valor.length > 300) return false;
    const partes = valor.split('.');
    if (partes.length !== 3) return false;
    const [vence, aleatorio, firma] = partes;
    if (!/^\d{1,12}$/.test(vence) || Number(vence) < Date.now() / 1000) return false;
    if (!env.ADMIN_USER || !env.ADMIN_PASS_HASH) return false;
    const esperada = await firmar(env, `${vence}.${aleatorio}`);
    return igualesTiempoConstante(firma, esperada);
  } catch {
    return false;
  }
}

// Hash de la IP con el secreto del sitio: sirve para topes sin guardar la IP en claro.
export async function hashIp(env, request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const sal = codificador.encode('ip:' + (env.SESSION_SECRET || 'sin-secreto'));
  return aBase64Url(await hmac(sal, ip)).slice(0, 22);
}

// Las rutas que modifican exigen Origin igual al del sitio (defensa contra CSRF).
export function origenValido(request) {
  const origen = request.headers.get('Origin');
  return !!origen && origen === new URL(request.url).origin;
}
