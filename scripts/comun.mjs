// Utilidades compartidas por los scripts de la compu (no se publican).

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
export const RUTA_DEV_VARS = join(RAIZ, '.dev.vars');
export const RUTA_CLAVES = join(RAIZ, 'MIS-CLAVES.txt');
export const WRANGLER = join(RAIZ, 'node_modules', 'wrangler', 'bin', 'wrangler.js');

// .dev.vars: líneas CLAVE=valor o CLAVE="valor".
export function leerDevVars() {
  const vars = {};
  if (!existsSync(RUTA_DEV_VARS)) return vars;
  for (const linea of readFileSync(RUTA_DEV_VARS, 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let valor = m[2];
    if (/^".*"$/.test(valor) || /^'.*'$/.test(valor)) valor = valor.slice(1, -1);
    vars[m[1]] = valor;
  }
  return vars;
}

// MIS-CLAVES.txt: busca "Usuario:" y "Contraseña:".
export function leerMisClaves() {
  if (!existsSync(RUTA_CLAVES)) return {};
  const texto = readFileSync(RUTA_CLAVES, 'utf8');
  const usuario = texto.match(/^\s*Usuario:\s*(\S+)\s*$/m);
  const clave = texto.match(/^\s*Contraseña:\s*(\S+)\s*$/m);
  return { usuario: usuario && usuario[1], clave: clave && clave[1] };
}

export function wranglerInstalado() {
  return existsSync(WRANGLER);
}
