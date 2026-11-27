// Mapa de España por circunscripciones con un círculo por escaño.
import { MAPA } from './mapa-data.js';
import { esc } from './util.js';
import { etiquetaPartido } from './scoring.js';

const S = 20; // separación entre escaños (unidades del mapa)
const R = 8.6; // radio de cada escaño

/** n puntos de una malla hexagonal lo más cerca posible del centro, ordenados de izquierda a derecha. */
const cachePuntos = new Map();
function puntosHex(n) {
  if (cachePuntos.has(n)) return cachePuntos.get(n);
  const lim = Math.ceil(Math.sqrt(n)) + 2;
  const pts = [];
  for (let j = -lim; j <= lim; j++) {
    for (let i = -lim; i <= lim; i++) {
      const x = (i + (Math.abs(j) % 2) * 0.5) * S;
      const y = j * S * 0.866;
      pts.push({ x, y, d: x * x + y * y });
    }
  }
  pts.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
  const res = pts.slice(0, n);
  // Centrar el grupo y ordenarlo por columnas para que cada partido quede en un bloque.
  const mx = res.reduce((a, p) => a + p.x, 0) / n;
  const my = res.reduce((a, p) => a + p.y, 0) / n;
  const out = res.map((p) => ({ x: p.x - mx, y: p.y - my })).sort((a, b) => a.x - b.x || a.y - b.y);
  cachePuntos.set(n, out);
  return out;
}

/** Coloca el grupo de escaños de cada provincia cerca de su centro, separando los que se solapan. */
let cacheLayout = null;
function layout(config) {
  const key = config.circunscripciones.map((c) => `${c.id}:${c.escanos}`).join(',');
  if (cacheLayout?.key === key) return cacheLayout.pos;
  const nodos = config.circunscripciones.filter((c) => MAPA.provincias[c.id]).map((c) => {
    const p = MAPA.provincias[c.id];
    return {
      id: c.id, x: p.cx, y: p.cy, x0: p.cx, y0: p.cy, rad: S * Math.sqrt((c.escanos * 0.866) / Math.PI) + R,
    };
  });
  for (let it = 0; it < 250; it++) {
    for (let a = 0; a < nodos.length; a++) {
      for (let b = a + 1; b < nodos.length; b++) {
        const A = nodos[a]; const B = nodos[b];
        const dx = B.x - A.x; const dy = B.y - A.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const min = A.rad + B.rad + 4;
        if (d < min) {
          const k = (min - d) / 2 / d;
          A.x -= dx * k; A.y -= dy * k; B.x += dx * k; B.y += dy * k;
        }
      }
    }
    for (const n of nodos) { n.x += (n.x0 - n.x) * 0.03; n.y += (n.y0 - n.y) * 0.03; }
  }
  const pos = Object.fromEntries(nodos.map((n) => [n.id, { x: n.x, y: n.y }]));
  cacheLayout = { key, pos };
  return pos;
}

/**
 * @param escanos  { circId: { partidoId: n } }
 * @param aciertos opcional { circId: true|false } para colorear provincias acertadas/falladas
 */
export function mapaSVG(escanos, config, { aciertos = null } = {}) {
  const pos = layout(config);
  const pm = Object.fromEntries(config.partidos.map((p) => [p.id, p]));
  const ordenPos = (id) => pm[id]?.posicion ?? 99;
  const [bx, by, bw, bh] = MAPA.recuadroCanarias;

  const provincias = config.circunscripciones.map((c) => {
    const g = MAPA.provincias[c.id];
    if (!g) return '';
    const cls = aciertos && c.id in aciertos ? (aciertos[c.id] ? 'acierto' : 'fallo') : '';
    return `<path d="${g.d}" class="prov ${cls}" data-c="${esc(c.id)}"><title>${esc(c.nombre)}</title></path>`;
  }).join('');

  const grupos = config.circunscripciones.map((c) => {
    const p = pos[c.id];
    if (!p) return '';
    const reparto = Object.entries(escanos?.[c.id] || {})
      .filter(([, n]) => n > 0)
      .sort((a, b) => ordenPos(a[0]) - ordenPos(b[0]));
    const colores = [];
    for (const [pid, n] of reparto) for (let i = 0; i < n && colores.length < c.escanos; i++) colores.push(pm[pid]?.color || '#888');
    const pts = puntosHex(c.escanos);
    const asignados = colores.length;
    const detalle = reparto.map(([pid, n]) => `${pm[pid] ? etiquetaPartido(pm[pid], c).siglas : pid} ${n}`).join(' · ');
    const circles = pts.map((q, i) => `<circle cx="${(p.x + q.x).toFixed(1)}" cy="${(p.y + q.y).toFixed(1)}" r="${R}"${colores[i] ? ` fill="${esc(colores[i])}"` : ' class="vacio"'}/>`).join('');
    return `<g class="esc" data-c="${esc(c.id)}"><title>${esc(c.nombre)} (${asignados}/${c.escanos})${detalle ? `: ${esc(detalle)}` : ''}</title>${circles}</g>`;
  }).join('');

  return `<svg class="mapa" viewBox="${MAPA.viewBox.join(' ')}" role="img" aria-label="Mapa de escaños por circunscripción">
    <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="8" class="recuadro"/>
    ${provincias}${grupos}
  </svg>`;
}
