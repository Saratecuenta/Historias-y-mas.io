# SaraTeCuenta — arquitectura y contrato (versión GitHub Pages)

Sitio de lectura de historias, novelas y relatos. La autora (Sara) carga las obras
desde un panel; los lectores llegan desde Instagram (casi todos en celular, dentro
del navegador interno de Instagram).

> La versión anterior (Cloudflare Pages + base D1 + login en el servidor) quedó
> guardada en la rama `version-cloudflare`.

## Plataforma

- **GitHub Pages**, publicando la **raíz** de la rama `main` del repositorio
  `Saratecuenta/Historias-y-mas.io` (público). Dirección: `https://saratecuenta.github.io/Historias-y-mas.io/`.
- **Todo es estático**: no hay servidor, ni base de datos, ni cookies de sesión.
  Las obras son archivos dentro del mismo repositorio. Publicar = hacer un commit.
- El **panel** es una página estática que guarda las obras con la API de GitHub,
  usando un token que está cifrado con la contraseña de la autora.
- Sin paso de build, sin frameworks, sin dependencias de npm. HTML + CSS + JavaScript en módulos ES.
- Textos de interfaz, nombres de campos, variables y mensajes de error: **en español**.

## Rutas: regla de oro

El sitio vive en una subcarpeta (`/Historias-y-mas.io/`), así que **ninguna ruta puede empezar con `/`**.

- En los HTML: rutas relativas al archivo (`css/base.css`, `../js/temas.js`, `./` para la portada del sitio).
- En los JS: los `import` son relativos al módulo (`./temas.js`, `../js/formato.js`).
  Toda dirección interna que se arma en JS (fetch, enlaces, imágenes) sale de `js/config.js`:
  `RAIZ` (URL de la raíz del sitio), `urlDe('datos/historias.json')`, `urlHistoria(slug, cap)`.
- Única excepción: `404.html` (GitHub la sirve para cualquier ruta inexistente, a cualquier profundidad)
  lleva `/Historias-y-mas.io/` escrito a mano.

## Carpetas

| Ruta | Qué es |
|---|---|
| `index.html`, `lector.html`, `404.html`, `css/`, `img/`, `robots.txt` | Sitio público. `lector.html` es la **plantilla** de las páginas de obra. |
| `js/temas.js`, `js/formato.js` | Catálogo de temáticas y formato de texto seguro. Compartidos, no cambiar su interfaz. |
| `js/config.js` | Datos del sitio, repositorio, `RAIZ`, `urlDe`, `urlHistoria`. Compartido. |
| `js/cripto.js` | Cifrado del panel (llave, sobres). Compartido. |
| `js/publicar.js` | Validación de obras y generación de los archivos públicos. Compartido. |
| `js/api.js`, `js/inicio.js`, `js/lector.js`, `js/ambiente.js`, … | Sitio público. |
| `panel-k7x2m9qd/` | Panel de administración (`index.html`, `panel.css`, `panel.js`, `api.js`, `github.js`, …) y `llave.json`. |
| `datos/` | **Las obras.** Lo escribe el panel (o los scripts); no se edita a mano. |
| `historia/<slug>/index.html` | Página de cada obra publicada. Generada. |
| `scripts/`, `*.bat`, `LEEME.md` | Herramientas para la compu (servidor de prueba, llave, ejemplos). |

## Datos en el repositorio

### Públicos (los lee el sitio)

- `datos/historias.json` → `{ "historias": [resumen…] }`, solo publicadas, destacadas primero y después por `publicada` descendente.
- `datos/obras/<slug>/cap-<n>.json` → `{ "n": 1, "titulo": "…", "contenido": "texto con marcas de formato.js" }`.
- `datos/portadas/<id>-<v>.<webp|jpg|png>` → imagen de portada. `v` sube con cada imagen nueva.
  (La portada de un borrador también queda acá: es una imagen suelta, sin título ni texto.)
- `historia/<slug>/index.html` → `lector.html` completado por `paginaDeObra()` (tema, metadatos para compartir,
  rutas con `../../`, y `<script id="datos-historia" type="application/json">{"historia": detalle}</script>`).

**Resumen:**

```json
{
  "id": "h_a1b2c3d4e5", "slug": "la-casa-del-fondo", "titulo": "La casa del fondo",
  "tipo": "relato", "categoria": "terror", "sinopsis": "…", "etiquetas": ["casa"],
  "advertencia": "", "color": null, "estado": "publicada", "destacada": false,
  "portada": "datos/portadas/h_a1b2c3d4e5-3.webp", "numCapitulos": 1, "palabras": 1840, "minutos": 8,
  "creada": "2026-12-03T15:00:00.000Z", "actualizada": "…", "publicada": "…"
}
```

