// Validación estricta de lo que entra por la API. Cualquier campo fuera de
// tipo, largo o valores permitidos corta con un 400 y un mensaje para Sara.

import { IDS_TEMAS, IDS_TIPOS } from '../../public/js/temas.js';
import { ErrorHttp } from './http.js';

export const ESTADOS = ['borrador', 'publicada'];
const LARGO_SLUG = 80;
const MAX_CONTENIDO = 1_500_000;
// D1 no acepta textos de más de 2 000 000 bytes por fila; dejamos margen.
const MAX_BYTES_CONTENIDO = 1_900_000;

const mal = (mensaje) => { throw new ErrorHttp(400, mensaje); };
const codificador = new TextEncoder();

// Saca caracteres de control (salvo salto de línea y tab) que no tienen sentido en un texto.
function limpiarTexto(s, multilinea) {
  const sinControl = s.replace(multilinea ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '');
  return multilinea ? sinControl.replace(/\r\n?/g, '\n') : sinControl.trim();
}

function texto(valor, nombre, { min = 0, max, multilinea = false, defecto = '' } = {}) {
  if (valor === undefined || valor === null) valor = defecto;
  if (typeof valor !== 'string') mal(`El campo "${nombre}" tiene que ser texto.`);
  const limpio = limpiarTexto(valor, multilinea);
  if (limpio.length < min) mal(min === 1 ? `Falta el campo "${nombre}".` : `"${nombre}" es demasiado corto.`);
  if (limpio.length > max) mal(`"${nombre}" supera los ${max.toLocaleString('es-AR')} caracteres.`);
  return limpio;
}

export function slugificar(valor) {
  return String(valor)
    .normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/ñ/g, 'n')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, LARGO_SLUG)
    .replace(/-+$/g, '');
}

export const ES_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ES_ID = /^h_[0-9a-f]{10}$/;
export const ES_COLOR = /^#[0-9a-f]{6}$/i;
export const ES_VISITANTE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function slugValido(s) {
  return typeof s === 'string' && s.length <= LARGO_SLUG && ES_SLUG.test(s);
}

function booleano(valor, nombre, defecto = false) {
  if (valor === undefined || valor === null) return defecto;
  if (typeof valor !== 'boolean') mal(`El campo "${nombre}" tiene que ser verdadero o falso.`);
  return valor;
}

export function validarEstado(valor) {
  if (!ESTADOS.includes(valor)) mal('El estado tiene que ser "borrador" o "publicada".');
  return valor;
}

export function validarDestacada(valor) {
  return booleano(valor, 'destacada');
}

// Cuerpo de crear/reemplazar (ver ARQUITECTURA.md).
export function validarObra(cuerpo) {
  const titulo = texto(cuerpo.titulo, 'titulo', { min: 1, max: 160 });

  let slug = null;
  if (cuerpo.slug !== undefined && cuerpo.slug !== null && cuerpo.slug !== '') {
    if (typeof cuerpo.slug !== 'string' || cuerpo.slug.length > 200) mal('El slug tiene un formato inválido.');
    slug = slugificar(cuerpo.slug);
    if (!slugValido(slug)) mal('El slug solo puede tener letras, números y guiones.');
  }

  if (!IDS_TIPOS.includes(cuerpo.tipo)) mal('Elegí un tipo de obra válido.');
  if (!IDS_TEMAS.includes(cuerpo.categoria)) mal('Elegí una temática válida.');

  const sinopsis = texto(cuerpo.sinopsis, 'sinopsis', { max: 600, multilinea: true }).trim();
  const advertencia = texto(cuerpo.advertencia, 'advertencia', { max: 200 });

  let etiquetas = cuerpo.etiquetas ?? [];
  if (!Array.isArray(etiquetas)) mal('Las etiquetas tienen que ser una lista.');
  if (etiquetas.length > 12) mal('Podés poner hasta 12 etiquetas.');
  const vistas = new Set();
  etiquetas = etiquetas.map((e) => texto(e, 'etiqueta', { max: 30 })).filter((e) => {
    const clave = e.toLowerCase();
    if (!e || vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });

  let color = cuerpo.color ?? null;
  if (color !== null) {
    if (typeof color !== 'string' || !ES_COLOR.test(color)) mal('El color tiene que tener el formato #rrggbb.');
    color = color.toLowerCase();
  }

  const estado = validarEstado(cuerpo.estado ?? 'borrador');
  const destacada = booleano(cuerpo.destacada, 'destacada');

  const capitulosEntrada = cuerpo.capitulos;
  if (!Array.isArray(capitulosEntrada) || capitulosEntrada.length < 1) mal('La obra necesita al menos un capítulo.');
  if (capitulosEntrada.length > 400) mal('Una obra puede tener hasta 400 capítulos.');
  const capitulos = capitulosEntrada.map((c, i) => {
    if (!c || typeof c !== 'object' || Array.isArray(c)) mal(`El capítulo ${i + 1} tiene un formato inválido.`);
    const tituloCap = texto(c.titulo, `título del capítulo ${i + 1}`, { max: 160 });
    const contenido = texto(c.contenido, `contenido del capítulo ${i + 1}`, { max: MAX_CONTENIDO, multilinea: true });
    if (codificador.encode(contenido).length > MAX_BYTES_CONTENIDO) mal(`El capítulo ${i + 1} es demasiado largo; dividilo en dos.`);
    if (estado === 'publicada' && !contenido.trim()) mal(`El capítulo ${i + 1} está vacío: completalo o guardá la obra como borrador.`);
    return { titulo: tituloCap, contenido };
  });

  return { titulo, slug, tipo: cuerpo.tipo, categoria: cuerpo.categoria, sinopsis, etiquetas, advertencia, color, estado, destacada, capitulos };
}
