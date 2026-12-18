# SaraTeCuenta — arquitectura y contrato

Sitio de lectura de historias, novelas y relatos. La autora (Sara) carga las obras
desde un panel secreto; los lectores llegan desde Instagram (casi todos en celular,
dentro del navegador interno de Instagram).

## Plataforma

- **Cloudflare Pages** (gratis): archivos estáticos en `public/`, funciones en `functions/`
  (Pages Functions, runtime de Workers), base **D1** (SQLite) con binding `DB`.
- Sin paso de build, sin frameworks: HTML + CSS + JavaScript en módulos ES.
- Desarrollo local: `npx wrangler pages dev` (lee `wrangler.toml` y `.dev.vars`).
- Textos de interfaz, nombres de campos y mensajes de error: **en español**.

## Carpetas y dueños

| Ruta | Qué es |
|---|---|
| `public/css/temas.css`, `public/js/temas.js`, `public/js/formato.js` | **Compartidos, ya escritos. No modificarlos.** Paletas, catálogo de temáticas/tipos/reacciones y formato de texto. |
| `functions/**`, `wrangler.toml`, `package.json`, `scripts/**`, `.dev.vars`, `.gitignore`, `*.bat` | Servidor (API, sesión, páginas renderizadas, herramientas). |
| `public/index.html`, `public/lector.html`, `public/404.html`, `public/css/{base,inicio,lector}.css`, `public/js/{config,api,inicio,lector,ambiente}.js`, `public/img/**`, `public/robots.txt` | Sitio público. |
| `public/panel-k7x2m9qd/**` (`index.html`, `panel.css`, `panel.js`, …) | Panel de administración. |

## Variables de entorno (`.dev.vars` en local, secretos de Pages en producción)

- `ADMIN_USER` — usuario del panel.
- `ADMIN_PASS_HASH` — `pbkdf2$100000$<salB64>$<hashB64>` (PBKDF2-SHA256, 32 bytes; Workers no admite más de 100000 iteraciones).
- `SESSION_SECRET` — 32+ bytes aleatorios en base64, firma las sesiones (HMAC-SHA256).
- `ADMIN_PATH` — palabra secreta de la puerta del panel.

## Rutas de páginas

- `/` → `public/index.html` (biblioteca).
- `/historia/<slug>` → función `functions/historia/[slug].js`: busca la obra en D1, toma el
  asset `/lector` (`env.ASSETS.fetch`) y con `HTMLRewriter` completa:
  - `<html data-tema="<categoria>">` y, si la obra tiene `color`, `style="--acento:<color>"`.
  - `<title>`, `meta[name=description]`, `meta[name=theme-color]`,
    `meta[property="og:title"|"og:description"|"og:image"|"og:url"]`, `meta[name="twitter:image"]`, `link[rel=canonical]`.
  - `<script id="datos-historia" type="application/json">` con `{"historia": <detalle>}` (escapar `<` como `<`).
  - Obra inexistente o en borrador → 404 con el asset `/404`. Con sesión de admin válida, los borradores sí se ven (vista previa).
  - Capítulo inicial opcional por query: `/historia/<slug>?cap=3`.
- `/puerta/<clave>` → función `functions/puerta/[clave].js`: si `clave === env.ADMIN_PATH` devuelve el HTML del
  panel (`/panel-k7x2m9qd/`) con `Cache-Control: no-store` y `X-Robots-Tag: noindex, nofollow`; si no, el mismo 404 del sitio.
  El panel no está enlazado desde ningún lado.

## Formato de datos

**Resumen de obra** (listados):

```json
{
  "id": "h_a1b2c3d4e5", "slug": "la-casa-del-fondo", "titulo": "La casa del fondo",
  "tipo": "relato", "categoria": "terror", "sinopsis": "…", "etiquetas": ["casa", "infancia"],
  "advertencia": "", "color": null, "estado": "publicada", "destacada": false,
  "portada": "/api/portada/h_a1b2c3d4e5?v=3", "numCapitulos": 1, "palabras": 1840, "minutos": 8,
  "vistas": 120, "reacciones": { "amor": 4, "miedo": 9, "llanto": 0, "risa": 0, "fuego": 2 },
  "creada": "2026-12-03T15:00:00.000Z", "actualizada": "…", "publicada": "…"
}
```

- `tipo` ∈ `IDS_TIPOS`, `categoria` ∈ `IDS_TEMAS`, claves de `reacciones` = `IDS_REACCIONES` (todo en `public/js/temas.js`).
- `portada` es `null` si no hay imagen. `color` es `null` o `#rrggbb` (acento propio de la obra).
- `advertencia`: texto libre opcional de aviso de contenido ("violencia", "+18"…). `publicada` es `null` en borradores.
- `minutos` = `max(1, round(palabras / 220))`.

**Detalle** = resumen + `"capitulos": [{ "n": 1, "titulo": "…", "palabras": 900, "minutos": 4 }]` (sin el contenido).

**Capítulo**: `{ "n": 1, "titulo": "…", "contenido": "texto con marcas de formato.js" }`. `n` empieza en 1.
Las obras de un solo capítulo pueden tener `titulo` vacío.

Errores: siempre JSON `{ "error": "mensaje en español para mostrar" }` con el código HTTP que corresponda.

## API pública

