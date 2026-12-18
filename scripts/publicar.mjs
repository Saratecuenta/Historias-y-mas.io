// Publica SaraTeCuenta en Cloudflare Pages (gratis).
//
// Pasos: 1) revisa la sesión de Cloudflare, 2) crea la base D1 si todavía no
// existe y anota su id en wrangler.toml, 3) crea el proyecto de Pages si falta,
// 4) sube las cuatro claves de .dev.vars como secretos, 5) publica la carpeta public/.
// Se puede correr todas las veces que haga falta: lo que ya existe no se vuelve a crear.

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RAIZ, RUTA_CLAVES, WRANGLER, leerDevVars, wranglerInstalado } from './comun.mjs';

process.chdir(RAIZ);

const PROYECTO = 'saratecuenta';
const BASE_D1 = 'saratecuenta';
const RAMA = 'main';
const ID_RELLENO = '00000000-0000-0000-0000-000000000000';
const RUTA_TOML = join(RAIZ, 'wrangler.toml');
const SECRETOS = ['ADMIN_USER', 'ADMIN_PASS_HASH', 'SESSION_SECRET', 'ADMIN_PATH'];

function paso(n, texto) {
  console.log(`\n[${n}/5] ${texto}`);
}

function cortar(mensaje) {
  console.error(`\nNo se pudo publicar: ${mensaje}`);
  process.exit(1);
}

