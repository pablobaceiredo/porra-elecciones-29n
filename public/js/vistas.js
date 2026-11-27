// Fragmentos de HTML compartidos entre páginas.
import { esc, toDate, fmtCorto } from './util.js';
import { t, nombreBloque } from './i18n.js';
import { hemicicloSVG } from './hemiciclo.js';
import { mapaSVG } from './mapa.js';
import {
  totalesNacionales, totalesBloques, ordenFuerzas, resumenPorra, escanosTotales, puntuar, puntosTramo,
  totalesReales, circsEscrutadas, hayResultados, compararRanking,
} from './scoring.js';

export const mapaPartidos = (config) => Object.fromEntries(config.partidos.map((p) => [p.id, p]));

export function chipPartido(p, n, extra = '') {
  return `<span class="chip" style="--c:${esc(p?.color || '#888')}"><b>${esc(p?.siglas || '?')}</b>${n !== undefined ? ` ${n}` : ''}${extra}</span>`;
}

/** Hemiciclo + escaños por partido + bloques. Acepta escaños por circunscripción o totales ya calculados. */
export function htmlResumen(escanos, config, {
  totales, titulo, progreso = true, mapa = true, aciertos = null,
} = {}) {
  const tot = totales || totalesNacionales(escanos, config);
  const pm = mapaPartidos(config);
  const orden = ordenFuerzas(tot, config);
  const N = escanosTotales(config);
  const bl = totalesBloques(tot, config);
  const may = config.mayoria;

  const chips = orden.length
    ? orden.map((id) => chipPartido(pm[id], tot[id])).join('')
    : `<span class="muted">${t('res.sinEscanos')}</span>`;

  const segs = config.bloques.map((b) => {
    const w = (bl[b.id] / N) * 100;
    return w > 0 ? `<span style="width:${w}%;background:${esc(b.color)}" title="${esc(nombreBloque(b))}: ${bl[b.id]}"></span>` : '';
  }).join('');
  const leyenda = config.bloques.map((b) => `<span class="ley"><i style="background:${esc(b.color)}"></i>${esc(nombreBloque(b))} <b>${bl[b.id]}</b>${bl[b.id] >= may ? ` <em>${t('res.mayoria')}</em>` : ''}</span>`).join('');

  let prog = '';
  if (progreso && escanos) {
    const r = resumenPorra(escanos, config);
    prog = `<div class="progreso"><div class="barra"><span style="width:${(r.completas / r.total) * 100}%"></span></div>
      <span>${t('res.progreso', { c: r.completas, t: r.total, a: r.asignados, e: r.escanosTotales })}</span></div>`;
  }

  return `<div class="resumen">
    ${titulo ? `<h3>${titulo}</h3>` : ''}
    ${hemicicloSVG(tot, config)}
    <div class="chips">${chips}</div>
    <div class="bloques-bar" aria-hidden="true">${segs}<i class="marca-may" style="left:${(may / N) * 100}%"></i></div>
    <div class="bloques-ley">${leyenda}</div>
    ${prog}
    ${mapa && escanos ? `<div class="mapa-wrap">${mapaSVG(escanos, config, { aciertos })}<p class="mapa-ayuda">${t('res.mapaAyuda')}</p></div>` : ''}
  </div>`;
}

const tramosTxt = (tramos) => [...tramos].sort((a, b) => a.hasta - b.hasta)
  .map((x) => (x.hasta === 0 ? t('r.exacto', { p: x.puntos }) : t('r.a', { d: x.hasta, p: x.puntos }))).join(' · ');

const pts = (n) => `<b class="pts">${n > 0 ? '+' : ''}${n}</b>`;

