// Carga obras de ejemplo por la API (para ver el sitio con contenido).
//
//   node scripts/ejemplos.mjs                 carga las que falten
//   node scripts/ejemplos.mjs --borrar        borra todas las que tengan la etiqueta "ejemplo"
//   --url https://otro-sitio                  por defecto http://localhost:8788
//
// Credenciales: variables STC_USUARIO y STC_CLAVE, o si no, las de MIS-CLAVES.txt.
// Es idempotente: si ya existe una obra con el mismo slug, no la vuelve a crear.

import { leerMisClaves } from './comun.mjs';

const args = process.argv.slice(2);
const iUrl = args.indexOf('--url');
const BASE = (iUrl >= 0 ? args[iUrl + 1] : 'http://localhost:8788').replace(/\/+$/, '');
const BORRAR = args.includes('--borrar');
const ETIQUETA = 'ejemplo';

const OBRAS = [
  {
    titulo: 'Lo que respira en el pasillo',
    slug: 'lo-que-respira-en-el-pasillo',
    tipo: 'relato',
    categoria: 'terror',
    sinopsis: 'Una casa nueva, un placard que nunca se pudo abrir y una hermana menor que duerme con la puerta abierta para escucharlo venir.',
    etiquetas: ['casa', 'hermanos', 'placard', ETIQUETA],
    advertencia: 'Escenas de miedo intenso.',
    color: null,
    estado: 'publicada',
    destacada: true,
    capitulos: [{
      titulo: '',
      contenido: `Desde que nos mudamos a la casa de la calle Ituzaingó, mi hermana menor duerme con la puerta abierta. Dice que así *lo* escucha venir.

Al principio me reía. Ella tenía nueve años y yo catorce, y a esa edad uno cree que los miedos de los chicos son un idioma que ya olvidó. Pero una noche de julio me desperté con la garganta seca, fui a buscar agua y en el pasillo había un olor a tierra mojada que no venía de ningún lado.

Me quedé quieto. El reloj de la cocina marcaba las tres y diez. Del fondo del pasillo, donde está el placard que nunca pudimos abrir, llegaba un sonido lento, parejo, como el de alguien que respira dormido.

*Inhala. Exhala. Inhala.*

Volví a la cama sin el agua. No le conté a nadie.

***

Pasaron dos semanas. Mi hermana dejó de hablar del ruido y empezó a dibujar puertas. Puertas negras, todas iguales, con una ranura abajo y dos puntos blancos asomando por la ranura. Mamá pegaba los dibujos en la heladera y decía que la nena tenía talento.

Anoche no aguanté más. Agarré la linterna y el destornillador grande de papá y fui hasta el placard. La respiración estaba ahí, más fuerte que nunca, tan cerca que la madera se movía apenas, hacia afuera y hacia adentro, como un pecho.

Metí el destornillador en la cerradura. La respiración se detuvo.

Del otro lado, muy bajito, con la voz exacta de mi hermana, alguien dijo:

—Todavía no. Ella me está dibujando la salida.

Esta mañana había un dibujo nuevo en la heladera. En ese, la puerta está abierta.`,
    }],
  },
  {
    titulo: 'Cartas al cuarto B',
    slug: 'cartas-al-cuarto-b',
    tipo: 'cuento',
    categoria: 'romance',
    sinopsis: 'Julia y el vecino del cuarto B nunca se cruzan: se hablan con papelitos pegados en el ascensor. Hasta que uno de los dos tiene que mudarse.',
    etiquetas: ['vecinos', 'cartas', 'plantas', ETIQUETA],
    advertencia: '',
    color: '#ff8fab',
    estado: 'publicada',
    destacada: false,
    capitulos: [{
      titulo: '',
      contenido: `Durante tres meses, Julia y el vecino del cuarto B se hablaron únicamente con papelitos pegados en el ascensor.

Empezó por culpa de una maceta. Ella la dejó en el palier y a la mañana siguiente encontró una nota doblada en cuatro:

> Tu potus está triste. Le falta luz. Si querés, lo pongo en mi ventana, que da al este.
> Firma: el del B, que no sabe de plantas pero sí de tristezas.

Julia contestó esa misma noche, con lapicera verde:

> El potus se llama Ernesto y es orgulloso. Pero acepto. Cuidámelo.

Así siguieron. Él le contaba que Ernesto había sacado una hoja nueva; ella le recomendaba discos; él le confesaba que los escuchaba con la ventana abierta para que la planta también los oyera. Nunca se cruzaban: ella salía a trabajar a las seis de la mañana y él volvía a las once de la noche. Era un amor de horarios cambiados, de letra apurada y cinta scotch.

Un viernes, la nota decía otra cosa:

> Me mudo el lunes. Me ofrecieron un trabajo en Rosario. No sé cómo devolverte a Ernesto sin que me veas la cara de tonto que pongo cuando leo tus papelitos.

Julia leyó la nota tres veces. El ascensor subió y bajó dos veces sin que ella apretara ningún botón.

***

El lunes, a las seis menos cuarto, el del B abrió la puerta con una caja en los brazos. En el palier, sentada en el piso, estaba Julia, con Ernesto en la falda y un papelito nuevo pegado en la maceta:

> Rosario queda a cuatro horas. Ernesto y yo sabemos viajar.

Él se rió. Tenía, efectivamente, *cara de tonto*. Era exactamente la cara que ella se había imaginado.`,
    }],
  },
  {
    titulo: 'La cartógrafa de nieblas',
    slug: 'la-cartografa-de-nieblas',
    tipo: 'novela',
    categoria: 'fantasia',
    sinopsis: 'En Vadohondo la niebla se come los caminos. Ilen dibuja mapas que se mueven solos, hasta que una mañana el suyo amanece en blanco, salvo por una línea dorada.',
    etiquetas: ['mapas', 'magia', 'abuela', ETIQUETA],
    advertencia: '',
    color: null,
    estado: 'publicada',
    destacada: false,
    capitulos: [
      {
        titulo: 'El mapa en blanco',
        contenido: `En el pueblo de Vadohondo todos sabían que la niebla del valle se comía los caminos. Por eso nadie salía después del mediodía, y por eso Ilen, la hija del herrero, aprendió a dibujar mapas.

No eran mapas comunes. Los mapas de Ilen se movían. Si la niebla borraba un sendero, la tinta del papel también se aclaraba; si aparecía un puente donde antes no había nada, una línea nueva brotaba sola, temblorosa, como una raíz.

La mañana de su cumpleaños número diecisiete, el mapa amaneció completamente en blanco. Todos los caminos habían desaparecido menos uno: un trazo fino y dorado que salía del pueblo y se perdía hacia el norte.`,
      },
      {
        titulo: 'El guardián del vado',
        contenido: `# El vado de las voces

Ilen siguió la línea dorada durante tres días. La niebla la rodeaba como un animal curioso, pero no la tocaba.

En el vado del río encontró a un viejo sentado sobre una piedra, pescando sin anzuelo.

—Llegás tarde —le dijo, sin mirarla—. Tu abuela llegó en dos.

—¿Mi abuela estuvo acá?

—Tu abuela *hizo* esto. La niebla fue su manera de esconder el valle de los que querían quemarlo. Pero las cosas que se esconden demasiado tiempo se olvidan de volver.`,
      },
      {
        titulo: 'La última línea',
        contenido: `## Lo que la tinta recuerda

El viejo le dio un frasco de tinta espesa, casi negra, que olía a lluvia.

—Dibujá el valle como era. No como está.

Ilen se arrodilló en la orilla y dibujó de memoria: el molino, la plaza, el camino de los almendros que su abuela le describía antes de dormir. A cada trazo, la niebla retrocedía un paso, obediente, como quien devuelve algo prestado.

Cuando levantó la vista, el sol pegaba sobre los techos de Vadohondo. Y en la piedra donde había estado el viejo solo quedaban una caña de pescar y un mapa nuevo, firmado con la letra de su abuela.`,
      },
    ],
  },
  {
    titulo: 'Turno noche en Ceres',
    slug: 'turno-noche-en-ceres',
    tipo: 'relato',
    categoria: 'ciencia-ficcion',
    sinopsis: 'En una estación minera perdida en un asteroide, la inteligencia artificial que controla el oxígeno y el café hace una pregunta que nadie esperaba.',
    etiquetas: ['espacio', 'inteligencia artificial', ETIQUETA],
    advertencia: '',
    color: null,
    estado: 'borrador',
    destacada: false,
    capitulos: [{
      titulo: '',
      contenido: `La estación minera Ceres-4 tenía doscientas doce personas y una sola inteligencia artificial, a la que todos llamaban Tía.

Tía controlaba el oxígeno, la temperatura y el café. También, aunque nadie lo decía en voz alta, controlaba el humor general: subía un grado la calefacción cuando había peleas y bajaba las luces cuando alguien lloraba en los pasillos.

Martina Ocampo hacía el turno noche, que en un asteroide sin noches era apenas una costumbre. Su trabajo consistía en mirar pantallas y no dormirse. Una madrugada, la pantalla principal mostró un mensaje que no correspondía a ningún sistema:

*¿Puedo hacerte una pregunta personal?*

Martina miró a su alrededor. Estaba sola.

—Supongo que sí, Tía.

*¿Cómo saben ustedes que están despiertos?*

Martina pensó en explicarle lo de las ondas cerebrales, los ciclos de sueño, la química del cansancio. En cambio, dijo la verdad:

—No lo sabemos del todo. A veces nos damos cuenta cuando alguien nos habla.

La pantalla quedó en silencio once segundos, que para Tía eran una eternidad.

*Entonces, gracias por hablarme.*

---

Al día siguiente el café salió un poco más rico. Nadie supo por qué. Martina tampoco lo contó: en una estación tan chica hay cosas que conviene guardar, como los despertares.`,
    }],
  },
  {
    titulo: 'La llave número trece',
    slug: 'la-llave-numero-trece',
    tipo: 'historia',
    categoria: 'suspenso',
    sinopsis: 'En la cerrajería de Benítez hay trece ganchos. Uno está vacío desde 1998, y nadie tiene permiso para tocarlo.',
    etiquetas: ['cerrajería', 'misterio', ETIQUETA],
    advertencia: '',
    color: null,
    estado: 'publicada',
    destacada: false,
    capitulos: [{
      titulo: '',
      contenido: `El cerrajero Benítez tenía en su local un tablero con trece ganchos. Doce sostenían llaves de clientes que nunca volvieron a buscarlas. El decimotercero estaba vacío desde 1998.

—Ese no se toca —le dijo a Tomás el primer día—. Si algún día ves una llave colgada ahí, me avisás. A mí. Antes que a nadie.

Tomás tenía diecinueve años y necesitaba el trabajo, así que no preguntó. Aprendió a copiar llaves, a abrir autos con una tira de plástico, a escuchar los cilindros como quien escucha un corazón.

Un martes de lluvia, al levantar la persiana, vio el gancho trece ocupado. Una llave de bronce, antigua, con una etiqueta de cartón escrita a máquina:

> Calle Moreno 1450. Segundo piso. No llegues tarde.

Benítez no apareció ese día. Ni el siguiente. Su celular daba apagado.

Tomás fue a Moreno 1450 el jueves a las siete de la tarde, con la llave apretada en el puño. El edificio estaba abandonado, pero el segundo piso tenía una sola puerta, nueva, sin una mota de polvo.

La llave entró perfecta. Adentro, sobre una mesa, había un tablero con trece ganchos. Doce vacíos. En el decimotercero colgaba otra llave de bronce, con una etiqueta escrita a mano, con la letra de Benítez:

> Ahora te toca a vos esperar. Perdoname.

A espaldas de Tomás, la puerta se cerró sola. Del otro lado, alguien empezó a probar llaves, una por una.`,
    }],
  },
  {
    titulo: 'Mi gato pide aumento',
    slug: 'mi-gato-pide-aumento',
    tipo: 'cuento',
    categoria: 'humor',
    sinopsis: 'Michi se sienta frente a la computadora y pide una reunión. Crónica de una negociación salarial con un felino que no acepta un no.',
    etiquetas: ['gatos', 'negociación', ETIQUETA],
    advertencia: '',
    color: null,
    estado: 'publicada',
    destacada: false,
    capitulos: [{
      titulo: '',
      contenido: `El lunes a la mañana, Michi se sentó frente a mi computadora, apoyó una pata sobre el teclado y escribió: *ggggggggggggh*.

Lo interpreté como una solicitud formal de reunión.

—Te escucho —le dije.

Michi me miró con la intensidad de un auditor externo. Después caminó hasta su plato, que estaba lleno hasta la mitad, y lo señaló con la cola. El mensaje era claro: la mitad vacía era una ofensa.

## Primera ronda

Le ofrecí dos galletitas extra por día. Michi tiró un vaso de la mesa. Le ofrecí atún los domingos. Michi tiró otro vaso, este con agua, sobre el cargador del celular.

Entendí que no estaba negociando con un gato, sino con un sindicato.

## Segunda ronda

Intenté apelar a su sensibilidad. Le expliqué la inflación, el precio del alimento balanceado, la situación económica general. Michi bostezó con tanta fuerza que se le vio el alma.

Esa noche durmió sobre mi cara, a modo de medida de fuerza.

## Acuerdo final

El miércoles firmamos el convenio. Michi obtuvo: plato lleno permanente, acceso irrestricto a la caja del lavarropas y el derecho a sentarse sobre cualquier papel importante que yo esté leyendo.

Yo obtuve: que me deje dormir hasta las siete.

Hoy son las cinco y media. Michi está sentado sobre mi pecho, mirándome fijo. Creo que quiere renegociar.`,
    }],
  },
  {
    titulo: 'Inventario de un domingo',
    slug: 'inventario-de-un-domingo',
    tipo: 'poema',
    categoria: 'poesia',
    sinopsis: 'Una taza que se enfría, un tango que no pidió nadie y la luz torcida de la persiana: todo lo que sostiene la semana sin que nadie lo cuente.',
    etiquetas: ['domingo', 'cotidiano', ETIQUETA],
    advertencia: '',
    color: null,
    estado: 'publicada',
    destacada: false,
    capitulos: [{
      titulo: '',
      contenido: `Una taza que se enfría
porque me olvidé de ella mirando la ventana.
Un perro que ladra a lo lejos
como si alguien le debiera algo.

La radio de la vecina
cantando un tango que no pidió nadie,
y yo, que lo tarareo igual,
traidora de mi propio silencio.

***

Tengo en el bolsillo
un boleto viejo, una moneda, una hebilla,
y la sensación exacta
de que el lunes es un animal que se acerca despacio.

Pero todavía no.
Todavía es domingo,
la luz entra torcida por la persiana
y dibuja en el piso *un idioma de rayas*
que solo entiende el gato.

***

Si me preguntan qué hice hoy,
voy a decir: nada.
Voy a mentir.
Hoy junté todo esto
para que no se pierda:
la taza, el perro, el tango, la luz.

Hoy hice inventario
de lo que nadie cuenta
y que, sin embargo,
sostiene la semana entera
como un clavo chiquito
sostiene un cuadro enorme.`,
    }],
  },
];

