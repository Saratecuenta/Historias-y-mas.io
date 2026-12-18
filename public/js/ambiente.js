// SaraTeCuenta — efectos de ambiente en un <canvas> fijo detrás del texto.
// Tienen que acompañar, no competir: pocas partículas, transparencias bajas,
// densidad de píxeles acotada a 2 y nada cuando la pestaña no se ve o la
// persona pidió menos movimiento.
//
//   const detener = iniciarAmbiente(canvas, 'niebla', { tema: 'terror' });
//   detener();
//
// Los colores salen de las variables CSS del tema. Con `tema` se leen de una
// muestra fuera de pantalla: en la biblioteca la página está en plena
// transición de colores y leerlos del canvas daría los del tema anterior.

const sinMovimiento = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

export const EFECTOS = ['niebla', 'lluvia', 'petalos', 'polvo', 'luciernagas', 'estrellas', 'hojas', 'brasas', 'burbujas', 'plumas'];

const azar = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

/* ---------- colores ---------- */

let lienzoColor = null;
// Normaliza cualquier color CSS a [r, g, b] para poder armar rgba con alfa.
function aRgb(color, respaldo = [242, 166, 90]) {
  try {
    lienzoColor ||= document.createElement('canvas').getContext('2d');
    lienzoColor.fillStyle = '#000';
    lienzoColor.fillStyle = color;
    const v = lienzoColor.fillStyle;
    if (v.startsWith('#')) return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
    const m = v.match(/[\d.]+/g);
    return m ? m.slice(0, 3).map(Number) : respaldo;
  } catch {
    return respaldo;
  }
}

function leerColores(canvas, tema) {
  let origen = canvas;
  let muestra = null;
  if (tema) {
    muestra = document.createElement('span');
    muestra.dataset.tema = tema;
    muestra.hidden = true;
    document.body.append(muestra);
    origen = muestra;
  }
  const estilo = getComputedStyle(origen);
  const leer = (v) => estilo.getPropertyValue(v).trim();
  const colores = {
    acento: aRgb(leer('--acento')),
    acento2: aRgb(leer('--acento-2')),
    texto: aRgb(leer('--texto'), [240, 235, 225]),
    suave: aRgb(leer('--texto-suave'), [180, 170, 190]),
    claro: estilo.colorScheme === 'light' || leer('color-scheme') === 'light',
  };
  muestra?.remove();
  return colores;
}

const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// Sprite de brillo dibujado una sola vez: drawImage es mucho más barato
// que shadowBlur en cada cuadro, sobre todo en celulares.
function sprite(color, tamano = 64, dureza = 0.25) {
  const c = document.createElement('canvas');
  c.width = c.height = tamano;
  const g = c.getContext('2d');
  const r = tamano / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, rgba(color, 1));
  grad.addColorStop(dureza, rgba(color, 0.55));
  grad.addColorStop(1, rgba(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, tamano, tamano);
  return c;
}

/* ---------- efectos ----------
   Cada uno: densidad (multiplica la cantidad base), preparar(colores) para
   sprites, crear(p, w, h, alInicio), mover(p, dt, w, h, t) y dibujar(ctx, p, recursos, t). */

