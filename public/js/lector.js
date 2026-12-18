// SaraTeCuenta — lector de una obra (/historia/<slug>).
// El servidor deja el detalle de la obra en #datos-historia y el tema en
// <html data-tema>; acá se arma la portada, se piden los capítulos y se
// recuerda por dónde va cada lector.

import { renderizar } from './formato.js';
import { REACCIONES, temaPorId, tipoPorId } from './temas.js';
import {
  obtenerCapitulo, listarHistorias, contarVista, enviarReaccion, leerReacciones,
  idVisitante, leerGuardado, guardar, leerProgreso, guardarProgreso, leerAjustes,
  portadaSegura, crearPortada, crearTarjeta, el, numeroCorto,
} from './api.js';
import { iniciarAmbiente } from './ambiente.js';

const $ = (id) => document.getElementById(id);
const raiz = document.documentElement;

/* ---------- datos que dejó el servidor ---------- */

function leerDatos() {
  try {
    const crudo = $('datos-historia')?.textContent.trim();
    if (!crudo) return null;
    const datos = JSON.parse(crudo);
    const h = datos && datos.historia;
    return h && typeof h.slug === 'string' && h.slug ? h : null;
  } catch {
    return null;
  }
}

const obra = leerDatos();
if (!obra) {
  // Alguien abrió /lector a mano: sin obra no hay nada que mostrar.
  location.replace('/');
} else {
  iniciar(obra);
}

