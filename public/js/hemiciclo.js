import { esc } from './util.js';
import { t } from './i18n.js';

const cache = new Map();

/** Posiciones de N escaños en semicírculos concéntricos, ordenadas de izquierda a derecha. */
function posiciones(n, filas) {
  const key = `${n}-${filas}`;
  if (cache.has(key)) return cache.get(key);
  const r0 = 0.42;
  const radios = Array.from({ length: filas }, (_, i) => r0 + ((1 - r0) * i) / Math.max(1, filas - 1));
  const sumR = radios.reduce((a, b) => a + b, 0);
  const porFila = radios.map((r) => Math.floor((n * r) / sumR));
  let resto = n - porFila.reduce((a, b) => a + b, 0);
  for (let i = filas - 1; resto > 0; i = (i - 1 + filas) % filas) { porFila[i]++; resto--; }
  const pts = [];
  radios.forEach((r, fi) => {
    const k = porFila[fi];
    for (let j = 0; j < k; j++) {
      const ang = k === 1 ? Math.PI / 2 : (Math.PI * j) / (k - 1);
      pts.push({ ang, r, x: -Math.cos(ang) * r, y: 1 - Math.sin(ang) * r });
    }
  });
  pts.sort((a, b) => a.ang - b.ang || b.r - a.r);
  const res = { pts, dotR: ((1 - r0) / Math.max(1, filas - 1)) * 0.4 };
  cache.set(key, res);
  return res;
}

export function hemicicloSVG(totales, config, { total, mayoria } = {}) {
  const N = total ?? config.circunscripciones.reduce((a, c) => a + c.escanos, 0);
  const may = mayoria ?? config.mayoria ?? Math.floor(N / 2) + 1;
  const filas = N > 200 ? 12 : N > 60 ? 8 : 4;
  const { pts, dotR } = posiciones(N, filas);
  const orden = [...config.partidos].sort((a, b) => (a.posicion ?? 0) - (b.posicion ?? 0));
  const asientos = [];
  for (const p of orden) {
    for (let i = 0; i < (totales[p.id] || 0) && asientos.length < N; i++) asientos.push(p);
  }
  const asignados = asientos.length;
  const circles = pts.map((pt, i) => {
    const p = asientos[i];
    const attr = p ? `fill="${esc(p.color)}"` : 'class="vacio"';
    return `<circle cx="${pt.x.toFixed(4)}" cy="${pt.y.toFixed(4)}" r="${dotR.toFixed(4)}" ${attr}>${p ? `<title>${esc(p.siglas)}: ${totales[p.id]}</title>` : ''}</circle>`;
  }).join('');
  return `<svg class="hemiciclo" viewBox="-1.04 -0.04 2.08 1.12" role="img" aria-label="Hemiciclo: ${asignados} de ${N} escaños asignados">
    ${circles}
    <text x="0" y="0.9" class="hc-num">${asignados}<tspan class="hc-de">/${N}</tspan></text>
    <text x="0" y="1.02" class="hc-may">${esc(t('hc.mayoria', { n: may }))}</text>
  </svg>`;
}