const efectos = {
  niebla: {
    densidad: 0.22,
    preparar: (c) => ({ nube: sprite(c.claro ? c.suave : c.texto, 128, 0.05) }),
    crear(p, w, h) {
      p.r = azar(140, 300);
      p.x = azar(-p.r, w + p.r);
      p.y = azar(h * 0.15, h + p.r * 0.3);
      p.vx = azar(0.12, 0.35) * (Math.random() < 0.5 ? -1 : 1);
      p.a = azar(0.04, 0.09);
      p.fase = azar(0, TAU);
    },
    mover(p, dt, w) {
      p.x += p.vx * dt;
      if (p.x - p.r > w) p.x = -p.r;
      if (p.x + p.r < 0) p.x = w + p.r;
    },
    dibujar(ctx, p, rec, t) {
      ctx.globalAlpha = p.a * (0.75 + 0.25 * Math.sin(t / 3000 + p.fase));
      ctx.drawImage(rec.nube, p.x - p.r, p.y - p.r * 0.6, p.r * 2, p.r * 1.2);
    },
  },

  lluvia: {
    densidad: 1.3,
    crear(p, w, h, alInicio) {
      p.x = azar(-40, w);
      p.y = alInicio ? azar(-h, h) : azar(-80, -10);
      p.largo = azar(10, 22);
      p.v = azar(7, 11);
      p.a = azar(0.1, 0.28);
    },
    mover(p, dt, w, h) {
      p.y += p.v * dt;
      p.x += p.v * 0.12 * dt;
      if (p.y > h + 20) efectos.lluvia.crear(p, w, h, false);
    },
    dibujar(ctx, p, rec) {
      ctx.globalAlpha = p.a;
      ctx.strokeStyle = rec.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + p.largo * 0.12, p.y + p.largo);
      ctx.stroke();
    },
    preparar: (c) => ({ color: rgba(c.claro ? c.suave : c.texto, 1) }),
  },

  petalos: {
    densidad: 0.55,
    preparar: (c) => ({ colores: [rgba(c.acento, 1), rgba(c.acento2, 1)] }),
    crear(p, w, h, alInicio) {
      p.x = azar(0, w);
      p.y = alInicio ? azar(-h * 0.2, h) : azar(-40, -10);
      p.s = azar(4, 8);
      p.vy = azar(0.35, 0.9);
      p.rot = azar(0, TAU);
      p.vr = azar(-0.03, 0.03);
      p.giro = azar(0, TAU);
      p.fase = azar(0, TAU);
      p.a = azar(0.3, 0.6);
      p.c = Math.random() < 0.75 ? 0 : 1;
    },
    mover(p, dt, w, h, t) {
      p.y += p.vy * dt;
      p.x += Math.sin(t / 1400 + p.fase) * 0.5 * dt;
      p.rot += p.vr * dt;
      p.giro += 0.03 * dt;
      if (p.y > h + 20) efectos.petalos.crear(p, w, h, false);
    },
    dibujar(ctx, p, rec) {
      ctx.globalAlpha = p.a;
      ctx.fillStyle = rec.colores[p.c];
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(p.giro)));
      ctx.beginPath();
      ctx.ellipse(0, 0, p.s, p.s * 0.62, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    },
  },

  polvo: {
    densidad: 1,
    preparar: (c) => ({ color: rgba(c.claro ? c.acento : c.texto, 1) }),
    crear(p, w, h) {
      p.x = azar(0, w);
      p.y = azar(0, h);
      p.r = azar(0.5, 1.7);
      p.vx = azar(-0.12, 0.12);
      p.vy = azar(-0.18, 0.04);
      p.a = azar(0.12, 0.4);
      p.fase = azar(0, TAU);
    },
    mover(p, dt, w, h) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y < -5) p.y = h + 5;
      if (p.y > h + 5) p.y = -5;
      if (p.x < -5) p.x = w + 5;
      if (p.x > w + 5) p.x = -5;
    },
    dibujar(ctx, p, rec, t) {
      ctx.globalAlpha = p.a * (0.55 + 0.45 * Math.sin(t / 900 + p.fase));
      ctx.fillStyle = rec.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();
    },
  },

  luciernagas: {
    densidad: 0.55,
    preparar: (c) => ({ luz: sprite(c.acento, 64, 0.18) }),
    crear(p, w, h) {
      p.x = azar(0, w);
      p.y = azar(h * 0.1, h);
      p.r = azar(5, 11);
      p.ang = azar(0, TAU);
      p.v = azar(0.15, 0.45);
      p.fase = azar(0, TAU);
      p.ritmo = azar(1200, 2600);
    },
    mover(p, dt, w, h) {
      p.ang += azar(-0.08, 0.08) * dt;
      p.x += Math.cos(p.ang) * p.v * dt;
      p.y += Math.sin(p.ang) * p.v * dt;
      if (p.x < -20) p.x = w + 20;
      if (p.x > w + 20) p.x = -20;
      if (p.y < -20) p.y = h + 20;
      if (p.y > h + 20) p.y = -20;
    },
    dibujar(ctx, p, rec, t) {
      const pulso = 0.5 + 0.5 * Math.sin(t / p.ritmo + p.fase);
      ctx.globalAlpha = 0.12 + 0.55 * pulso * pulso;
      ctx.drawImage(rec.luz, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
    },
  },

  estrellas: {
    densidad: 1.5,
    preparar: (c) => ({ color: rgba(c.texto, 1), fugaz: c.acento, proxima: 4000 + Math.random() * 6000, viaje: null }),
    crear(p, w, h) {
      p.x = azar(0, w);
      p.y = azar(0, h);
      p.r = Math.random() < 0.85 ? azar(0.4, 1) : azar(1, 1.6);
      p.vy = p.r * 0.05;
      p.a = azar(0.25, 0.75);
      p.fase = azar(0, TAU);
      p.ritmo = azar(600, 2000);
    },
    mover(p, dt, w, h) {
      p.y += p.vy * dt;
      if (p.y > h + 2) {
        p.y = -2;
        p.x = azar(0, w);
      }
    },
    dibujar(ctx, p, rec, t) {
      ctx.globalAlpha = p.a * (0.6 + 0.4 * Math.sin(t / p.ritmo + p.fase));
      ctx.fillStyle = rec.color;
      ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
    },
    // Una estrella fugaz de vez en cuando, dibujada aparte de las partículas.
    extra(ctx, rec, t, w, h) {
      if (!rec.viaje && t > rec.proxima) {
        rec.viaje = { x: azar(w * 0.2, w), y: azar(0, h * 0.4), inicio: t };
      }
      if (!rec.viaje) return;
      const avance = (t - rec.viaje.inicio) / 900;
      if (avance >= 1) {
        rec.viaje = null;
        rec.proxima = t + 7000 + Math.random() * 9000;
        return;
      }
      const x = rec.viaje.x - avance * 260;
      const y = rec.viaje.y + avance * 120;
      const grad = ctx.createLinearGradient(x, y, x + 90, y - 42);
      grad.addColorStop(0, rgba(rec.fugaz, 0.8 * (1 - avance)));
      grad.addColorStop(1, rgba(rec.fugaz, 0));
      ctx.globalAlpha = 1;
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 90, y - 42);
      ctx.stroke();
    },
  },

  hojas: {
    densidad: 0.45,
    preparar: (c) => ({ colores: [rgba(c.acento2, 1), rgba(c.acento, 1)] }),
    crear(p, w, h, alInicio) {
      p.x = azar(0, w);
      p.y = alInicio ? azar(-h * 0.2, h) : azar(-50, -15);
      p.s = azar(6, 11);
      p.vy = azar(0.45, 1);
      p.rot = azar(0, TAU);
      p.vr = azar(-0.025, 0.025);
      p.fase = azar(0, TAU);
      p.a = azar(0.35, 0.6);
      p.c = Math.random() < 0.6 ? 0 : 1;
    },
    mover(p, dt, w, h, t) {
      p.y += p.vy * dt;
      p.x += Math.sin(t / 1600 + p.fase) * 0.7 * dt;
      p.rot += p.vr * dt + Math.sin(t / 1600 + p.fase) * 0.01 * dt;
      if (p.y > h + 20) efectos.hojas.crear(p, w, h, false);
    },
    dibujar(ctx, p, rec) {
      ctx.globalAlpha = p.a;
      ctx.fillStyle = rec.colores[p.c];
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.beginPath();
      ctx.moveTo(0, -p.s);
      ctx.quadraticCurveTo(p.s * 0.75, 0, 0, p.s);
      ctx.quadraticCurveTo(-p.s * 0.75, 0, 0, -p.s);
      ctx.fill();
      ctx.restore();
    },
  },

  brasas: {
    densidad: 0.75,
    preparar: (c) => ({ chispas: [sprite(c.acento, 48, 0.2), sprite(c.acento2, 48, 0.2)] }),
    crear(p, w, h, alInicio) {
      p.x = azar(0, w);
      p.y = alInicio ? azar(h * 0.2, h + 20) : h + azar(5, 40);
      p.r = azar(3, 7);
      p.vy = azar(0.35, 1.1);
      p.fase = azar(0, TAU);
      p.c = Math.random() < 0.7 ? 0 : 1;
      p.a = azar(0.4, 0.85);
    },
    mover(p, dt, w, h, t) {
      p.y -= p.vy * dt;
      p.x += Math.sin(t / 700 + p.fase) * 0.35 * dt;
      if (p.y < -20) efectos.brasas.crear(p, w, h, false);
    },
    dibujar(ctx, p, rec, t, h) {
      // Se apagan a medida que suben, como chispas de verdad.
      const vida = Math.max(0, Math.min(1, p.y / h));
      ctx.globalAlpha = p.a * vida * (0.65 + 0.35 * Math.sin(t / 120 + p.fase));
      ctx.drawImage(rec.chispas[p.c], p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
    },
  },

  burbujas: {
    densidad: 0.45,
    preparar: (c) => ({ color: rgba(c.acento2, 1), brillo: rgba(c.claro ? [255, 255, 255] : c.texto, 1) }),
    crear(p, w, h, alInicio) {
      p.x = azar(0, w);
      p.y = alInicio ? azar(0, h) : h + azar(10, 40);
      p.r = azar(4, 14);
      p.vy = azar(0.3, 0.8);
      p.fase = azar(0, TAU);
      p.a = azar(0.25, 0.5);
    },
    mover(p, dt, w, h, t) {
      p.y -= p.vy * dt;
      p.x += Math.sin(t / 900 + p.fase) * 0.4 * dt;
      if (p.y < -p.r - 10) efectos.burbujas.crear(p, w, h, false);
    },
    dibujar(ctx, p, rec) {
      ctx.globalAlpha = p.a;
      ctx.strokeStyle = rec.color;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = p.a * 0.9;
      ctx.strokeStyle = rec.brillo;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.62, Math.PI * 1.1, Math.PI * 1.45);
      ctx.stroke();
    },
  },

  plumas: {
    densidad: 0.28,
    preparar: (c) => ({ color: rgba(c.suave, 1) }),
    crear(p, w, h, alInicio) {
      p.x = azar(0, w);
      p.y = alInicio ? azar(-h * 0.2, h) : azar(-60, -25);
      p.s = azar(13, 22);
      p.vy = azar(0.22, 0.45);
      p.fase = azar(0, TAU);
      p.a = azar(0.3, 0.5);
    },
    mover(p, dt, w, h, t) {
      const vaiven = Math.sin(t / 2200 + p.fase);
      p.y += p.vy * dt * (0.6 + 0.4 * Math.abs(vaiven));
      p.x += vaiven * 0.6 * dt;
      p.rot = 0.6 + vaiven * 0.5;
      if (p.y > h + 30) efectos.plumas.crear(p, w, h, false);
    },
    dibujar(ctx, p, rec) {
      ctx.globalAlpha = p.a;
      ctx.fillStyle = rec.color;
      ctx.strokeStyle = rec.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot || 0.6);
      ctx.beginPath();
      ctx.moveTo(0, -p.s);
      ctx.bezierCurveTo(p.s * 0.38, -p.s * 0.5, p.s * 0.32, p.s * 0.45, 0, p.s * 0.7);
      ctx.bezierCurveTo(-p.s * 0.32, p.s * 0.45, -p.s * 0.38, -p.s * 0.5, 0, -p.s);
      ctx.fill();
      ctx.globalAlpha = p.a * 1.4;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(0, -p.s * 0.9);
      ctx.lineTo(0, p.s);
      ctx.stroke();
      ctx.restore();
    },
  },
};

