// Comparte el sitio de ESTA compu por un túnel de Cloudflare, sin publicarlo:
//   node scripts/compartir.mjs [--port 8788]
//
// Prende el sitio local si no está prendido, abre un túnel rápido
// (cloudflared, sin cuenta) y muestra la dirección https://….trycloudflare.com
// para pasarle a quien lo tenga que ver. Funciona mientras esta ventana y la
// compu sigan prendidas; cada vez que se abre, la dirección es otra.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { RAIZ, leerDevVars } from './comun.mjs';

process.chdir(RAIZ);

const args = process.argv.slice(2);
const iPuerto = args.indexOf('--port');
const puerto = iPuerto >= 0 ? Number(args[iPuerto + 1]) : 8788;
const RUTA_ENLACE = join(RAIZ, 'ENLACE-PARA-COMPARTIR.txt');
const local = `http://localhost:${puerto}`;
const hijos = [];

// cloudflared instalado con winget no siempre queda en el PATH de la ventana abierta.
function buscarCloudflared() {
  const enPath = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['cloudflared'], { encoding: 'utf8' });
  const primera = (enPath.stdout || '').split(/\r?\n/).find((l) => l.trim());
  if (enPath.status === 0 && primera) return primera.trim();
  const paquetes = join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  if (existsSync(paquetes)) {
    for (const carpeta of readdirSync(paquetes)) {
      const exe = join(paquetes, carpeta, 'cloudflared.exe');
      if (/cloudflared/i.test(carpeta) && existsSync(exe)) return exe;
    }
  }
  return null;
}

function puertoAbierto() {
  return new Promise((resolver) => {
    const s = connect({ port: puerto, host: '127.0.0.1' });
    s.once('connect', () => { s.destroy(); resolver(true); });
    s.once('error', () => resolver(false));
    s.setTimeout(1500, () => { s.destroy(); resolver(false); });
  });
}

function matar(hijo) {
  if (!hijo || hijo.exitCode !== null) return;
  // child.kill() no alcanza a los nietos (workerd) en Windows.
  if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(hijo.pid)], { stdio: 'ignore' });
  else hijo.kill('SIGTERM');
}

let cerrando = false;
function cerrar(codigo = 0) {
  if (cerrando) return;
  cerrando = true;
  hijos.forEach(matar);
  try { rmSync(RUTA_ENLACE, { force: true }); } catch { /* da igual */ }
  process.exit(codigo);
}
process.on('SIGINT', () => cerrar(0));
process.on('SIGTERM', () => cerrar(0));
process.on('SIGHUP', () => cerrar(0));
process.on('exit', () => hijos.forEach(matar));

const cloudflared = buscarCloudflared();
if (!cloudflared) {
  console.error('Falta el programa de túneles de Cloudflare. Instalalo con:  winget install Cloudflare.cloudflared');
  process.exit(1);
}

if (!(await puertoAbierto())) {
  console.log(`Prendiendo el sitio en ${local} ...`);
  const sitio = spawn(process.execPath, [join(RAIZ, 'scripts', 'dev.mjs'), '--port', String(puerto)], { cwd: RAIZ, stdio: 'ignore' });
  hijos.push(sitio);
  sitio.on('exit', () => { if (!cerrando) { console.error('El sitio local se apagó.'); cerrar(1); } });
  let listo = false;
  for (let i = 0; i < 60 && !listo; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    listo = await puertoAbierto();
  }
  if (!listo) { console.error('El sitio local no arrancó. Probá primero con INICIAR-LOCAL.bat.'); cerrar(1); }
} else {
  console.log(`El sitio ya estaba prendido en ${local}.`);
}

console.log('Abriendo el túnel de Cloudflare...');
const tunel = spawn(cloudflared, ['tunnel', '--no-autoupdate', '--url', local], { cwd: RAIZ, stdio: ['ignore', 'pipe', 'pipe'] });
hijos.push(tunel);

let anunciado = false;
function mirar(trozo) {
  const texto = trozo.toString();
  const m = texto.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
  if (m && !anunciado) {
    anunciado = true;
    const publica = m[0];
    const puerta = leerDevVars().ADMIN_PATH;
    const lineas = [
      'SaraTeCuenta - enlace para compartir (sirve mientras la ventana negra siga abierta)',
      '',
      `Sitio:  ${publica}`,
      puerta ? `Panel:  ${publica}/puerta/${puerta}   (usuario y contraseña: los de MIS-CLAVES.txt)` : '',
      '',
      'Cada vez que se vuelve a compartir, la dirección cambia.',
    ].filter((l) => l !== null);
    try { writeFileSync(RUTA_ENLACE, lineas.join('\r\n') + '\r\n'); } catch { /* solo es una ayuda */ }
    console.log('\n==============================================================');
    console.log(' Pasale esta dirección a quien lo tenga que ver:');
    console.log(`   ${publica}`);
    console.log(' (también quedó anotada en ENLACE-PARA-COMPARTIR.txt)');
    console.log(' Para dejar de compartir, cerrá esta ventana.');
    console.log('==============================================================\n');
  }
  if (/\b(ERR|error)\b/.test(texto) && !/context canceled/.test(texto)) process.stderr.write(texto);
}
tunel.stdout.on('data', mirar);
tunel.stderr.on('data', mirar);
tunel.on('exit', (codigo) => {
  if (!cerrando) { console.error('El túnel se cerró.'); cerrar(codigo ?? 1); }
});