/** Tabla de puntuación con ejemplos, generada a partir de la configuración. */
export function htmlReglas(config) {
  const P = config.puntuacion;
  const pc = P.circunscripcion;
  const circ = (e) => (pc.base || 0) + (pc.porEscano || 0) * e;
  const puntuables = config.bloques.filter((b) => b.puntua);
  const may = config.mayoria;
  const tp = (d) => puntosTramo(P.partido, d);
  const tb = (d) => puntosTramo(P.bloques, d);
  const maxOrden = P.orden.posiciones * P.orden.puntos + (P.orden.pleno || 0);
  const nb = puntuables.map((b) => esc(nombreBloque(b)));
  const filas = [
    [t('r.circ.t'),
      // eslint-disable-next-line no-nested-ternary
      pc.porEscano === 1 && !pc.base ? t('r.circ.c1') : (pc.porEscano ? t('r.circ.cGen', { base: pc.base || 0, n: pc.porEscano }) : t('r.circ.c0')),
      t('r.circ.e'),
      `${pts(circ(2))} Soria<br>${pts(circ(38))} Madrid`],
    [t('r.pc.t'), t('r.pc.c'), t('r.pc.e'),
      t('r.pc.p', { a: pts(2 * P.partidoCirc), b: 4 * P.partidoCirc, c: circ(4) })],
    [t('r.par.t'), t('r.par.c', { tramos: tramosTxt(P.partido) }), t('r.par.e'),
      `${pts(tp(0))} / ${pts(tp(1))} / ${pts(tp(2))} / ${pts(tp(4))}`],
    [t('r.gan.t'), t('r.gan.c'), t('r.gan.e'), pts(P.ganador)],
    [t('r.ord.t'), t('r.ord.c', { p: P.orden.puntos, n: P.orden.posiciones, pleno: P.orden.pleno }), t('r.ord.e'),
      `${pts(4 * P.orden.puntos)}<br><span class="muted">${t('r.ord.todas', { n: maxOrden })}</span>`],
    [t('r.blo.t'), t('r.blo.c', { bloques: nb.join(t('r.y')), tramos: tramosTxt(P.bloques) }), t('r.blo.e'),
      `${pts(tb(0))} / ${pts(tb(2))} / ${pts(tb(4))} / ${pts(tb(8))}`],
    [t('r.may.t'), t('r.may.c', { bloques: nb.join(t('r.o')), n: may }), t('r.may.e', { n: may }), pts(P.mayoriaAbsoluta)],
  ];
  const bloquesTxt = config.bloques.map((b) => {
    const ps = config.partidos.filter((p) => p.bloque === b.id).map((p) => esc(p.siglas)).join(', ');
    return `<li><b style="color:${esc(b.color)}">${esc(nombreBloque(b))}</b>${b.puntua ? '' : t('r.noPuntua')}: ${ps || '—'}</li>`;
  }).join('');
  return `
    <div class="scroll-x"><table class="tabla tabla-reglas">
      <thead><tr><th>${t('r.cat')}</th><th>${t('r.como')}</th><th>${t('r.ejemplo')}</th><th>${t('r.puntos')}</th></tr></thead>
      <tbody>${filas.map(([c, como, ej, p]) => `<tr><td><b>${c}</b></td><td>${como}</td><td class="ejemplo">${ej}</td><td class="col-pts">${p}</td></tr>`).join('')}</tbody>
    </table></div>
    <p>${t('r.desempate')}</p>
    <p class="muted">${t('r.provisional')}</p>
    <h3>${t('r.bloques')}</h3><ul class="reglas">${bloquesTxt}</ul>`;
}

/** Datos de una fila de ranking a partir de una porra. */
export function filaRanking(p, res, cfg) {
  const tot = totalesNacionales(p.escanos, cfg);
  return {
    id: p.id || p.uid,
    nombre: p.nombre,
    score: puntuar(p.escanos, res, cfg),
    incompleta: !resumenPorra(p.escanos, cfg).completa,
    top: ordenFuerzas(tot, cfg).slice(0, 3).map((id) => ({ p: id, n: tot[id] })),
    actualizadoMs: toDate(p.actualizado)?.getTime() ?? null,
  };
}

/**
 * Ranking ordenado de unas porras. Si los resultados traen una «foto» anterior (res.previo, la de la
 * última actualización nacional), cada fila lleva `cambio`: puestos ganados (+) o perdidos (−) desde entonces.
 */
export function ranking(porras, res, cfg) {
  const filas = porras.map((p) => filaRanking(p, res, cfg)).sort(compararRanking);
  if (res?.previo && hayResultados(res.previo, cfg)) {
    const antes = porras.map((p) => filaRanking(p, res.previo, cfg)).sort(compararRanking);
    const pos = new Map(antes.map((f, i) => [f.id, i]));
    filas.forEach((f, i) => { if (pos.has(f.id)) f.cambio = pos.get(f.id) - i; });
  }
  return filas;
}