- `portada` es una ruta relativa a la raíz del sitio (o `null`). `color` es `null` o `#rrggbb`.
- No hay `vistas` ni `reacciones`: sin servidor no se pueden contar entre lectores.

**Detalle** = resumen + `"capitulos": [{ "n": 1, "titulo": "…", "palabras": 900, "minutos": 4 }]`.

### Privados (cifrados; solo los abre el panel)

- `panel-k7x2m9qd/llave.json` → sobre que se abre con usuario + contraseña (`abrirLlave`). Adentro: `{ dk, token }`.
  `dk` es la clave de datos (32 bytes); `token` es el token de GitHub o `null` si todavía no se conectó.
- `datos/panel/indice.json` → sobre cifrado con `dk` de `{ "obras": [resumen…] }` con **todas** las obras (borradores incluidos).
- `datos/panel/obras/<id>.json` → sobre cifrado con `dk` del **maestro** de cada obra:

```json
{ "id": "h_…", "slug": "…", "titulo": "…", "tipo": "…", "categoria": "…", "sinopsis": "…", "etiquetas": [],
  "advertencia": "", "color": null, "estado": "borrador", "destacada": false,
  "portada": null, "portadaV": 0, "creada": "…", "actualizada": "…", "publicada": null,
  "capitulos": [{ "titulo": "", "contenido": "…" }] }
```

Un sobre es `{ "v": 1, "iv": "<base64>", "datos": "<base64>" }` (AES-256-GCM). Ver `js/cripto.js`.

El maestro es la fuente de verdad. Los archivos públicos de una obra se derivan de él con `js/publicar.js`
(`resumenDe`, `detalleDe`, `archivosDeObra`, `indicePublico`, `carpetasDeObra`, `rutaPortada`).

## Guardar una obra = un commit

Cada operación del panel (crear, guardar, publicar, despublicar, destacar, eliminar, portada) es **un solo commit**
hecho con la API de Git de GitHub (blobs → tree con `base_tree` → commit → mover `refs/heads/main`), que deja coherentes:

1. el maestro `datos/panel/obras/<id>.json` (o su borrado),
2. `datos/panel/indice.json`,
3. `datos/historias.json`,
4. los archivos públicos de la obra: se escriben los de `archivosDeObra()` y se **borra** cualquier otro archivo que haya
   bajo `carpetasDeObra(slug)` (capítulos que ya no existen, obra que pasó a borrador). Si cambió el slug, también las carpetas del slug viejo,
5. la portada, si cambió (se borra la versión anterior).

Reglas que antes hacía el servidor y ahora hace el panel:

- `id` con `nuevoId()` (lo elige el editor al abrir una obra nueva, así un guardado repetido no la duplica).
- `slug` con `slugificar(titulo)` + `slugLibre()`. Mientras la obra **nunca se publicó** se recalcula con el título actual
  (el título de trabajo de un borrador no debe terminar en una dirección pública); desde la primera publicación **no cambia**
  salvo pedido explícito (los enlaces ya compartidos no deben romperse). Dos obras no pueden compartir slug.
- `creada` al crear; `actualizada` en cada cambio; `publicada` se fija la primera vez que pasa a `publicada` y no cambia más.
- Validación con `validarObra()` (mismos límites que antes). Portada: WEBP/JPG/PNG verificada con `tipoDeImagen()`, máx. 700 KB.
- Si la rama cambió entre la lectura y la escritura (el commit no es descendiente directo), se relee y se reintenta una vez.
- Si la obra cambió desde que esta pestaña la abrió (otra pestaña u otro aparato), `reemplazar` no pisa: lanza 409 con
  `datos.cambioAjeno` y el editor pregunta; `datos.forzar: true` guarda igual.

### Primera vez

Sin `llave.json`, `api.entrar(usuario, clave)` no falla: devuelve `{ primeraVez: true, conectado: false }` y deja una sesión
solo en memoria con una `dk` nueva. `api.conectar(token, clave)` (la contraseña tiene que coincidir con la elegida) valida el
token y, en un commit ("Configurar el panel"), crea `llave.json` e incorpora al panel las obras que ya estén en
`datos/historias.json` (maestros e índice cifrados, leyendo sus `cap-N.json`). Si la llave ya existe en el repositorio no se pisa nunca:
el token es lo que autoriza a crear el acceso, y solo una vez.

