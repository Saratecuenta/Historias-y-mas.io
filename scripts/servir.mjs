// SaraTeCuenta — servidor de prueba para la compu.
// Sirve la carpeta del proyecto igual que GitHub Pages: dentro de la subcarpeta
// /Historias-y-mas.io/, con index.html en las carpetas y 404.html para lo que
// no existe. Así, lo que anda acá anda publicado. Sin dependencias.
//
//   node scripts/servir.mjs [--port 8788]

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const BASE = '/Historias-y-mas.io/';
const args = process.argv.slice(2);
const iPuerto = args.indexOf('--port');
const PUERTO = Number(iPuerto >= 0 ? args[iPuerto + 1] : process.env.PORT) || 8788;

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8', '.ico': 'image/x-icon',
};

// Lo que no forma parte del sitio no se sirve (en GitHub tampoco está: lo excluye .gitignore).
const PRIVADO = /^(\.git|\.wrangler|\.dev\.vars|node_modules|MIS-CLAVES\.txt|ENLACE-PARA-COMPARTIR\.txt)(\/|$)/i;

async function archivo(ruta) {
  try {
    const info = await stat(ruta);
    return info.isDirectory() ? 'carpeta' : 'archivo';
  } catch {
    return null;
  }
}

async function responder(res, estado, ruta) {
  const cuerpo = await readFile(ruta);
  res.writeHead(estado, {
    'Content-Type': TIPOS[extname(ruta).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  res.end(cuerpo);
}

async function noEncontrado(res) {
  try {
    await responder(res, 404, join(RAIZ, '404.html'));
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('No encontrado');
  }
}

const servidor = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end();
    }
    if (url.pathname === '/' || url.pathname === BASE.slice(0, -1)) {
      res.writeHead(302, { Location: BASE });
      return res.end();
    }
    if (!url.pathname.startsWith(BASE)) return noEncontrado(res);

    let relativa;
    try {
      relativa = decodeURIComponent(url.pathname.slice(BASE.length));
    } catch {
      return noEncontrado(res);
    }
    const ruta = normalize(join(RAIZ, relativa));
    // Nada fuera de la carpeta del proyecto, ni archivos privados.
    if (!(ruta + sep).startsWith(normalize(RAIZ)) || PRIVADO.test(relativa.replace(/\\/g, '/'))) return noEncontrado(res);

    const tipo = await archivo(ruta);
    if (tipo === 'archivo') return responder(res, 200, ruta);
    if (tipo === 'carpeta') {
      // Como GitHub Pages: una carpeta sin barra final redirige a la versión con barra.
      if (!url.pathname.endsWith('/')) {
        res.writeHead(301, { Location: url.pathname + '/' + url.search });
        return res.end();
      }
      const indice = join(ruta, 'index.html');
      if ((await archivo(indice)) === 'archivo') return responder(res, 200, indice);
    }
    return noEncontrado(res);
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Error del servidor de prueba: ' + (error && error.message));
  }
});

servidor.listen(PUERTO, () => {
  console.log('');
  console.log('  SaraTeCuenta está andando en esta compu:');
  console.log(`    http://localhost:${PUERTO}${BASE}`);
  console.log('');
  console.log('  Para cortarlo: Ctrl + C (o cerrá esta ventana).');
});
