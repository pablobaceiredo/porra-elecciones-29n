// Lógica pura (sin DOM ni Firebase): reparto, totales y puntuación.
// escanos = { [circId]: { [partidoId]: n } }

const enAmbito = (lista, circ) => !!lista && (lista.includes(circ.id) || lista.includes(circ.ccaa));

export function partidosEnCirc(config, circ) {
  return config.partidos.filter((p) => (!p.ambito || !p.ambito.length || enAmbito(p.ambito, circ))
    && !enAmbito(p.excluir, circ));
}

/** Siglas y nombre con los que se presenta el partido en esa circunscripción. */
export function etiquetaPartido(p, circ) {
  const a = circ && (p.alias || []).find((x) => enAmbito(x.ambito, circ));
  return a ? { siglas: a.siglas, nombre: a.nombre, alias: true } : { siglas: p.siglas, nombre: p.nombre, alias: false };
}

export function sumaCirc(m) {
  return Object.values(m || {}).reduce((a, b) => a + (Number(b) || 0), 0);
}

export function estadoCirc(m, circ) {
  const suma = sumaCirc(m);
  return { suma, completa: suma === circ.escanos, exceso: suma > circ.escanos };
}

export function igualReparto(a, b) {
  a = a || {}; b = b || {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if ((Number(a[k]) || 0) !== (Number(b[k]) || 0)) return false;
  return true;
}

export function escanosTotales(config) {
  return config.circunscripciones.reduce((a, c) => a + c.escanos, 0);
}

export function resumenPorra(escanos, config) {
  let completas = 0;
  let asignados = 0;
  for (const c of config.circunscripciones) {
    const st = estadoCirc(escanos?.[c.id], c);
    if (st.completa) completas++;
    asignados += st.suma;
  }
  const total = config.circunscripciones.length;
  return { completas, total, asignados, escanosTotales: escanosTotales(config), completa: completas === total };
}

/** Quita ceros, circunscripciones/partidos inexistentes y convierte a enteros. */
export function limpiarEscanos(escanos, config) {
  const out = {};
  for (const c of config.circunscripciones) {
    const validos = new Set(partidosEnCirc(config, c).map((p) => p.id));
    const m = escanos?.[c.id] || {};
    for (const [pid, v] of Object.entries(m)) {
      const n = Math.max(0, Math.min(c.escanos, Math.round(Number(v) || 0)));
      if (n > 0 && validos.has(pid)) (out[c.id] ||= {})[pid] = n;
    }
  }
  return out;
}

export function totalesNacionales(escanos, config) {
  const t = {};
  for (const p of config.partidos) t[p.id] = 0;
  for (const c of config.circunscripciones) {
    for (const [pid, v] of Object.entries(escanos?.[c.id] || {})) t[pid] = (t[pid] || 0) + (Number(v) || 0);
  }
  return t;
}

export function totalesBloques(totales, config) {
  const b = {};
  for (const x of config.bloques) b[x.id] = 0;
  for (const p of config.partidos) if (p.bloque in b) b[p.bloque] += totales[p.id] || 0;
  return b;
}

/** Partidos con escaños, de más a menos. Empates: orden de la lista de partidos. */
export function ordenFuerzas(totales, config) {
  return config.partidos
    .map((p, i) => ({ id: p.id, n: totales[p.id] || 0, i }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.id);
}

export function puntosTramo(tramos, diff) {
  const ordenados = [...(tramos || [])].sort((a, b) => a.hasta - b.hasta);
  for (const t of ordenados) if (diff <= t.hasta) return t.puntos;
  return 0;
}

/** Ley D'Hondt con barrera. votos = { partidoId: % o nº de votos }. */
export function dhondt(votos, escanos, umbral = 3) {
  const entradas = Object.entries(votos).map(([id, v]) => [id, Number(v) || 0]).filter(([, v]) => v > 0);
  const suma = entradas.reduce((a, [, v]) => a + v, 0);
  // Si son porcentajes que no llegan a 100, el resto se entiende como "otros/blanco".
  const base = suma <= 100 ? 100 : suma;
  const cands = entradas.filter(([, v]) => (v / base) * 100 >= umbral);
  const res = {};
  for (const [id] of cands) res[id] = 0;
  for (let k = 0; k < escanos; k++) {
    let best = null; let bq = -1; let bv = -1;
    for (const [id, v] of cands) {
      const q = v / (res[id] + 1);
      if (q > bq || (q === bq && v > bv)) { best = id; bq = q; bv = v; }
    }
    if (best === null) break;
    res[best]++;
  }
  for (const id of Object.keys(res)) if (!res[id]) delete res[id];
  return res;
}

/** Circunscripciones con resultado completo (escrutadas). */
export function circsEscrutadas(resEscanos, config) {
  return config.circunscripciones.filter((c) => estadoCirc(resEscanos?.[c.id], c).completa);
}

/**
 * Puntúa una porra contra el resultado.
 * Devuelve el total, el desglose por categoría y el detalle para mostrarlo.
 * desempate = suma de |pred - real| de los escaños nacionales por partido (menos es mejor).
 */
/** Suma de escaños de un avance nacional { partidoId: n }. */
export function sumaNacional(nac) {
  return Object.values(nac || {}).reduce((a, b) => a + (Number(b) || 0), 0);
}

/**
 * Escaños nacionales reales con los que puntuar las categorías nacionales:
 * - con las 52 circunscripciones cerradas, la suma de todas ellas (definitivo);
 * - si no, el avance nacional provisional que publica el admin (res.nacional);
 * - si tampoco hay avance, null (las categorías nacionales quedan pendientes).
 */
export function totalesReales(res, config) {
  const esc = res?.escanos || {};
  if (circsEscrutadas(esc, config).length === config.circunscripciones.length) return totalesNacionales(esc, config);
  if (sumaNacional(res?.nacional) > 0) {
    const t = {};
    for (const p of config.partidos) t[p.id] = Number(res.nacional[p.id]) || 0;
    return t;
  }
  return null;
}

/** ¿Hay algo con lo que puntuar? (alguna circunscripción cerrada o un avance nacional). */
export function hayResultados(res, config) {
  return circsEscrutadas(res?.escanos, config).length > 0 || !!totalesReales(res, config);
}

/** res = documento de resultados { escanos, nacional? }. */
export function puntuar(predEscanos, res, config) {
  const resEscanos = res?.escanos || {};
  const P = config.puntuacion;
  const out = {
    total: 0, circ: 0, circAciertos: 0, partidoCirc: 0, partidoCircAciertos: 0, nacional: false,
    partidos: 0, ganador: 0, orden: 0, bloques: 0, mayoria: 0, desempate: 0, escrutadas: 0,
    detalle: {
      circs: {}, partidoCirc: {}, partidos: [], bloques: [], orden: [], ganador: null, mayoria: null,
    },
  };
  predEscanos = predEscanos || {};
  const escrutadas = circsEscrutadas(resEscanos, config);
  out.escrutadas = escrutadas.length;
  const tr = totalesReales(res, config);
  out.nacional = !!tr;
  if (!escrutadas.length && !tr) return out;

  const pc = P.circunscripcion;
  for (const c of escrutadas) {
    const pred = predEscanos[c.id] || {};
    const real = resEscanos[c.id] || {};
    const ok = igualReparto(pred, real);
    out.detalle.circs[c.id] = ok;
    if (ok) { out.circAciertos++; out.circ += (pc.base || 0) + (pc.porEscano || 0) * c.escanos; }
    // Partidos con los escaños exactos en esta circunscripción (que tengan al menos uno).
    const acertados = Object.keys(real).filter((p) => (Number(real[p]) || 0) > 0 && Number(pred[p]) === Number(real[p]));
    out.detalle.partidoCirc[c.id] = acertados;
    out.partidoCircAciertos += acertados.length;
  }
  out.partidoCirc = out.partidoCircAciertos * (P.partidoCirc || 0);
  if (!tr) { // aún sin avance nacional: solo cuentan las circunscripciones cerradas
    out.total = out.circ + out.partidoCirc;
    return out;
  }

  const tp = totalesNacionales(predEscanos, config);

  for (const p of config.partidos) {
    const a = tp[p.id] || 0; const b = tr[p.id] || 0;
    if (!a && !b) continue;
    const diff = Math.abs(a - b);
    const pts = puntosTramo(P.partido, diff);
    out.detalle.partidos.push({ id: p.id, pred: a, real: b, diff, pts });
    out.partidos += pts;
    out.desempate += diff;
  }

  const rr = ordenFuerzas(tr, config);
  const rp = ordenFuerzas(tp, config);
  const maxReal = rr.length ? tr[rr[0]] : 0;
  const ganadorPred = rp[0] ?? null;
  const acierto = !!ganadorPred && maxReal > 0 && tr[ganadorPred] === maxReal;
  out.detalle.ganador = { pred: ganadorPred, real: rr.filter((id) => tr[id] === maxReal), acierto };
  if (acierto) out.ganador = P.ganador;

  // Una posición se acierta si el partido que pones ahí tiene tantos escaños reales como
  // el que realmente ocupa esa posición (así los empates reales no penalizan).
  const N = Math.min(P.orden.posiciones, rr.length);
  let aciertos = 0;
  for (let i = 0; i < N; i++) {
    const pid = rp[i] ?? null;
    const ok = !!pid && tr[pid] === tr[rr[i]];
    out.detalle.orden.push({ pos: i + 1, pred: pid, real: rr[i], ok });
    if (ok) { aciertos++; out.orden += P.orden.puntos; }
  }
  if (N > 0 && aciertos === N) out.orden += P.orden.pleno || 0;

  const bp = totalesBloques(tp, config);
  const br = totalesBloques(tr, config);
  for (const b of config.bloques) {
    if (!b.puntua) continue;
    const diff = Math.abs(bp[b.id] - br[b.id]);
    const pts = puntosTramo(P.bloques, diff);
    out.detalle.bloques.push({ id: b.id, pred: bp[b.id], real: br[b.id], diff, pts });
    out.bloques += pts;
  }

  // Mayoría absoluta: qué bloques (de los que puntúan) llegan a la mayoría.
  const may = config.mayoria ?? Math.floor(escanosTotales(config) / 2) + 1;
  const conMayoria = (b) => config.bloques.filter((x) => x.puntua && b[x.id] >= may).map((x) => x.id);
  const mp = conMayoria(bp); const mr = conMayoria(br);
  const okMay = mp.length === mr.length && mp.every((x) => mr.includes(x));
  out.detalle.mayoria = { pred: mp, real: mr, ok: okMay };
  if (okMay) out.mayoria = P.mayoriaAbsoluta || 0;

  out.total = out.circ + out.partidoCirc + out.partidos + out.ganador + out.orden + out.bloques + out.mayoria;
  return out;
}

/** Ordena el ranking: más puntos, menor desviación, porra enviada antes. */
export function compararRanking(a, b) {
  return b.score.total - a.score.total
    || a.score.desempate - b.score.desempate
    || (a.actualizadoMs ?? Infinity) - (b.actualizadoMs ?? Infinity);
}

/** Media de escaños por partido (resto mayor para que sume el total). */
export function porraMedia(listaEscanos, config) {
  const total = escanosTotales(config);
  if (!listaEscanos.length) return {};
  const suma = {};
  for (const e of listaEscanos) {
    const t = totalesNacionales(e, config);
    for (const [k, v] of Object.entries(t)) suma[k] = (suma[k] || 0) + v;
  }
  const medias = Object.entries(suma).map(([k, v]) => ({ k, m: v / listaEscanos.length }));
  const out = {};
  let asignados = 0;
  for (const x of medias) { out[x.k] = Math.floor(x.m); asignados += out[x.k]; }
  const objetivo = Math.min(total, Math.round(medias.reduce((a, x) => a + x.m, 0)));
  medias.sort((a, b) => (b.m - Math.floor(b.m)) - (a.m - Math.floor(a.m)));
  for (let i = 0; asignados < objetivo && i < medias.length; i++) { out[medias[i].k]++; asignados++; }
  return out;
}
