// Fragmentos de HTML compartidos entre páginas.
import { esc, toDate } from './util.js';
import { hemicicloSVG } from './hemiciclo.js';
import { mapaSVG } from './mapa.js';
import {
  totalesNacionales, totalesBloques, ordenFuerzas, resumenPorra, escanosTotales, puntuar, puntosTramo,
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
    : '<span class="muted">Sin escaños asignados todavía</span>';

  const segs = config.bloques.map((b) => {
    const w = (bl[b.id] / N) * 100;
    return w > 0 ? `<span style="width:${w}%;background:${esc(b.color)}" title="${esc(b.nombre)}: ${bl[b.id]}"></span>` : '';
  }).join('');
  const leyenda = config.bloques.map((b) => `<span class="ley"><i style="background:${esc(b.color)}"></i>${esc(b.nombre)} <b>${bl[b.id]}</b>${bl[b.id] >= may ? ' <em>mayoría</em>' : ''}</span>`).join('');

  let prog = '';
  if (progreso && escanos) {
    const r = resumenPorra(escanos, config);
    prog = `<div class="progreso"><div class="barra"><span style="width:${(r.completas / r.total) * 100}%"></span></div>
      <span>${r.completas}/${r.total} circunscripciones completas · ${r.asignados}/${r.escanosTotales} escaños</span></div>`;
  }

  return `<div class="resumen">
    ${titulo ? `<h3>${titulo}</h3>` : ''}
    ${hemicicloSVG(tot, config)}
    <div class="chips">${chips}</div>
    <div class="bloques-bar" aria-hidden="true">${segs}<i class="marca-may" style="left:${(may / N) * 100}%"></i></div>
    <div class="bloques-ley">${leyenda}</div>
    ${prog}
    ${mapa && escanos ? `<div class="mapa-wrap">${mapaSVG(escanos, config, { aciertos })}<p class="mapa-ayuda">Pulsa una provincia para abrirla</p></div>` : ''}
  </div>`;
}

const tramosTxt = (tramos) => [...tramos].sort((a, b) => a.hasta - b.hasta)
  .map((t) => (t.hasta === 0 ? `exacto <b>${t.puntos}</b>` : `a ±${t.hasta}: <b>${t.puntos}</b>`)).join(' · ');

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
  const filas = [
    ['Circunscripción exacta',
      pc.porEscano ? `Aciertas el reparto completo de una circunscripción. Vale ${pc.porEscano === 1 ? 'tantos puntos como escaños' : `${pc.porEscano} por escaño`}${pc.base ? ` + ${pc.base}` : ''}: lo difícil vale más.` : 'Aciertas el reparto completo de una circunscripción.',
      'Soria: dices 1 PP · 1 PSOE y sale eso.<br>Madrid: aciertas los 38 escaños.',
      `${pts(circ(2))} Soria<br>${pts(circ(38))} Madrid`],
    ['Partido en una circunscripción',
      `Por cada partido al que le aciertas los escaños exactos en una circunscripción (solo partidos que sacan escaño).`,
      'Álava: dices 1 PSOE · 1 PP · 1 Bildu · 1 PNV y sale 2 PSOE · 1 PP · 1 Bildu.',
      `${pts(2 * P.partidoCirc)} (PP y Bildu)<br><span class="muted">Si hubiera salido exacto: ${4 * P.partidoCirc} + ${circ(4)}</span>`],
    ['Escaños por partido',
      `Total de cada partido en el Congreso: ${tramosTxt(P.partido)}.`,
      'El PP saca 137: dices 137 / 136 / 139 / 141.',
      `${pts(tp(0))} / ${pts(tp(1))} / ${pts(tp(2))} / ${pts(tp(4))}`],
    ['Ganador', 'Aciertas el partido con más escaños.', 'Dices que gana el PP y gana el PP.', pts(P.ganador)],
    ['Orden de las fuerzas',
      `${P.orden.puntos} por cada una de las ${P.orden.posiciones} primeras posiciones acertadas, +${P.orden.pleno} si aciertas todas. Si dos partidos empatan en escaños, vale cualquiera.`,
      `Aciertas del 1º al 4º pero cruzas el 5º y el 6º.`,
      `${pts(4 * P.orden.puntos)}<br><span class="muted">Todas: ${maxOrden}</span>`],
    ['Bloques',
      `Escaños de ${puntuables.map((b) => esc(b.nombre)).join(' y ') || 'cada bloque'}: ${tramosTxt(P.bloques)}.`,
      'La derecha saca 180: dices 180 / 178 / 176 / 172.',
      `${pts(tb(0))} / ${pts(tb(2))} / ${pts(tb(4))} / ${pts(tb(8))}`],
    ['Mayoría absoluta',
      `Aciertas si ${puntuables.map((b) => esc(b.nombre)).join(' o ') || 'algún bloque'} llega a ${may} escaños (o que ninguno llega).`,
      `Dices que la derecha llega a ${may} y llega.`,
      pts(P.mayoriaAbsoluta)],
  ];
  const bloquesTxt = config.bloques.map((b) => {
    const ps = config.partidos.filter((p) => p.bloque === b.id).map((p) => esc(p.siglas)).join(', ');
    return `<li><b style="color:${esc(b.color)}">${esc(b.nombre)}</b>${b.puntua ? '' : ' (no puntúa)'}: ${ps || '—'}</li>`;
  }).join('');
  return `
    <div class="scroll-x"><table class="tabla tabla-reglas">
      <thead><tr><th>Categoría</th><th>Cómo se puntúa</th><th>Ejemplo</th><th>Puntos</th></tr></thead>
      <tbody>${filas.map(([c, como, ej, p]) => `<tr><td><b>${c}</b></td><td>${como}</td><td class="ejemplo">${ej}</td><td class="col-pts">${p}</td></tr>`).join('')}</tbody>
    </table></div>
    <p><b>Desempate</b>: gana quien tenga menor desviación total (la suma de las diferencias en escaños de cada partido); si persiste, quien guardó su porra antes.</p>
    <p class="muted">Mientras dura el escrutinio el ranking es provisional: solo puntúan las circunscripciones con todos sus escaños asignados. Los ejemplos son inventados.</p>
    <h3>Bloques</h3><ul class="reglas">${bloquesTxt}</ul>`;
}