function iniciar(obra) {
  const tema = temaPorId(obra.categoria);
  const tipo = tipoPorId(obra.tipo);
  const capitulos = Array.isArray(obra.capitulos) && obra.capitulos.length
    ? obra.capitulos
    : [{ n: 1, titulo: '', palabras: obra.palabras, minutos: obra.minutos }];
  const total = capitulos.length;
  const esNovela = total > 1;

  const n = {
    texto: $('texto'),
    textoEstado: $('texto-estado'),
    lectura: $('lectura'),
    capCabecera: $('capitulo-cabecera'),
    capNumero: $('capitulo-numero'),
    capTitulo: $('capitulo-titulo'),
    navCaps: $('nav-capitulos'),
    anterior: $('cap-anterior'),
    siguiente: $('cap-siguiente'),
    final: $('final'),
    finMarca: $('fin-marca'),
    barra: $('barra-avance'),
    herramientas: $('herramientas'),
    abrirIndice: $('abrir-indice'),
    panelIndice: $('panel-indice'),
    listaIndice: $('lista-indice'),
    panelAjustes: $('panel-ajustes'),
    seguir: $('boton-seguir'),
    empezar: $('boton-empezar'),
    mensaje: $('mensaje'),
    ambiente: $('ambiente'),
  };

  const estado = {
    cap: 0,
    cargandoCap: 0,
    leyendo: false,
    cache: new Map(),
    pedidos: new Map(),
  };

  /* ---------- utilidades ---------- */

  let relojMensaje = 0;
  function avisar(texto) {
    n.mensaje.textContent = texto;
    n.mensaje.classList.add('visible');
    clearTimeout(relojMensaje);
    relojMensaje = setTimeout(() => n.mensaje.classList.remove('visible'), 2600);
  }

  const capDeUrl = () => {
    try {
      const c = parseInt(new URLSearchParams(location.search).get('cap'), 10);
      return c >= 1 && c <= total ? c : 0;
    } catch {
      return 0;
    }
  };

  function urlParaCompartir() {
    const canonica = document.querySelector('link[rel="canonical"]')?.href || '';
    if (/^https?:\/\/[^/]+\/historia\//.test(canonica)) return canonica;
    return location.origin + location.pathname;
  }

  /* ---------- portada ---------- */

  function pintarPortada() {
    $('titulo-obra').textContent = obra.titulo || 'Sin título';
    $('obra-tema').textContent = `${tema.icono} ${tema.nombre}`;
    $('obra-tipo').textContent = tipo.nombre;
    const minutos = Number(obra.minutos) || 1;
    $('obra-minutos').textContent = esNovela ? `${total} capítulos · ${minutos} min` : `${minutos} min de lectura`;
    if (obra.sinopsis) {
      $('obra-sinopsis').textContent = obra.sinopsis;
      $('obra-sinopsis').hidden = false;
    }
    if (obra.advertencia) {
      $('obra-aviso').textContent = '⚠︎ ' + obra.advertencia;
      $('obra-aviso').hidden = false;
    }
    const url = portadaSegura(obra.portada);
    if (url) {
      const figura = $('portada-figura');
      const portada = crearPortada(obra, { cargaDiferida: false });
      const img = portada.querySelector('img');
      if (img) img.alt = 'Portada de ' + (obra.titulo || 'la obra');
      figura.append(portada);
      figura.hidden = false;
      const fondo = el('img');
      fondo.src = url;
      fondo.alt = '';
      $('portada-fondo').append(fondo);
    }
    if (tipo.id === 'poema') n.texto.classList.add('es-poema');
    if (obra.estado && obra.estado !== 'publicada') {
      document.title = '[Borrador] ' + document.title;
    }
  }

  /* ---------- progreso ---------- */

  const progresoGuardado = () => leerProgreso()[obra.slug] || null;

  function posicionEnTexto() {
    const caja = n.texto.getBoundingClientRect();
    if (caja.height < 10) return 0;
    const lectura = window.innerHeight * 0.35;
    return Math.min(1, Math.max(0, (lectura - caja.top) / caja.height));
  }

  function guardarAhora() {
    if (!estado.cap) return;
    const pos = posicionEnTexto();
    // Abrir la obra y quedarse en la portada no es "leer": si se guardara,
    // pisaría el lugar donde la persona había quedado la vez anterior.
    if (!estado.leyendo && pos < 0.01) return;
    estado.leyendo = true;
    guardarProgreso(obra.slug, {
      cap: estado.cap,
      pos: Math.round(pos * 1000) / 1000,
      avance: Math.round(((estado.cap - 1 + pos) / total) * 1000) / 1000,
      titulo: obra.titulo,
      categoria: obra.categoria,
      numCapitulos: total,
    });
  }

  let relojGuardado = 0;
  const guardarLuego = () => {
    clearTimeout(relojGuardado);
    relojGuardado = setTimeout(guardarAhora, 600);
  };

  function irAPosicion(pos) {
    const caja = n.texto.getBoundingClientRect();
    const destino = window.scrollY + caja.top + pos * caja.height - window.innerHeight * 0.35;
    window.scrollTo({ top: Math.max(0, destino), behavior: 'auto' });
  }

  function irAlTexto(suave = true) {
    const destino = n.lectura.getBoundingClientRect().top + window.scrollY - 12;
    window.scrollTo({ top: destino, behavior: suave && !sinMovimiento() ? 'smooth' : 'auto' });
  }

  const sinMovimiento = () => {
    try {
      return matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  };

  function ofrecerSeguir() {
    const p = progresoGuardado();
    if (!p) return;
    const cap = Math.min(total, Math.max(1, Number(p.cap) || 1));
    const pos = Number(p.pos) || 0;
    const avance = Number(p.avance) || 0;
    if (avance >= 0.98 || (cap === 1 && pos < 0.04)) return;
    n.seguir.hidden = false;
    n.seguir.textContent = esNovela ? `Seguir en el capítulo ${cap}` : 'Seguir donde quedaste';
    n.seguir.addEventListener('click', async () => {
      estado.leyendo = true;
      await mostrarCapitulo(cap, { historial: cap !== estado.cap ? 'push' : null });
      requestAnimationFrame(() => irAPosicion(pos));
    });
  }

  /* ---------- capítulos ---------- */

  function pedirCapitulo(num) {
    if (estado.cache.has(num)) return Promise.resolve(estado.cache.get(num));
    if (estado.pedidos.has(num)) return estado.pedidos.get(num);
    const pedido = obtenerCapitulo(obra.slug, num)
      .then((cap) => {
        estado.cache.set(num, cap);
        return cap;
      })
      .finally(() => estado.pedidos.delete(num));
    estado.pedidos.set(num, pedido);
    return pedido;
  }

  function mostrarCargando() {
    n.textoEstado.replaceChildren(el('span', 'cargador'), el('p', null, 'Pasando la página…'));
    n.textoEstado.hidden = false;
    n.texto.classList.add('cargando');
  }

  function mostrarError(num, mensaje) {
    const reintentar = el('button', 'boton boton-primario', 'Reintentar');
    reintentar.type = 'button';
    reintentar.addEventListener('click', () => mostrarCapitulo(num, { historial: null }));
    n.textoEstado.replaceChildren(el('p', null, mensaje || 'No pudimos traer este capítulo.'), reintentar);
    n.textoEstado.hidden = false;
    n.texto.classList.remove('cargando');
  }

  async function mostrarCapitulo(num, { historial = 'push', alTexto = false } = {}) {
    num = Math.min(total, Math.max(1, num));
    estado.cargandoCap = num;
    if (!estado.cache.has(num)) mostrarCargando();
    let cap;
    try {
      cap = await pedirCapitulo(num);
    } catch (error) {
      if (estado.cargandoCap === num) mostrarError(num, error.message);
      return false;
    }
    // Si mientras tanto se pidió otro capítulo, este ya no corresponde.
    if (estado.cargandoCap !== num) return false;

    if (estado.cap && estado.cap !== num) guardarAhora();
    estado.cap = num;
    n.textoEstado.hidden = true;
    n.texto.classList.remove('cargando');

    // renderizar() escapa todo el texto: es la única entrada a innerHTML.
    n.texto.innerHTML = renderizar(cap.contenido || '');
    const primero = n.texto.querySelector('p');
    const capitular = tipo.id !== 'poema' && primero && /^\p{L}/u.test(primero.textContent.trim());
    n.texto.classList.toggle('con-capitular', Boolean(capitular));

    const info = capitulos.find((c) => Number(c.n) === num) || {};
    const tituloCap = (cap.titulo || info.titulo || '').trim();
    n.capNumero.textContent = esNovela ? `Capítulo ${num} de ${total}` : '';
    n.capTitulo.textContent = tituloCap;
    n.capCabecera.hidden = !esNovela && !tituloCap;
    n.capNumero.hidden = !esNovela;

    n.navCaps.hidden = !esNovela;
    n.anterior.hidden = num <= 1;
    n.siguiente.hidden = num >= total;
    const ultimo = num >= total;
    n.finMarca.textContent = ultimo ? 'Fin' : `Fin del capítulo ${num}`;
    $('seguir-con').dataset.mostrar = ultimo ? 'si' : 'no';
    n.final.hidden = false;
    if (ultimo) prepararSeguirCon();
    else $('seguir-con').hidden = true;

    marcarIndice();
    // Las obras de un solo capítulo no llevan ?cap: el enlace queda limpio.
    if (historial && esNovela) {
      try {
        const url = new URL(location.href);
        url.searchParams.set('cap', String(num));
        history[historial === 'push' ? 'pushState' : 'replaceState']({ cap: num }, '', url.pathname + url.search);
      } catch {
        /* sin history la lectura sigue igual */
      }
    }
    if (alTexto) irAlTexto(false);
    actualizarAvance();
    guardarLuego();
    // El siguiente se pide de antemano: con datos móviles el "Siguiente" se siente instantáneo.
    if (num < total) setTimeout(() => pedirCapitulo(num + 1).catch(() => {}), 1500);
    return true;
  }

  async function cambiarCapitulo(num) {
    estado.leyendo = true;
    const ok = await mostrarCapitulo(num, { historial: 'push' });
    if (ok) {
      irAlTexto(false);
      n.lectura.focus({ preventScroll: true });
    }
  }

  n.anterior.addEventListener('click', () => cambiarCapitulo(estado.cap - 1));
  n.siguiente.addEventListener('click', () => cambiarCapitulo(estado.cap + 1));
  window.addEventListener('popstate', (e) => {
    const num = (e.state && e.state.cap) || capDeUrl() || 1;
    if (num !== estado.cap) mostrarCapitulo(num, { historial: null, alTexto: true });
  });

  /* ---------- índice ---------- */

  function armarIndice() {
    if (!esNovela) return;
    n.abrirIndice.hidden = false;
    const leidoHasta = Number(progresoGuardado()?.cap) || 0;
    n.listaIndice.replaceChildren();
    for (const c of capitulos) {
      const num = Number(c.n);
      const li = el('li');
      const boton = el('button');
      boton.type = 'button';
      boton.dataset.cap = String(num);
      const titulo = el('span', 'indice-titulo', c.titulo || `Capítulo ${num}`);
      titulo.append(el('span', 'indice-detalle', `${Number(c.minutos) || 1} min`));
      const marca = el('span', 'indice-marca', num < leidoHasta ? '✓' : '');
      if (num < leidoHasta) marca.setAttribute('aria-label', 'leído');
      boton.append(el('span', 'indice-numero', String(num)), titulo, marca);
      li.append(boton);
      n.listaIndice.append(li);
    }
  }

  function marcarIndice() {
    for (const b of n.listaIndice.querySelectorAll('button')) {
      if (Number(b.dataset.cap) === estado.cap) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
  }

  n.listaIndice.addEventListener('click', (e) => {
    const boton = e.target.closest('button[data-cap]');
    if (!boton) return;
    cerrarPanel(n.panelIndice);
    cambiarCapitulo(Number(boton.dataset.cap));
  });

  /* ---------- paneles ---------- */

  let quienAbrio = null;
  function abrirPanel(panel, disparador) {
    quienAbrio = disparador || document.activeElement;
    if (typeof panel.showModal === 'function') panel.showModal();
    else panel.setAttribute('open', '');
    const actual = panel.querySelector('[aria-current="true"]');
    (actual || panel.querySelector('button, a, [tabindex]'))?.focus();
    if (actual) actual.scrollIntoView({ block: 'center' });
  }
  function cerrarPanel(panel) {
    if (typeof panel.close === 'function' && panel.open) panel.close();
    else panel.removeAttribute('open');
  }
  for (const panel of [n.panelIndice, n.panelAjustes]) {
    // Tocar fuera del panel (en el fondo oscuro) lo cierra.
    panel.addEventListener('click', (e) => {
      if (e.target === panel) cerrarPanel(panel);
    });
    panel.querySelector('.cerrar-panel').addEventListener('click', () => cerrarPanel(panel));
    panel.addEventListener('close', () => quienAbrio?.focus?.());
    // Con showModal Escape ya cierra solo; esto es el respaldo para navegadores sin él.
    if (typeof panel.showModal !== 'function') {
      panel.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          cerrarPanel(panel);
          quienAbrio?.focus?.();
        }
      });
    }
  }
  n.abrirIndice.addEventListener('click', (e) => abrirPanel(n.panelIndice, e.currentTarget));
  $('abrir-ajustes').addEventListener('click', (e) => abrirPanel(n.panelAjustes, e.currentTarget));

  /* ---------- ajustes ---------- */

  const ESCALAS = [0.85, 0.92, 1, 1.08, 1.16, 1.26, 1.38];
  const ajustes = {
    escala: 1,
    fuente: 'serif',
    interlineado: 'normal',
    ambiente: true,
    ...leerAjustes(),
  };
  if (!ESCALAS.includes(ajustes.escala)) ajustes.escala = 1;
  if (!['serif', 'sans'].includes(ajustes.fuente)) ajustes.fuente = 'serif';
  if (!['compacto', 'normal', 'amplio'].includes(ajustes.interlineado)) ajustes.interlineado = 'normal';
  ajustes.ambiente = ajustes.ambiente !== false;

  function aplicarAjustes({ guardarlos = true } = {}) {
    const pos = estado.cap ? posicionEnTexto() : 0;
    raiz.style.setProperty('--escala-letra', String(ajustes.escala));
    raiz.dataset.letra = ajustes.fuente;
    raiz.dataset.interlineado = ajustes.interlineado;
    $('letra-valor').textContent = Math.round(ajustes.escala * 100) + '%';
    $('letra-menos').disabled = ajustes.escala === ESCALAS[0];
    $('letra-mas').disabled = ajustes.escala === ESCALAS[ESCALAS.length - 1];
    for (const b of $('opciones-fuente').children) b.setAttribute('aria-pressed', String(b.dataset.valor === ajustes.fuente));
    for (const b of $('opciones-interlineado').children) b.setAttribute('aria-pressed', String(b.dataset.valor === ajustes.interlineado));
    $('alternar-ambiente').setAttribute('aria-checked', String(ajustes.ambiente));
    if (guardarlos) {
      guardar('stc_ajustes', ajustes);
      // Al cambiar la letra el texto se estira: mantener el lugar de lectura.
      if (pos > 0 && pos < 1) requestAnimationFrame(() => irAPosicion(pos));
    }
  }

  const pasoEscala = (dir) => {
    const i = ESCALAS.indexOf(ajustes.escala);
    ajustes.escala = ESCALAS[Math.min(ESCALAS.length - 1, Math.max(0, i + dir))];
    aplicarAjustes();
  };
  $('letra-menos').addEventListener('click', () => pasoEscala(-1));
  $('letra-mas').addEventListener('click', () => pasoEscala(1));
  $('opciones-fuente').addEventListener('click', (e) => {
    const b = e.target.closest('[data-valor]');
    if (!b) return;
    ajustes.fuente = b.dataset.valor;
    aplicarAjustes();
  });
  $('opciones-interlineado').addEventListener('click', (e) => {
    const b = e.target.closest('[data-valor]');
    if (!b) return;
    ajustes.interlineado = b.dataset.valor;
    aplicarAjustes();
  });
  $('alternar-ambiente').addEventListener('click', () => {
    ajustes.ambiente = !ajustes.ambiente;
    aplicarAjustes();
    ponerAmbiente();
  });

  /* ---------- ambiente ---------- */

  let detenerAmbiente = () => {};
  function ponerAmbiente() {
    detenerAmbiente();
    detenerAmbiente = ajustes.ambiente ? iniciarAmbiente(n.ambiente, tema.efecto) : () => {};
  }

  /* ---------- avance y barra de herramientas ---------- */

  let ultimoY = window.scrollY;
  let pendiente = false;
  function actualizarAvance() {
    pendiente = false;
    const pos = estado.cap ? posicionEnTexto() : 0;
    n.barra.style.transform = `scaleX(${pos})`;
    const y = window.scrollY;
    const cercaDelFinal = window.innerHeight + y >= document.documentElement.scrollHeight - 120;
    if (y < 120 || cercaDelFinal || y < ultimoY - 6) n.herramientas.classList.remove('oculta');
    else if (y > ultimoY + 6) n.herramientas.classList.add('oculta');
    ultimoY = y;
  }
  window.addEventListener('scroll', () => {
    if (!pendiente) {
      pendiente = true;
      requestAnimationFrame(actualizarAvance);
    }
    guardarLuego();
  }, { passive: true });
  // Tocar el texto muestra la barra (en celular no hay hover que la despierte).
  n.lectura.addEventListener('click', (e) => {
    if (!e.target.closest('button, a')) n.herramientas.classList.toggle('oculta');
  });
  const guardarAlSalir = () => {
    if (document.visibilityState === 'hidden') guardarAhora();
  };
  document.addEventListener('visibilitychange', guardarAlSalir);
  window.addEventListener('pagehide', guardarAhora);

  /* ---------- reacciones ---------- */

  const visitante = idVisitante();
  const reac = {
    cuentas: { ...Object.fromEntries(REACCIONES.map((r) => [r.id, 0])), ...(obra.reacciones || {}) },
    mia: null,
    version: 0,
  };

  function pintarReacciones() {
    const caja = $('reacciones');
    if (!caja.childElementCount) {
      for (const r of REACCIONES) {
        const b = el('button', 'reaccion');
        b.type = 'button';
        b.dataset.reaccion = r.id;
        b.title = r.texto;
        const emoji = el('span', 'reaccion-emoji', r.emoji);
        emoji.setAttribute('aria-hidden', 'true');
        const cuenta = el('span', 'reaccion-cuenta');
        cuenta.setAttribute('aria-hidden', 'true');
        b.append(emoji, cuenta);
        caja.append(b);
      }
    }
    for (const b of caja.children) {
      const r = REACCIONES.find((x) => x.id === b.dataset.reaccion);
      const cantidad = Math.max(0, Number(reac.cuentas[r.id]) || 0);
      b.querySelector('.reaccion-cuenta').textContent = numeroCorto(cantidad);
      b.setAttribute('aria-pressed', String(reac.mia === r.id));
      b.setAttribute('aria-label', `${r.texto}: ${cantidad}`);
    }
  }

  function aceptarRespuesta(datos) {
    if (datos && datos.reacciones && typeof datos.reacciones === 'object') reac.cuentas = { ...reac.cuentas, ...datos.reacciones };
    if (datos && 'mia' in datos) reac.mia = REACCIONES.some((r) => r.id === datos.mia) ? datos.mia : null;
    pintarReacciones();
  }

  $('reacciones').addEventListener('click', async (e) => {
    const b = e.target.closest('.reaccion');
    if (!b) return;
    const id = b.dataset.reaccion;
    const antes = { cuentas: { ...reac.cuentas }, mia: reac.mia };
    const nueva = reac.mia === id ? null : id;
    // Optimista: se marca ya y se deshace si el servidor dice que no.
    if (reac.mia) reac.cuentas[reac.mia] = Math.max(0, (Number(reac.cuentas[reac.mia]) || 0) - 1);
    if (nueva) reac.cuentas[nueva] = (Number(reac.cuentas[nueva]) || 0) + 1;
    reac.mia = nueva;
    pintarReacciones();
    if (nueva) {
      b.classList.remove('latido');
      void b.offsetWidth;
      b.classList.add('latido');
    }
    const version = ++reac.version;
    try {
      const datos = await enviarReaccion(obra.slug, visitante, nueva);
      if (version === reac.version) aceptarRespuesta(datos);
    } catch (error) {
      if (version !== reac.version) return;
      reac.cuentas = antes.cuentas;
      reac.mia = antes.mia;
      pintarReacciones();
      avisar(error.message || 'No se pudo guardar tu reacción.');
    }
  });

  function cargarReacciones() {
    pintarReacciones();
    const version = reac.version;
    leerReacciones(obra.slug, visitante)
      .then((datos) => {
        if (version === reac.version) aceptarRespuesta(datos);
      })
      .catch(() => {});
  }

  /* ---------- compartir ---------- */

  const textoCompartir = () => `${obra.titulo} · una historia de SaraTeCuenta`;

  async function copiarEnlace() {
    const url = urlParaCompartir();
    try {
      await navigator.clipboard.writeText(url);
      avisar('Enlace copiado. ¡Pasáselo a quien quieras!');
      return;
    } catch {
      /* el navegador de Instagram a veces no deja usar el portapapeles */
    }
    try {
      const campo = el('textarea');
      campo.value = url;
      campo.setAttribute('readonly', '');
      campo.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.append(campo);
      campo.select();
      const ok = document.execCommand('copy');
      campo.remove();
      avisar(ok ? 'Enlace copiado. ¡Pasáselo a quien quieras!' : url);
    } catch {
      avisar(url);
    }
  }

  async function compartir() {
    if (navigator.share) {
      try {
        await navigator.share({ title: obra.titulo, text: textoCompartir(), url: urlParaCompartir() });
      } catch {
        /* cancelado por la persona: nada que hacer */
      }
      return;
    }
    copiarEnlace();
  }

  function prepararCompartir() {
    if (navigator.share) {
      const nativo = $('compartir-nativo');
      nativo.hidden = false;
      nativo.addEventListener('click', compartir);
    }
    $('compartir-whatsapp').href = 'https://wa.me/?text=' + encodeURIComponent(`${textoCompartir()} ${urlParaCompartir()}`);
    $('copiar-enlace').addEventListener('click', copiarEnlace);
    $('boton-compartir').addEventListener('click', compartir);
  }

  /* ---------- seguí con… ---------- */

  let seguirConListo = false;
  function prepararSeguirCon() {
    const seccion = $('seguir-con');
    if (seguirConListo) {
      seccion.hidden = !$('lista-seguir-con').childElementCount;
      return;
    }
    seguirConListo = true;
    listarHistorias()
      .then((todas) => {
        const otras = todas.filter((h) => h && h.slug && h.slug !== obra.slug);
        const fecha = (h) => Date.parse(h.publicada || '') || 0;
        // Primero la misma temática, después lo más nuevo.
        otras.sort((a, b) => (b.categoria === obra.categoria) - (a.categoria === obra.categoria) || fecha(b) - fecha(a));
        const lista = $('lista-seguir-con');
        lista.replaceChildren(...otras.slice(0, 4).map((h) => crearTarjeta(h)));
        seccion.hidden = otras.length === 0 || seccion.dataset.mostrar !== 'si';
      })
      .catch(() => {
        seguirConListo = false;
      });
  }

  /* ---------- aviso de contenido ---------- */

  function avisoPendiente() {
    if (!obra.advertencia) return false;
    const vistos = leerGuardado('stc_avisos', {});
    return !(vistos && vistos[obra.slug]);
  }

  function mostrarAviso() {
    return new Promise((resolver) => {
      const dialogo = $('pantalla-aviso');
      $('texto-aviso').textContent = obra.advertencia;
      // Escape no lo cierra: hay que elegir leer o volver.
      dialogo.addEventListener('cancel', (e) => e.preventDefault());
      $('aceptar-aviso').addEventListener('click', () => {
        const vistos = leerGuardado('stc_avisos', {});
        guardar('stc_avisos', { ...(vistos && typeof vistos === 'object' ? vistos : {}), [obra.slug]: Date.now() });
        if (dialogo.open && typeof dialogo.close === 'function') dialogo.close();
        else dialogo.removeAttribute('open');
        resolver();
      }, { once: true });
      if (typeof dialogo.showModal === 'function') dialogo.showModal();
      else dialogo.setAttribute('open', '');
      $('aceptar-aviso').focus();
    });
  }

  /* ---------- vista ---------- */

  function sumarVista() {
    if (obra.estado && obra.estado !== 'publicada') return;
    const vistas = leerGuardado('stc_vistas', [], 'sesion');
    const lista = Array.isArray(vistas) ? vistas : [];
    if (lista.includes(obra.slug)) return;
    lista.push(obra.slug);
    guardar('stc_vistas', lista.slice(-100), 'sesion');
    contarVista(obra.slug);
  }

  /* ---------- arranque ---------- */

  pintarPortada();
  aplicarAjustes({ guardarlos: false });
  armarIndice();
  prepararCompartir();
  cargarReacciones();
  ponerAmbiente();

  const capInicial = capDeUrl();
  n.empezar.addEventListener('click', async () => {
    estado.leyendo = true;
    if (estado.cap !== 1) await mostrarCapitulo(1, { historial: 'push' });
    irAlTexto(true);
  });

  (async () => {
    if (avisoPendiente()) await mostrarAviso();
    // Sin tocar la URL: solo se anota el capítulo en el historial para que "atrás" vuelva bien.
    try {
      history.replaceState({ cap: capInicial || 1 }, '');
    } catch {
      /* sin history no hay "atrás" entre capítulos, y está bien */
    }
    if (capInicial) estado.leyendo = true;
    const listo = mostrarCapitulo(capInicial || 1, { historial: null });
    ofrecerSeguir();
    sumarVista();
    // Si llegó con ?cap=N (por ejemplo desde "Seguí leyendo"), ir directo al texto.
    if (capInicial && (await listo)) {
      const p = progresoGuardado();
      if (p && Number(p.cap) === capInicial && Number(p.pos) > 0.04 && Number(p.avance) < 0.98) {
        requestAnimationFrame(() => irAPosicion(Number(p.pos)));
      } else {
        irAlTexto(false);
      }
    }
  })();
}
