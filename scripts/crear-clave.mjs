// Crea o cambia las credenciales del panel.
//
//   node scripts/crear-clave.mjs             pregunta usuario y contraseña nuevos
//   node scripts/crear-clave.mjs --inicial   genera todo al azar (usuario "sara")
//   opciones: --nueva-puerta (cambia la dirección secreta del panel)
//             --cerrar-sesiones (cambia SESSION_SECRET: cierra la sesión en todos lados)
//             --forzar (permite --inicial aunque ya existan claves)
//
// Escribe .dev.vars (lo que lee el servidor) y MIS-CLAVES.txt (para Sara).

import { pbkdf2Sync, randomBytes, randomInt } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { RUTA_CLAVES, RUTA_DEV_VARS, leerDevVars } from './comun.mjs';

const ITERACIONES = 100000; // tope de PBKDF2 en Cloudflare Workers
const args = new Set(process.argv.slice(2));

// Sin letras que se confunden (0/O, 1/l/I) para que se pueda tipear desde el celular.
const ALFABETO = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PALABRAS = [
  'luna', 'faro', 'brisa', 'cometa', 'tinta', 'pluma', 'bosque', 'nube', 'rio', 'sombra', 'vela', 'mapa',
  'llave', 'lobo', 'zorro', 'cuervo', 'jardin', 'ancla', 'puente', 'farol', 'niebla', 'ceniza', 'coral',
  'menta', 'canela', 'trueno', 'eco', 'sirena', 'dragon', 'ambar', 'cielo', 'marea', 'piedra', 'reloj',
  'baul', 'carta', 'espejo', 'invierno', 'otono', 'verano', 'aurora', 'ocaso', 'medusa', 'lince', 'gato',
  'polilla', 'arena', 'vidrio', 'ruta', 'torre', 'isla', 'grillo', 'ciervo', 'hiedra', 'jazmin', 'tango',
];

function contrasenaAleatoria() {
  // 3 bloques de 4 = 12 caracteres de 55 posibles (~69 bits), con guiones para leerla fácil.
  const bloque = () => Array.from({ length: 4 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');
  return `${bloque()}-${bloque()}-${bloque()}`;
}

function puertaAleatoria() {
  const a = PALABRAS[randomInt(PALABRAS.length)];
  let b = PALABRAS[randomInt(PALABRAS.length)];
  while (b === a) b = PALABRAS[randomInt(PALABRAS.length)];
  return `${a}-${b}-${randomInt(1000, 10000)}`;
}

function hashClave(clave) {
  const sal = randomBytes(16);
  const hash = pbkdf2Sync(clave, sal, ITERACIONES, 32, 'sha256');
  return `pbkdf2$${ITERACIONES}$${sal.toString('base64')}$${hash.toString('base64')}`;
}

const secretoAleatorio = () => randomBytes(32).toString('base64');

// Pregunta por consola. Con oculto=true muestra asteriscos (la contraseña no queda a la vista).
// Sin consola (entrada redirigida) se usa un solo lector de líneas: abrir uno
// por pregunta pierde lo que el anterior ya había leído del buffer.
let lineasEntrada = null;
async function preguntar(texto, oculto = false) {
  if (!process.stdin.isTTY) {
    process.stdout.write(texto);
    lineasEntrada ??= createInterface({ input: process.stdin })[Symbol.asyncIterator]();
    const { value, done } = await lineasEntrada.next();
    if (done) { console.log('\nNo hay más datos de entrada. Cancelado.'); process.exit(1); }
    process.stdout.write('\n');
    return value;
  }
  if (!oculto) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    return new Promise((ok) => rl.question(texto, (r) => { rl.close(); ok(r); }));
  }
  return new Promise((ok) => {
    process.stdout.write(texto);
    let valor = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const alTeclear = (tecla) => {
      for (const c of tecla) {
        if (c === '\r' || c === '\n') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off('data', alTeclear);
          process.stdout.write('\n');
          ok(valor);
          return;
        }
        if (c === '\u0003') { process.stdout.write('\nCancelado.\n'); process.exit(1); }
        if (c === '\u007f' || c === '\b') {
          if (valor.length) { valor = valor.slice(0, -1); process.stdout.write('\b \b'); }
        } else if (c >= ' ') {
          valor += c;
          process.stdout.write('*');
        }
      }
    };
    process.stdin.on('data', alTeclear);
  });
}

