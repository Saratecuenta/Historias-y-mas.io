# SaraTeCuenta — guía rápida

Tu sitio de historias, novelas y relatos. Todo se maneja con tres archivos que se abren con **doble clic**.
La primera vez necesitás tener instalado **Node.js** (bajalo de https://nodejs.org, versión "LTS", siguiente-siguiente-instalar).

## 1. Probarlo en tu compu

1. Doble clic en **INICIAR-LOCAL.bat**.
2. La primera vez tarda un par de minutos (instala lo necesario y crea tus claves).
3. Se abre solo el navegador en `http://localhost:8788`. Lo que ves ahí es solo tuyo: nadie más lo ve.
4. Para apagarlo, cerrá la ventana negra.

¿Querés ver el sitio con historias de muestra? Con el sitio prendido, abrí otra ventana de comandos en esta carpeta y escribí
`node scripts/ejemplos.mjs`. Para sacarlas después: `node scripts/ejemplos.mjs --borrar`.

## 2. Entrar al panel (donde cargás las historias)

El panel **no tiene ningún botón en el sitio**: se entra con una dirección secreta.

- Abrí el archivo **MIS-CLAVES.txt** (está en esta carpeta).
- Ahí están tu **usuario**, tu **contraseña** y la **dirección secreta del panel** (termina en `/puerta/...`).
- Copiá esa dirección en el navegador, poné usuario y contraseña, y listo.

Si te equivocás 5 veces seguidas, el panel te hace esperar 15 minutos (así nadie puede adivinar la clave probando).

**MIS-CLAVES.txt es solo para vos:** no lo mandes por WhatsApp ni por mail, no lo subas a Drive ni lo compartas.

## 3. Cambiar la contraseña

1. Doble clic en **CAMBIAR-CLAVE.bat**.
2. Escribí el usuario (o Enter para dejar el mismo) y la contraseña nueva dos veces (mínimo 10 caracteres; mientras escribís se ven asteriscos).
3. Queda anotada en MIS-CLAVES.txt.
4. **Importante:** para que cambie también en el sitio publicado, después hacé doble clic en **PUBLICAR.bat**.

## 3 bis. Mostrárselo a alguien sin publicarlo

1. Doble clic en **COMPARTIR.bat**. Prende el sitio en tu compu y abre un túnel de Cloudflare (no hace falta cuenta).
2. En unos segundos aparece una dirección `https://....trycloudflare.com`. Esa se la pasás a quien lo tenga que ver;
   también queda anotada en `ENLACE-PARA-COMPARTIR.txt`, junto con la dirección del panel.
3. Funciona **mientras la ventana negra siga abierta y la compu prendida**. Al cerrarla, la dirección deja de andar.
4. Cada vez que lo volvés a compartir la dirección es **otra**: no la pongas en Instagram, es solo para mostrar.

Lo que se ve por ese enlace es lo que está cargado en tu compu (incluidas las historias de muestra).

## 4. Publicarlo en internet

El sitio se publica gratis en Cloudflare.

1. La primera vez: creá una cuenta gratis en https://dash.cloudflare.com. Después abrí una ventana de comandos en esta carpeta,
   escribí `npx wrangler login` y aceptá en el navegador que se abre.
2. Doble clic en **PUBLICAR.bat**. Hace todo solo: prepara la base de datos, sube tus claves en secreto y publica.
3. Al final te muestra la dirección de tu sitio (algo como `https://saratecuenta.pages.dev`). Esa es la que ponés en tu Instagram.
4. La dirección de tu panel publicado queda anotada en MIS-CLAVES.txt.

Las historias que cargues en tu compu **no** pasan solas al sitio publicado: son dos lugares separados.
Lo normal es cargar las historias directamente en el panel del sitio publicado.

Cada vez que cambies la contraseña o haya una versión nueva del sitio, volvé a hacer doble clic en PUBLICAR.bat.

## 5. Hacer un respaldo

- **Desde el panel:** usá la opción de respaldo; se descarga un archivo `saratecuenta-respaldo-FECHA.json` con todas tus
  obras y capítulos (sin las imágenes de portada). Guardalo en tu compu o en un pendrive. Conviene hacerlo una vez por mes.
- **Copia completa (con portadas):** en una ventana de comandos en esta carpeta, escribí
  `npx wrangler d1 export saratecuenta --remote --output respaldo-completo.sql`

Guardá también una copia de esta carpeta entera (sin la carpeta `node_modules`, que se vuelve a instalar sola).