// Corre wrangler con node directo (sin shell) y devuelve su salida.
function wrangler(args, { entrada, mostrar = false } = {}) {
  const r = spawnSync(process.execPath, [WRANGLER, ...args], {
    cwd: RAIZ,
    input: entrada,
    encoding: 'utf8',
    stdio: [entrada === undefined ? 'inherit' : 'pipe', mostrar ? 'inherit' : 'pipe', mostrar ? 'inherit' : 'pipe'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', FORCE_COLOR: '0' },
    maxBuffer: 20 * 1024 * 1024,
  });
  return { ok: r.status === 0, salida: `${r.stdout || ''}\n${r.stderr || ''}` };
}

function jsonDe(salida) {
  // wrangler a veces imprime avisos antes del JSON: se toma desde el primer [ o {.
  const i = salida.search(/[[{]/);
  if (i < 0) return null;
  try { return JSON.parse(salida.slice(i).trim()); } catch { return null; }
}

function idDeLaBase() {
  const lista = jsonDe(wrangler(['d1', 'list', '--json']).salida);
  const base = Array.isArray(lista) ? lista.find((b) => b.name === BASE_D1) : null;
  return base ? base.uuid : null;
}

function main() {
  if (!wranglerInstalado()) cortar('faltan las dependencias. Corré "npm install" en esta carpeta.');
  const vars = leerDevVars();
  const faltan = SECRETOS.filter((k) => !vars[k]);
  if (faltan.length) cortar(`faltan claves en .dev.vars (${faltan.join(', ')}). Corré CAMBIAR-CLAVE.bat primero.`);

  paso(1, 'Revisando tu sesión de Cloudflare...');
  const quien = wrangler(['whoami']).salida;
  if (/not authenticated|wrangler login/i.test(quien) || !/logged in|associated with/i.test(quien)) {
    console.log('Todavía no conectaste tu cuenta de Cloudflare en esta compu.');
    console.log('1. Abrí una ventana de comandos en esta carpeta y escribí:  npx wrangler login');
    console.log('2. Se abre el navegador: entrá con tu cuenta de Cloudflare (es gratis) y aceptá.');
    console.log('3. Después volvé a hacer doble clic en PUBLICAR.bat.');
    process.exit(1);
  }
  console.log('Sesión OK.');

  paso(2, 'Preparando la base de datos...');
  let toml = readFileSync(RUTA_TOML, 'utf8');
  if (toml.includes(ID_RELLENO)) {
    let id = idDeLaBase();
    if (!id) {
      console.log('Creando la base "saratecuenta" en Cloudflare...');
      const creada = wrangler(['d1', 'create', BASE_D1]);
      if (!creada.ok) {
        console.error(creada.salida);
        cortar('Cloudflare no dejó crear la base de datos (mirá el mensaje de arriba).');
      }
      const m = creada.salida.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
      id = m ? m[0] : idDeLaBase();
    } else {
      console.log('La base ya existía en tu cuenta; la reutilizo.');
    }
    if (!id) cortar('no encontré el id de la base de datos recién creada.');
    toml = toml.replace(ID_RELLENO, id);
    writeFileSync(RUTA_TOML, toml, 'utf8');
    console.log(`Base lista. Su id quedó anotado en wrangler.toml (${id}).`);
  } else {
    console.log('La base ya estaba configurada.');
  }

  paso(3, 'Revisando el proyecto de Pages...');
  const proyectos = jsonDe(wrangler(['pages', 'project', 'list', '--json']).salida);
  const nombreDe = (p) => p && (p.name || p['Project Name']);
  let proyecto = Array.isArray(proyectos) ? proyectos.find((p) => nombreDe(p) === PROYECTO) : null;
  if (!proyecto) {
    console.log('Creando el proyecto "saratecuenta"...');
    const creado = wrangler(['pages', 'project', 'create', PROYECTO, '--production-branch', RAMA]);
    if (!creado.ok && !/already exists/i.test(creado.salida)) {
      console.error(creado.salida);
      cortar('Cloudflare no dejó crear el proyecto de Pages (mirá el mensaje de arriba).');
    }
    const otra = jsonDe(wrangler(['pages', 'project', 'list', '--json']).salida);
    proyecto = Array.isArray(otra) ? otra.find((p) => nombreDe(p) === PROYECTO) : null;
    console.log('Proyecto creado.');
  } else {
    console.log('El proyecto ya existía.');
  }

  paso(4, 'Subiendo las claves del panel (quedan guardadas en secreto en Cloudflare)...');
  for (const nombre of SECRETOS) {
    const r = wrangler(['pages', 'secret', 'put', nombre, '--project-name', PROYECTO], { entrada: vars[nombre] });
    if (!r.ok) {
      // No se muestra la salida completa por si incluyera el valor.
      cortar(`no se pudo guardar el secreto ${nombre}. Probá de nuevo en un rato.`);
    }
    console.log(`  ${nombre}: guardado`);
  }

  paso(5, 'Publicando el sitio...');
  const publicado = wrangler(['pages', 'deploy', '--project-name', PROYECTO, '--branch', RAMA, '--commit-dirty=true']);
  console.log(publicado.salida.trim());
  if (!publicado.ok) cortar('la publicación falló (mirá el mensaje de arriba).');

  // Dirección principal: la del proyecto (sin el prefijo de cada publicación).
  const dominios = proyecto && (proyecto.subdomain || proyecto['Project Domains'] || '');
  let sitio = String(dominios).split(/[,\s]+/).find((d) => d.endsWith('.pages.dev'));
  if (!sitio) {
    const m = publicado.salida.match(/https:\/\/(?:[a-z0-9]+\.)?([a-z0-9-]+\.pages\.dev)/i);
    sitio = m && m[1];
  }
  const url = sitio ? `https://${sitio.replace(/^https?:\/\//, '')}` : null;

  if (url) {
    try {
      const claves = readFileSync(RUTA_CLAVES, 'utf8')
        .replace(/(En internet \(publicado\): ).*/, `$1${url}/puerta/${vars.ADMIN_PATH}`);
      writeFileSync(RUTA_CLAVES, claves, 'utf8');
    } catch { /* MIS-CLAVES.txt es opcional */ }
  }

  console.log('\n¡Listo! SaraTeCuenta está publicado.');
  if (url) {
    console.log(`Tu sitio: ${url}`);
    console.log('La dirección de tu panel quedó anotada en MIS-CLAVES.txt.');
  }
  console.log('Los cambios pueden tardar un minuto en verse.');
}

main();
