// Pinta la temática compartida (?tema=terror) desde el primer cuadro, antes de
// que cargue el resto del JS. Va en archivo aparte (y no en línea) para que la
// política de seguridad del sitio pueda prohibir los scripts en línea.
try {
  var t = new URLSearchParams(location.search).get('tema');
  if (t && /^[a-z-]{2,30}$/.test(t)) document.documentElement.setAttribute('data-tema', t);
} catch (e) { /* sin tema en la URL: queda el de la marca */ }