/** Bloque «resultado real»: hemiciclo con los totales (definitivos o del avance) y mapa con las circunscripciones cerradas. */
export function htmlResultadoReal(res, cfg) {
  const escRes = res?.escanos || {};
  const n = circsEscrutadas(escRes, cfg).length;
  const tot = totalesReales(res, cfg);
  if (!n && !tot) return `<h3>${t('res.titulo')}</h3><p class="muted">${t('res.esperando')}</p>`;
  const N = cfg.circunscripciones.length;
  const titulo = n === N || res?.definitivo ? t('res.definitivo')
    : (tot ? t('res.provisionalNac', { hora: esc(fmtCorto(res.actualizadoNacional || res.actualizado)).slice(-5), n, total: N }) : t('res.provisional', { n, total: N }));
  return htmlResumen(escRes, cfg, { totales: tot || undefined, titulo, progreso: false });
}

/** Nota bajo el ranking mientras es provisional. */
export function notaProvisional(res, cfg) {
  const n = circsEscrutadas(res?.escanos, cfg).length;
  const N = cfg.circunscripciones.length;
  if (!hayResultados(res, cfg) || n === N || res?.definitivo) return '';
  return `<span class="nota-prov">${t('rk.notaProv', { n, total: N })}</span>`;
}

/** Tabla de ranking (filas ya ordenadas). */
export function htmlTablaRanking(filas, cfg, {
  titulo = t('rk.titulo'), conPuntos = true, provisional = false, uidPropio = null, nota = '',
} = {}) {
  const pm = mapaPartidos(cfg);
  if (!filas.length) return `<h1>${titulo}</h1><p class="muted">${t('rk.vacia')}</p>`;
  let pos = 0;
  const igual = (a, b) => a.score.total === b.score.total && a.score.desempate === b.score.desempate;
  const html = filas.map((f, i) => {
    if (i === 0 || !igual(filas[i - 1], f)) pos = i + 1;
    const s = f.score;
    const c = (v) => `<td class="opc">${conPuntos ? v : ''}</td>`;
    return `<tr class="${f.id === uidPropio ? 'propia' : ''}" data-href="#/porra/${encodeURIComponent(f.id)}">
      <td class="pos">${pos}${f.cambio ? `<span class="mov ${f.cambio > 0 ? 'sube' : 'baja'}" title="${esc(t('rk.movT'))}">${f.cambio > 0 ? '▲' : '▼'}${Math.abs(f.cambio)}</span>` : ''}</td>
      <td><a href="#/porra/${encodeURIComponent(f.id)}">${esc(f.nombre)}</a>${f.incompleta ? ` <span class="tag warn">${t('rk.incompleta')}</span>` : ''}
        <div class="mini-chips">${(f.top || []).map((x) => chipPartido(pm[x.p], x.n)).join('')}</div></td>
      <td class="total">${conPuntos ? s.total : '—'}</td>
      ${c(s.circ)}${c(s.partidoCirc)}${c(s.partidos)}${c(s.ganador)}${c(s.orden)}${c(s.bloques)}${c(s.mayoria)}${c(s.desempate)}
    </tr>`;
  }).join('');
  return `
    <h1>${titulo} ${provisional ? `<span class="tag">${t('rk.provisional')}</span>` : ''}</h1>
    <p class="muted">${t('rk.participantes', { n: filas.length })}${conPuntos ? '' : t('rk.sinPuntos')} ${nota}</p>
    <div class="scroll-x"><table class="tabla ranking">
      <thead><tr><th>#</th><th>${t('rk.nombre')}</th><th>${t('rk.pts')}</th><th class="opc" title="${t('rk.circT')}">${t('rk.circ')}</th><th class="opc" title="${t('rk.pcT')}">${t('rk.pc')}</th><th class="opc">${t('rk.partidos')}</th><th class="opc">${t('rk.ganador')}</th><th class="opc">${t('rk.orden')}</th><th class="opc">${t('rk.bloques')}</th><th class="opc" title="${t('rk.mayT')}">${t('rk.may')}</th><th class="opc" title="${t('rk.desvT')}">${t('rk.desv')}</th></tr></thead>
      <tbody>${html}</tbody>
    </table></div>`;
}