/** Datos de una fila de ranking a partir de una porra. */
export function filaRanking(p, resEsc, cfg) {
  const tot = totalesNacionales(p.escanos, cfg);
  return {
    id: p.id || p.uid,
    nombre: p.nombre,
    score: puntuar(p.escanos, resEsc, cfg),
    incompleta: !resumenPorra(p.escanos, cfg).completa,
    top: ordenFuerzas(tot, cfg).slice(0, 3).map((id) => ({ p: id, n: tot[id] })),
    actualizadoMs: toDate(p.actualizado)?.getTime() ?? null,
  };
}

/** Tabla de ranking (filas ya ordenadas). */
export function htmlTablaRanking(filas, cfg, {
  titulo = 'Ranking', conPuntos = true, provisional = false, uidPropio = null, nota = '',
} = {}) {
  const pm = mapaPartidos(cfg);
  if (!filas.length) return `<h1>${titulo}</h1><p class="muted">Todavía no hay porras.</p>`;
  let pos = 0;
  const igual = (a, b) => a.score.total === b.score.total && a.score.desempate === b.score.desempate;
  const html = filas.map((f, i) => {
    if (i === 0 || !igual(filas[i - 1], f)) pos = i + 1;
    const s = f.score;
    const c = (v) => `<td class="opc">${conPuntos ? v : ''}</td>`;
    return `<tr class="${f.id === uidPropio ? 'propia' : ''}" data-href="#/porra/${encodeURIComponent(f.id)}">
      <td class="pos">${pos}</td>
      <td><a href="#/porra/${encodeURIComponent(f.id)}">${esc(f.nombre)}</a>${f.incompleta ? ' <span class="tag warn">incompleta</span>' : ''}
        <div class="mini-chips">${(f.top || []).map((t) => chipPartido(pm[t.p], t.n)).join('')}</div></td>
      <td class="total">${conPuntos ? s.total : '—'}</td>
      ${c(s.circ)}${c(s.partidoCirc)}${c(s.partidos)}${c(s.ganador)}${c(s.orden)}${c(s.bloques)}${c(s.mayoria)}${c(s.desempate)}
    </tr>`;
  }).join('');
  return `
    <h1>${titulo} ${provisional ? '<span class="tag">provisional</span>' : ''}</h1>
    <p class="muted">${filas.length} participantes.${conPuntos ? '' : ' Las puntuaciones aparecerán cuando lleguen resultados.'} ${nota}</p>
    <div class="scroll-x"><table class="tabla ranking">
      <thead><tr><th>#</th><th>Nombre</th><th>Pts</th><th class="opc" title="Circunscripciones exactas">Circ.</th><th class="opc" title="Partidos acertados por circunscripción">P×C</th><th class="opc">Partidos</th><th class="opc">Ganador</th><th class="opc">Orden</th><th class="opc">Bloques</th><th class="opc" title="Mayoría absoluta">May.</th><th class="opc" title="Desviación total en escaños (desempate)">Desv.</th></tr></thead>
      <tbody>${html}</tbody>
    </table></div>`;
}