function escribirArchivos({ usuario, clave, hash, secreto, puerta }) {
  const devVars = [
    '# SaraTeCuenta: secretos del servidor local. NO subir ni compartir.',
    '# Se generan con scripts/crear-clave.mjs (CAMBIAR-CLAVE.bat).',
    `ADMIN_USER="${usuario}"`,
    `ADMIN_PASS_HASH="${hash}"`,
    `SESSION_SECRET="${secreto}"`,
    `ADMIN_PATH="${puerta}"`,
    '',
  ].join('\n');
  writeFileSync(RUTA_DEV_VARS, devVars, 'utf8');

  const claves = [
    'SaraTeCuenta - tus claves del panel',
    '====================================',
    'IMPORTANTE: este archivo es solo para vos. No se sube a internet ni se comparte',
    '(no lo mandes por WhatsApp, mail ni lo subas a Drive). Guardalo en un lugar seguro.',
    '',
    `Usuario: ${usuario}`,
    `Contraseña: ${clave}`,
    '',
    'Entrada secreta al panel:',
    `  En tu compu (probando):  http://localhost:8788/puerta/${puerta}`,
    `  En internet (publicado): https://saratecuenta.pages.dev/puerta/${puerta}`,
    '  (si al publicar te dan otra dirección, usá esa con /puerta/' + puerta + ' al final)',
    '',
    'Para cambiar la contraseña: doble clic en CAMBIAR-CLAVE.bat',
    'Después de cambiarla, volvé a publicar (PUBLICAR.bat) para que también cambie en internet.',
    '',
  ].join('\r\n');
  writeFileSync(RUTA_CLAVES, String.fromCharCode(0xfeff) + claves, 'utf8'); // BOM: el Bloc de notas muestra bien los acentos
}

async function main() {
  const actuales = leerDevVars();
  const hayClaves = !!(actuales.ADMIN_USER && actuales.ADMIN_PASS_HASH);

  if (args.has('--inicial')) {
    if (hayClaves && !args.has('--forzar')) {
      console.log('Ya hay claves creadas (.dev.vars). Para cambiar la contraseña usá CAMBIAR-CLAVE.bat.');
      console.log('Si de verdad querés generar todo de nuevo, agregá --forzar.');
      process.exit(1);
    }
    const clave = contrasenaAleatoria();
    escribirArchivos({ usuario: 'sara', clave, hash: hashClave(clave), secreto: secretoAleatorio(), puerta: puertaAleatoria() });
    console.log('Listo: se crearon las claves iniciales.');
    console.log('Usuario, contraseña y dirección del panel quedaron en MIS-CLAVES.txt');
    return;
  }

  console.log('Cambiar usuario y contraseña del panel de SaraTeCuenta');
  console.log('-----------------------------------------------------');
  const usuarioActual = actuales.ADMIN_USER || 'sara';
  let usuario = (await preguntar(`Usuario [Enter para dejar "${usuarioActual}"]: `)).trim() || usuarioActual;
  while (!/^[\w.@-]{3,40}$/.test(usuario)) {
    console.log('El usuario tiene que tener entre 3 y 40 letras o números, sin espacios.');
    usuario = (await preguntar('Usuario: ')).trim();
  }

  let clave = '';
  for (;;) {
    clave = await preguntar('Contraseña nueva (mínimo 10 caracteres): ', true);
    if (clave.length < 10) { console.log('Es muy corta: tiene que tener al menos 10 caracteres.'); continue; }
    if (/\s/.test(clave)) { console.log('Sin espacios, por favor.'); continue; }
    const repetida = await preguntar('Repetila: ', true);
    if (repetida !== clave) { console.log('No coinciden. Probemos de nuevo.'); continue; }
    break;
  }

  // Se conservan el secreto de sesión y la puerta salvo que se pida cambiarlos.
  const secreto = args.has('--cerrar-sesiones') || !actuales.SESSION_SECRET ? secretoAleatorio() : actuales.SESSION_SECRET;
  const puerta = args.has('--nueva-puerta') || !actuales.ADMIN_PATH ? puertaAleatoria() : actuales.ADMIN_PATH;
  escribirArchivos({ usuario, clave, hash: hashClave(clave), secreto, puerta });
  console.log('');
  console.log('Listo: la contraseña quedó cambiada en tu compu (y anotada en MIS-CLAVES.txt).');
  console.log('Para que cambie también en internet, publicá de nuevo con PUBLICAR.bat.');
  if (!existsSync(RUTA_CLAVES)) console.log('Atención: no se pudo escribir MIS-CLAVES.txt.');
}

main().catch((e) => {
  console.error('No se pudo guardar la clave:', e.message);
  process.exit(1);
});