| Método y ruta | Respuesta |
|---|---|
| `GET /api/historias` | `{ "historias": [resumen…] }` solo publicadas; primero destacadas, después por `publicada` descendente. |
| `GET /api/historias/<slug>` | `{ "historia": detalle }` · 404 |
| `GET /api/historias/<slug>/capitulos/<n>` | capítulo · 404 |
| `POST /api/historias/<slug>/vista` | 204. Suma una vista (el cliente la manda una vez por sesión). |
| `POST /api/historias/<slug>/reaccion` | cuerpo `{ "visitante": "<uuid>", "tipo": "amor" \| null }` → `{ "reacciones": {…}, "mia": "amor" \| null }`. Una reacción por visitante y obra; `null` la quita. |
| `GET /api/historias/<slug>/reaccion?visitante=<uuid>` | `{ "reacciones": {…}, "mia": … }` |
| `GET /api/portada/<id>` | la imagen, `Cache-Control: public, max-age=31536000, immutable` |

Con sesión de admin válida, las rutas de lectura también devuelven borradores (y con `Cache-Control: no-store`).
Sin sesión: `Cache-Control: public, max-age=30` en listados y obras.

## API de administración (cookie de sesión)

| Método y ruta | Detalle |
|---|---|
| `POST /api/admin/login` | `{ "usuario", "clave" }` → 200 `{ "ok": true, "usuario" }` + cookie · 401 `{error}` · 429 `{error, "reintentarEn": segundos}` |
| `POST /api/admin/logout` | 204, borra la cookie |
| `GET /api/admin/sesion` | 200 `{ "ok": true, "usuario" }` · 401 |
| `GET /api/admin/historias` | `{ "historias": [resumen…] }` todas, por `actualizada` descendente |
| `GET /api/admin/historias/<id>` | `{ "historia": detalle con capitulos: [{ n, titulo, contenido, palabras, minutos }] }` |
| `POST /api/admin/historias` | crea; cuerpo abajo → 201 `{ "historia": detalle }` |
| `PUT /api/admin/historias/<id>` | reemplaza datos y capítulos → `{ "historia": detalle }` |
| `PATCH /api/admin/historias/<id>` | cambio rápido: cualquiera de `{ "estado", "destacada" }` → `{ "historia": resumen }` |
| `DELETE /api/admin/historias/<id>` | 204 (borra obra, capítulos, portada y reacciones) |
| `PUT /api/admin/historias/<id>/portada` | cuerpo = bytes de la imagen, `Content-Type: image/webp\|jpeg\|png`, máx. 700 KB → `{ "portada": "/api/portada/<id>?v=N" }` |
| `DELETE /api/admin/historias/<id>/portada` | 204 |
| `GET /api/admin/respaldo` | descarga un JSON con todas las obras y capítulos (sin imágenes) |

Cuerpo de crear/reemplazar:

```json
{ "titulo": "…", "slug": "opcional", "tipo": "relato", "categoria": "terror", "sinopsis": "…",
  "etiquetas": ["…"], "advertencia": "", "color": null, "estado": "borrador", "destacada": false,
  "capitulos": [{ "titulo": "", "contenido": "…" }] }
```

- Límites: `titulo` 1–160, `sinopsis` ≤ 600, `advertencia` ≤ 200, hasta 12 etiquetas de ≤ 30, 1–400 capítulos, `contenido` ≤ 1 500 000 caracteres, título de capítulo ≤ 160.
- `slug`: se genera del título al crear (sin acentos, minúsculas, guiones, único). Al reemplazar **no cambia** salvo que venga un `slug` distinto (los links ya compartidos no deben romperse).
- `publicada` se fija la primera vez que la obra pasa a `publicada` y no cambia después.

## Seguridad

- Sesión: cookie `stc_sesion` = `<vencimiento>.<aleatorio>.<firma HMAC>`, `HttpOnly; SameSite=Strict; Path=/`, `Secure` cuando la página es https, 7 días.
- Login: comparación en tiempo constante; máx. 5 intentos fallidos por IP cada 15 minutos (tabla en D1) → 429.
- Toda ruta `/api/admin/*` salvo login exige sesión. Las que modifican exigen además `Origin` igual al del sitio.
- Reacciones y vistas: tope por IP (hash, nunca la IP en claro) para que no se puedan inflar con un script.
- El contenido se guarda como texto plano con marcas; se convierte a HTML solo con `renderizar()` de `formato.js`, que escapa todo.
  Nunca insertar en el DOM con `innerHTML` un dato que no haya pasado por `renderizar()` o `escapar()`.
- Cabeceras en todas las respuestas: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` y una
  `Content-Security-Policy` que solo deja correr scripts del propio sitio. Están en dos lugares que tienen que coincidir:
  `public/_headers` (archivos estáticos) y `CABECERAS_SEGURAS` en `functions/_lib/http.js` (funciones).
  Consecuencia: **no puede haber `<script>` en línea ni atributos `onclick=`** en ningún HTML; todo JS va en archivos
  (por eso existen `public/js/tema-inicial.js` y `public/js/perdida.js`).
- La carpeta `/panel-k7x2m9qd/` no entrega su página directo: `functions/panel-k7x2m9qd/index.js` responde el 404 del sitio.
  El HTML del panel solo sale por `/puerta/<clave>`.
- La biblioteca pública filtra `estado === "publicada"` aunque haya sesión de admin; los borradores se ven solo por su enlace directo.

## Temas

Cada temática es un valor de `data-tema`. `temas.css` define para cada una las variables
`--fondo --fondo-2 --superficie --superficie-2 --texto --texto-suave --acento --acento-2 --borde --brillo --sobre-acento --fuente-titulo`.
Poner `data-tema="terror"` en `<html>` tiñe la página entera; ponerlo en una tarjeta tiñe solo la tarjeta
(así cada obra lleva el contorno de su temática en la biblioteca). El `color` propio de una obra pisa `--acento` con `style`.
`temas.js` da nombre, ícono, frase y `efecto` de ambiente de cada temática.