export function iniciarAmbiente(canvas, efecto, { tema } = {}) {
  const def = efectos[efecto];
  const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  if (!ctx || !def || sinMovimiento.matches) {
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    return () => {};
  }

  const colores = leerColores(canvas, tema);
  const recursos = def.preparar ? def.preparar(colores) : {};
  let ancho = 0;
  let alto = 0;
  let particulas = [];
  let cuadro = 0;
  let ultimo = 0;
  let inicio = 0;
  let detenido = false;

  function medir() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ancho = canvas.clientWidth || window.innerWidth;
    alto = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(ancho * dpr);
    canvas.height = Math.round(alto * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // ≈40 en un celular, hasta ~70 en pantallas grandes, ajustado por efecto.
    const base = Math.max(24, Math.min(70, (ancho * alto) / 9000));
    const cantidad = Math.max(4, Math.round(base * def.densidad));
    while (particulas.length < cantidad) {
      const p = {};
      def.crear(p, ancho, alto, true);
      particulas.push(p);
    }
    particulas.length = cantidad;
  }

  function dibujarCuadro(t) {
    if (detenido) return;
    const dt = ultimo ? Math.min(3, (t - ultimo) / 16.67) : 1;
    ultimo = t;
    if (!inicio) inicio = t;
    ctx.clearRect(0, 0, ancho, alto);
    // Aparece de a poco para que el cambio de tema no sea un golpe.
    const aparicion = Math.min(1, (t - inicio) / 1200);
    for (const p of particulas) {
      def.mover(p, dt, ancho, alto, t);
      def.dibujar(ctx, p, recursos, t, alto);
    }
    if (def.extra) def.extra(ctx, recursos, t, ancho, alto);
    canvas.style.opacity = String(aparicion);
    cuadro = requestAnimationFrame(dibujarCuadro);
  }

  function arrancar() {
    if (detenido || cuadro) return;
    ultimo = 0;
    cuadro = requestAnimationFrame(dibujarCuadro);
  }

  function pausar() {
    cancelAnimationFrame(cuadro);
    cuadro = 0;
  }

  let reloj = 0;
  const alCambiarTamano = () => {
    clearTimeout(reloj);
    reloj = setTimeout(medir, 150);
  };
  const alCambiarVisibilidad = () => (document.hidden ? pausar() : arrancar());
  const alCambiarMovimiento = () => sinMovimiento.matches && detener();

  function detener() {
    if (detenido) return;
    detenido = true;
    pausar();
    clearTimeout(reloj);
    window.removeEventListener('resize', alCambiarTamano);
    document.removeEventListener('visibilitychange', alCambiarVisibilidad);
    sinMovimiento.removeEventListener?.('change', alCambiarMovimiento);
    ctx.clearRect(0, 0, ancho, alto);
  }

  medir();
  window.addEventListener('resize', alCambiarTamano);
  document.addEventListener('visibilitychange', alCambiarVisibilidad);
  sinMovimiento.addEventListener?.('change', alCambiarMovimiento);
  if (!document.hidden) arrancar();
  return detener;
}