function mayoriaTxt(m, bm) {
  if (!m) return '';
  const n = (ids) => (ids.length ? ids.map((id) => bm[id]?.nombre || id).join(', ') : 'nadie');
  return `${m.ok ? 'acertada' : 'fallada'} · real: ${n(m.real)}`;
}

export function htmlDesglose(score, config) {
  if (!score || !score.escrutadas) {
    return '<div class="card muted">Aún no hay resultados para puntuar.</div>';
  }
  const pm = mapaPartidos(config);
  const bm = Object.fromEntries(config.bloques.map((b) => [b.id, b]));
  const cards = [
    ['Total', score.total, ''],
    ['Circunscripciones', score.circ, `${score.circAciertos}/${score.escrutadas} exactas`],
    ['Partido × circ.', score.partidoCirc, `${score.partidoCircAciertos} aciertos`],
    ['Partidos', score.partidos, `desviación ${score.desempate}`],
    ['Ganador', score.ganador, score.detalle.ganador?.acierto ? 'acertado' : 'fallado'],
    ['Orden', score.orden, `${score.detalle.orden.filter((o) => o.ok).length}/${score.detalle.orden.length}`],
    ['Bloques', score.bloques, ''],
    ['Mayoría', score.mayoria, mayoriaTxt(score.detalle.mayoria, bm)],
  ].map(([t, v, s], i) => `<div class="stat ${i === 0 ? 'principal' : ''}"><span>${t}</span><b>${v}</b><small>${s}</small></div>`).join('');

  const filasP = score.detalle.partidos.map((d) => `<tr><td>${chipPartido(pm[d.id])}</td><td>${d.pred}</td><td>${d.real}</td><td>${d.diff}</td><td class="${d.pts ? 'ok' : ''}">${d.pts}</td></tr>`).join('');
  const filasO = score.detalle.orden.map((o) => `<tr><td>${o.pos}º</td><td>${o.pred ? chipPartido(pm[o.pred]) : '—'}</td><td>${chipPartido(pm[o.real])}</td><td class="${o.ok ? 'ok' : 'ko'}">${o.ok ? '✓' : '✗'}</td></tr>`).join('');
  const filasB = score.detalle.bloques.map((d) => `<tr><td>${esc(bm[d.id]?.nombre)}</td><td>${d.pred}</td><td>${d.real}</td><td>${d.diff}</td><td class="${d.pts ? 'ok' : ''}">${d.pts}</td></tr>`).join('');

  return `<div class="stats">${cards}</div>
    <div class="desglose">
      <details open><summary>Escaños por partido</summary>
        <table class="tabla"><thead><tr><th>Partido</th><th>Porra</th><th>Real</th><th>Dif.</th><th>Pts</th></tr></thead><tbody>${filasP}</tbody></table></details>
      <details open><summary>Orden de las fuerzas</summary>
        <table class="tabla"><thead><tr><th>Pos.</th><th>Porra</th><th>Real</th><th></th></tr></thead><tbody>${filasO}</tbody></table></details>
      <details open><summary>Bloques</summary>
        <table class="tabla"><thead><tr><th>Bloque</th><th>Porra</th><th>Real</th><th>Dif.</th><th>Pts</th></tr></thead><tbody>${filasB}</tbody></table></details>
    </div>`;
}
