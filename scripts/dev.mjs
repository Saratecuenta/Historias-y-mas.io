// Servidor local: node scripts/dev.mjs [--port 8788] [--abrir]
//
// Se para en la raíz del proyecto antes de lanzar wrangler porque, en Windows,
// "wrangler pages dev" lanzado desde otra carpeta se cae con "write EOF".
// Al cerrarse mata a wrangler y a sus hijos (workerd) para no dejar el puerto tomado.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { RAIZ, WRANGLER, wranglerInstalado } from './comun.mjs';

process.chdir(RAIZ);

const args = process.argv.slice(2);
const iPuerto = args.indexOf('--port');
const puerto = iPuerto >= 0 ? Number(args[iPuerto + 1]) : 8788;
const abrir = args.includes('--abrir');
if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) {
  console.error('Puerto inválido. Ejemplo: node scripts/dev.mjs --port 8788');
  process.exit(1);
}

if (!wranglerInstalado()) {
  console.error('Falta instalar las dependencias. Corré "npm install" en esta carpeta.');
  process.exit(1);
}
if (!existsSync(join(RAIZ, '.dev.vars'))) {
  console.error('Faltan las claves del panel. Corré "node scripts/crear-clave.mjs --inicial".');
  process.exit(1);
}

const url = `http://localhost:${puerto}`;
const hijo = spawn(process.execPath, [WRANGLER, 'pages', 'dev', '--port', String(puerto)], {
  cwd: RAIZ,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
});

let abierto = false;
function reenviar(destino) {
  return (trozo) => {
    destino.write(trozo);
    if (abrir && !abierto && /Ready on/i.test(trozo.toString())) {
      abierto = true;
      console.log(`\nSaraTeCuenta está andando en ${url}  (para apagarlo cerrá esta ventana o apretá Ctrl+C)\n`);
      abrirNavegador(url);
    }
  };
}
hijo.stdout.on('data', reenviar(process.stdout));
hijo.stderr.on('data', reenviar(process.stderr));

function abrirNavegador(direccion) {
  const [cmd, ...resto] = process.platform === 'win32'
    ? ['cmd', '/c', 'start', '""', direccion]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', direccion];
  spawn(cmd, resto, { stdio: 'ignore', detached: true, windowsVerbatimArguments: process.platform === 'win32' }).unref();
}

let cerrando = false;
function matarHijo() {
  if (hijo.exitCode !== null) return;
  if (process.platform === 'win32') {
    // child.kill() no alcanza a los nietos (workerd) en Windows.
    spawnSync('taskkill', ['/T', '/F', '/PID', String(hijo.pid)], { stdio: 'ignore' });
  } else {
    hijo.kill('SIGTERM');
  }
}

function cerrar(codigo = 0) {
  if (cerrando) return;
  cerrando = true;
  matarHijo();
  process.exit(codigo);
}

process.on('SIGINT', () => cerrar(0));
process.on('SIGTERM', () => cerrar(0));
process.on('SIGHUP', () => cerrar(0));
process.on('exit', matarHijo);
hijo.on('exit', (codigo) => {
  if (!cerrando) {
    cerrando = true;
    process.exit(codigo ?? 0);
  }
});
