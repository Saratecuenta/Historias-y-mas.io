# SaraTeCuenta — guía rápida

Tu sitio de historias, novelas y relatos.

- **Sitio (lo que ven los lectores):** https://saratecuenta.github.io/Historias-y-mas.io/
- **Panel (donde cargás las historias):** https://saratecuenta.github.io/Historias-y-mas.io/panel-k7x2m9qd/

El sitio está publicado en GitHub Pages. No hay que instalar nada: todo se hace desde el panel, también desde el celular.

## 1. Entrar al panel por primera vez

1. Abrí la dirección del panel.
2. **Elegí un usuario y una contraseña** de 12 caracteres o más (una frase larga es lo mejor) y tocá **Crear mi acceso**.
   Anotala en un lugar seguro: **no se puede recuperar**.
3. En la pantalla siguiente, seguí los pasos para crear el **token de GitHub** (es el permiso que le deja al panel guardar
   tus obras). Se crea entrando a github.com con la cuenta **Saratecuenta**:
   - Foto de perfil → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
   - **Token name:** `Panel SaraTeCuenta`. **Expiration:** la que prefieras.
   - **Repository access:** *Only select repositories* → `Historias-y-mas.io`.
   - **Permissions → Repository permissions → Contents:** *Read and write*.
   - **Generate token** y copiá el texto que empieza con `github_pat_` (GitHub lo muestra una sola vez).
4. Pegá el token, repetí tu contraseña y tocá **Conectar**.

Las veces siguientes se entra solo con usuario y contraseña.

**El token no se comparte:** no lo mandes por WhatsApp ni por mail. Va únicamente en esa pantalla del panel, que lo guarda cifrado.

## 2. Cargar y publicar historias

- **Nueva obra:** elegís tipo, temática (define los colores), título, texto y, si querés, una portada.
- **Guardar borrador:** queda solo para vos (se guarda cifrado; nadie más lo puede leer).
- **Publicar:** la obra aparece en el sitio **en más o menos un minuto**. El panel te da el enlace para poner en Instagram.
- La dirección de una obra se fija la primera vez que la publicás y no cambia aunque después le cambies el título,
  así los enlaces que ya compartiste siguen funcionando.
- Las **obras de ejemplo** (tienen la etiqueta `ejemplo`) aparecen en "Mis obras": podés editarlas o eliminarlas.

Si abrís la misma obra en dos lugares a la vez (compu y celular), el panel te avisa antes de pisar lo que guardaste del otro lado.

## 3. Cambiar la contraseña

En el panel, botón **Contraseña**: escribís la actual y la nueva dos veces.

Si la cambiás porque creés que alguien la conoce, además **revocá el token** en GitHub (Settings → Developer settings →
Personal access tokens → borrar "Panel SaraTeCuenta") y conectá uno nuevo: el panel lo pide solo.

## 4. Cuando vence el token

El panel muestra otra vez la pantalla **Conectar con GitHub**. Se repiten los pasos del punto 1.3 y listo: tus obras no se pierden.

## 5. Hacer un respaldo

En el panel, la opción de **respaldo** descarga un archivo `saratecuenta-respaldo-FECHA.json` con todas tus obras y capítulos
(sin las imágenes de portada). Guardalo en tu compu o en un pendrive; conviene hacerlo una vez por mes.
Además, todo queda en el historial del repositorio de GitHub.

## 6. Qué tener en cuenta

- **Las reacciones** (❤️ 😱 😢 😂 🔥) quedan guardadas en el teléfono de cada lector: el sitio no tiene contador de reacciones ni de visitas.
- **La dirección del panel no es secreta** (el sitio es público). Lo que lo protege es tu contraseña: que sea larga.
- **Si olvidás la contraseña,** los borradores no se pueden recuperar. Las obras publicadas siguen en el sitio.
- **Tu Instagram:** para que aparezca el botón "Seguime", hay que poner la dirección del perfil en `js/config.js`.

## 7. Probarlo en la compu (opcional, para quien mantiene el sitio)

Con Node.js instalado, doble clic en **INICIAR-LOCAL.bat**: abre el sitio en `http://localhost:8788/Historias-y-mas.io/`,
igual que en GitHub Pages. Los cambios de código se publican subiéndolos a la rama `main` del repositorio.
`node scripts/ejemplos.mjs` vuelve a generar las obras de ejemplo que falten.

Cómo está armado por dentro: [`ARQUITECTURA.md`](ARQUITECTURA.md).