GitHub Pages tarda **alrededor de un minuto** en mostrar un commit nuevo. El panel lee siempre por la API (dato fresco);
el sitio público lee los archivos ya publicados.

## Seguridad: qué protege a qué

- **No hay secretos en el código**: el repositorio es público. Tampoco hay "dirección secreta" posible: la carpeta del panel
  se ve en el repositorio. Lo que protege el panel es la **contraseña**.
- `llave.json` se abre con PBKDF2-SHA256 (600 000 iteraciones) + AES-256-GCM. Quien tenga el archivo puede probar contraseñas
  sin límite de intentos en su propia compu, así que la contraseña tiene que ser **larga** (mínimo 12; recomendado 4 palabras o más).
- El token de GitHub es de permisos finos: **solo este repositorio, solo "Contents: read and write"**. Lo peor que puede hacer
  quien lo robe es modificar este sitio (y queda en el historial de Git, se puede deshacer).
- Sesión del panel: `dk` y token viven en memoria y en `sessionStorage` (se borran al cerrar la pestaña). Nunca en `localStorage`
  (ahí solo va, por 15 minutos, una copia de `llave.json` recién guardada —cifrada, la misma del repositorio— para cubrir la demora de Pages).
- Los borradores y el índice completo van cifrados. Lo publicado es público por definición. Si una obra publicada vuelve a
  borrador, sus archivos se borran del sitio pero siguen en el historial de Git.
- El contenido se guarda como texto plano con marcas y se convierte a HTML solo con `renderizar()` de `formato.js`, que escapa todo.
  Nunca insertar en el DOM con `innerHTML` un dato que no haya pasado por `renderizar()` o `escapar()`.
- Cada HTML lleva `<meta http-equiv="Content-Security-Policy">`: scripts solo del propio sitio (nada en línea, ningún `onclick=`),
  y conexiones solo al propio sitio (el panel suma `https://api.github.com`).

## Interfaz del panel con sus datos (`panel-k7x2m9qd/api.js`)

`lista.js`, `editor.js` y `panel.js` solo hablan con el objeto `api`. Mismas firmas y formas de respuesta que la versión con servidor:

| Llamada | Devuelve |
|---|---|
| `api.sesion()` | `{ ok: true, usuario, conectado }` o lanza `ErrorApi` con `estado: 401` |
| `api.configurado()` | `false` si todavía no existe la llave (primera vez) |
| `api.entrar(usuario, clave)` | `{ ok: true, usuario, conectado }` (+ `primeraVez` o `tokenVencido`) · `ErrorApi` 401 si no abre la llave |
| `api.salir()` | `null` |
| `api.conectar(token, clave)` | valida el token contra el repositorio y lo guarda dentro de `llave.json` (commit); pide la contraseña para volver a cerrar la llave → `{ ok: true }` |
| `api.cambiarClave(claveActual, claveNueva)` | genera una `dk` nueva y vuelve a cifrar `llave.json`, el índice y todos los maestros en un commit → `{ ok: true }`. El token no cambia: si la contraseña vieja se filtró hay que revocarlo en GitHub |
| `api.listar()` | `{ historias: [resumen…] }` todas, por `actualizada` descendente |
| `api.obtener(id)` | `{ historia: detalle con capitulos: [{ n, titulo, contenido, palabras, minutos }] }` |
| `api.crear(datos)` / `api.reemplazar(id, datos)` | `{ historia: detalle }`. `crear` acepta `datos.id`; `reemplazar` acepta `datos.forzar` |
| `api.cambiar(id, { estado?, destacada? })` | `{ historia: resumen }` |
| `api.eliminar(id)` | `null` |
| `api.subirPortada(id, blob)` | `{ portada: "datos/portadas/<id>-<v>.<ext>" }` |
| `api.quitarPortada(id)` | `null` |
| `api.respaldo()` | un `Blob` JSON con todos los maestros descifrados |

Errores: `ErrorApi` con `message` en español para mostrar y `estado` (400 validación, 401 sin sesión, 404, 409 conflicto, 0 sin conexión).

## Temas

Cada temática es un valor de `data-tema`. `css/temas.css` define para cada una las variables
`--fondo --fondo-2 --superficie --superficie-2 --texto --texto-suave --acento --acento-2 --borde --brillo --sobre-acento --fuente-titulo`.
Poner `data-tema="terror"` en `<html>` tiñe la página entera; ponerlo en una tarjeta tiñe solo la tarjeta.
El `color` propio de una obra pisa `--acento` con `style`. `js/temas.js` da nombre, ícono, frase y `efecto` de ambiente.
