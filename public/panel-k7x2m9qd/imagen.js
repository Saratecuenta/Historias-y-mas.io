// Achica la portada en el navegador antes de subirla: las fotos del celular
// pesan varios MB y el servidor acepta hasta 700 KB. Apuntamos a menos de
// 600 KB para tener margen.

const LADO_MAXIMO = 1200;
const TOPE_BYTES = 600 * 1024;
const CALIDAD_INICIAL = 0.82;
const CALIDAD_MINIMA = 0.5;
const FONDO_JPEG = '#14101c'; // JPEG no tiene transparencia: usamos el fondo del sitio

const EXTENSIONES_IMAGEN = /\.(jpe?g|png|webp|gif|avif|heic|heif|bmp)$/i;

export async function achicarImagen(archivo) {
  if (!archivo) throw new Error('No llegó ningún archivo.');
  if (!(archivo.type || '').startsWith('image/') && !EXTENSIONES_IMAGEN.test(archivo.name || '')) {
    throw new Error('Ese archivo no es una imagen. Elegí una foto JPG, PNG o WebP.');
  }
  const fuente = await abrir(archivo);
  try {
    let escala = Math.min(1, LADO_MAXIMO / Math.max(fuente.ancho, fuente.alto));
    for (let intento = 0; intento < 5; intento++) {
      const ancho = Math.max(1, Math.round(fuente.ancho * escala));
      const alto = Math.max(1, Math.round(fuente.alto * escala));
      const lienzo = document.createElement('canvas');
      lienzo.width = ancho;
      lienzo.height = alto;
      const ctx = lienzo.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(fuente.imagen, 0, 0, ancho, alto);

      // Safari no genera WebP: toBlob devuelve PNG. En ese caso, JPEG.
      let tipo = 'image/webp';
      let blob = await aBlob(lienzo, tipo, CALIDAD_INICIAL);
      if (!blob || blob.type !== 'image/webp') {
        tipo = 'image/jpeg';
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = FONDO_JPEG;
        ctx.fillRect(0, 0, ancho, alto);
        ctx.globalCompositeOperation = 'source-over';
        blob = await aBlob(lienzo, tipo, CALIDAD_INICIAL);
      }
      let calidad = CALIDAD_INICIAL;
      while (blob && blob.size > TOPE_BYTES && calidad - 0.08 >= CALIDAD_MINIMA) {
        calidad -= 0.08;
        blob = await aBlob(lienzo, tipo, calidad);
      }
      lienzo.width = 0; // libera memoria en iOS, que es mezquino con los canvas
      lienzo.height = 0;
      if (blob && blob.size <= TOPE_BYTES) {
        // Algunos navegadores devuelven el Blob sin tipo; el servidor lo necesita.
        const final = blob.type === tipo ? blob : new Blob([blob], { type: tipo });
        return { blob: final, ancho, alto, tipo };
      }
      escala *= 0.8; // con la calidad al mínimo no alcanzó: achicamos las medidas
    }
    throw new Error('No pude achicar la imagen lo suficiente. Probá con otra.');
  } finally {
    fuente.cerrar();
  }
}

function aBlob(lienzo, tipo, calidad) {
  return new Promise((resolver) => {
    try {
      lienzo.toBlob((b) => resolver(b), tipo, calidad);
    } catch {
      resolver(null);
    }
  });
}

async function abrir(archivo) {
  if (typeof createImageBitmap === 'function') {
    try {
      const mapa = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
      return { imagen: mapa, ancho: mapa.width, alto: mapa.height, cerrar: () => mapa.close?.() };
    } catch { /* probamos con <img> */ }
  }
  const url = URL.createObjectURL(archivo);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('No pude abrir esa imagen. Probá con una foto JPG o PNG.');
  }
  if (!img.naturalWidth || !img.naturalHeight) {
    URL.revokeObjectURL(url);
    throw new Error('La imagen parece estar vacía o dañada.');
  }
  return { imagen: img, ancho: img.naturalWidth, alto: img.naturalHeight, cerrar: () => URL.revokeObjectURL(url) };
}