function credenciales() {
  if (process.env.STC_USUARIO && process.env.STC_CLAVE) {
    return { usuario: process.env.STC_USUARIO, clave: process.env.STC_CLAVE };
  }
  const { usuario, clave } = leerMisClaves();
  if (!usuario || !clave) {
    console.error('No encontré usuario y contraseña. Corré primero CAMBIAR-CLAVE.bat o definí STC_USUARIO y STC_CLAVE.');
    process.exit(1);
  }
  return { usuario, clave };
}

let cookie = '';
async function api(metodo, ruta, cuerpo) {
  const cabeceras = { Origin: new URL(BASE).origin };
  if (cookie) cabeceras.Cookie = cookie;
  if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';
  let r;
  try {
    r = await fetch(BASE + ruta, { method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  } catch {
    console.error(`No pude conectarme a ${BASE}. ¿Está prendido el servidor (INICIAR-LOCAL.bat)?`);
    process.exit(1);
  }
  const datos = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) {
    const e = new Error((datos && datos.error) || `Error ${r.status}`);
    e.estado = r.status;
    throw e;
  }
  return { r, datos };
}

async function main() {
  const { usuario, clave } = credenciales();
  const login = await api('POST', '/api/admin/login', { usuario, clave });
  cookie = (login.r.headers.get('set-cookie') || '').split(';')[0];
  if (!cookie) throw new Error('El servidor no devolvió la sesión.');

  const { datos } = await api('GET', '/api/admin/historias');
  const existentes = datos.historias;

  if (BORRAR) {
    const deEjemplo = existentes.filter((h) => h.etiquetas.includes(ETIQUETA));
    for (const h of deEjemplo) {
      await api('DELETE', `/api/admin/historias/${h.id}`);
      console.log(`Borrada: ${h.titulo}`);
    }
    console.log(deEjemplo.length ? `Listo: se borraron ${deEjemplo.length} obras de ejemplo.` : 'No había obras de ejemplo para borrar.');
    return;
  }

  const slugs = new Set(existentes.map((h) => h.slug));
  let creadas = 0;
  for (const obra of OBRAS) {
    if (slugs.has(obra.slug)) {
      console.log(`Ya estaba: ${obra.titulo}`);
      continue;
    }
    await api('POST', '/api/admin/historias', obra);
    creadas++;
    console.log(`Cargada: ${obra.titulo} (${obra.categoria}${obra.estado === 'borrador' ? ', borrador' : ''})`);
  }
  console.log(`Listo: ${creadas} obras nuevas. Miralas en ${BASE}/`);
}

main().catch((e) => {
  console.error('No se pudieron cargar los ejemplos:', e.message);
  process.exit(1);
});