function mayoriaTxt(m, bm) {
  if (!m) return '';
  const n = (ids) => (ids.length ? ids.map((id) => (bm[id] ? nombreBloque(bm[id]) : id)).join(', ') : t('dg.nadie'));
  return `${m.ok ? t('dg.mayAcertada') : t('dg.mayFallada')} · ${t('dg.real', { x: n(m.real) })}`;
}

export function htmlDesglose(score, config) {
  if (!score || (!score.escrutadas && !score.nacional)) {
    return `<div class="card muted">${t('dg.sinRes')}</div>`;
  }
  const pm = mapaPartidos(config);
  const bm = Object.fromEntries(config.bloques.map((b) => [b.id, b]));
  const cards = [
    [t('dg.total'), score.total, ''],
    [t('dg.circ'), score.circ, t('dg.exactas', { a: score.circAciertos, b: score.escrutadas })],
    [t('dg.pc'), score.partidoCirc, t('dg.aciertos', { n: score.partidoCircAciertos })],
    ...(score.nacional ? [
      [t('dg.partidos'), score.partidos, t('dg.desv', { n: score.desempate })],
      [t('dg.ganador'), score.ganador, score.detalle.ganador?.acierto ? t('dg.acertado') : t('dg.fallado')],
      [t('dg.orden'), score.orden, `${score.detalle.orden.filter((o) => o.ok).length}/${score.detalle.orden.length}`],
      [t('dg.bloques'), score.bloques, ''],
      [t('dg.mayoria'), score.mayoria, mayoriaTxt(score.detalle.mayoria, bm)],
    ] : [[t('dg.partidos'), '—', t('dg.pendiente')]]),
  ].map(([t, v, s], i) => `<div class="stat ${i === 0 ? 'principal' : ''}"><span>${t}</span><b>${v}</b><small>${s}</small></div>`).join('');

  const filasP = score.detalle.partidos.map((d) => `<tr><td>${chipPartido(pm[d.id])}</td><td>${d.pred}</td><td>${d.real}</td><td>${d.diff}</td><td class="${d.pts ? 'ok' : ''}">${d.pts}</td></tr>`).join('');
  const filasO = score.detalle.orden.map((o) => `<tr><td>${o.pos}º</td><td>${o.pred ? chipPartido(pm[o.pred]) : '—'}</td><td>${chipPartido(pm[o.real])}</td><td class="${o.ok ? 'ok' : 'ko'}">${o.ok ? '✓' : '✗'}</td></tr>`).join('');
  const filasB = score.detalle.bloques.map((d) => `<tr><td>${esc(bm[d.id] ? nombreBloque(bm[d.id]) : d.id)}</td><td>${d.pred}</td><td>${d.real}</td><td>${d.diff}</td><td class="${d.pts ? 'ok' : ''}">${d.pts}</td></tr>`).join('');

  return `<div class="stats">${cards}</div>
    <div class="desglose">
      <details open><summary>${t('dg.escPartido')}</summary>
        <table class="tabla"><thead><tr><th>${t('dg.partido')}</th><th>${t('dg.porra')}</th><th>${t('dg.realH')}</th><th>${t('dg.dif')}</th><th>${t('rk.pts')}</th></tr></thead><tbody>${filasP}</tbody></table></details>
      <details open><summary>${t('dg.ordenF')}</summary>
        <table class="tabla"><thead><tr><th>${t('dg.pos')}</th><th>${t('dg.porra')}</th><th>${t('dg.realH')}</th><th></th></tr></thead><tbody>${filasO}</tbody></table></details>
      <details open><summary>${t('dg.bloques')}</summary>
        <table class="tabla"><thead><tr><th>${t('dg.bloque')}</th><th>${t('dg.porra')}</th><th>${t('dg.realH')}</th><th>${t('dg.dif')}</th><th>${t('rk.pts')}</th></tr></thead><tbody>${filasB}</tbody></table></details>
    </div>`;
}
