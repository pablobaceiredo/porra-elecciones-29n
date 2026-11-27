// Editor de escaños por circunscripción. Se usa para las porras y para los resultados oficiales.
import {
  partidosEnCirc, estadoCirc, igualReparto, dhondt, etiquetaPartido,
} from './scoring.js';
import { esc, normalizar, toast } from './util.js';
import { t, nombreCcaa } from './i18n.js';

/**
 * @param {HTMLElement} root
 * @param {object} opts
 *   config, escanos (se modifica en el sitio), readOnly, comparar (escaños reales), onChange
 */
export function crearEditor(root, opts) {
  const {
    config, readOnly = false, onChange = () => {},
  } = opts;
  let { escanos, comparar = null } = opts;
  const circs = config.circunscripciones;
  const cmap = Object.fromEntries(circs.map((c) => [c.id, c]));
  const pmap = Object.fromEntries(config.partidos.map((p) => [p.id, p]));
  const ccaas = [...new Set(circs.map((c) => c.ccaa))];
  const filtro = { q: '', incompletas: false };

  const val = (cid, pid) => Number(escanos[cid]?.[pid]) || 0;
  function setVal(cid, pid, n) {
    if (!escanos[cid]) escanos[cid] = {};
    if (n > 0) escanos[cid][pid] = n; else delete escanos[cid][pid];
    if (!Object.keys(escanos[cid]).length) delete escanos[cid];
  }
  const realCompleta = (cid) => !!comparar && estadoCirc(comparar[cid], cmap[cid]).completa;

  function htmlCirc(c) {
    const filas = partidosEnCirc(config, c).map((p) => {
      const v = val(c.id, p.id);
      const et = etiquetaPartido(p, c);
      let cmp = '';
      if (realCompleta(c.id)) {
        const real = Number(comparar[c.id]?.[p.id]) || 0;
        cmp = `<span class="real ${real === v ? 'ok' : 'ko'}" title="${t('ed.real')}"><small>${t('ed.realCorto')}</small> ${real}</span>`;
      }
      const ctrl = readOnly
        ? `<span class="nro">${v}</span>`
        : `<input class="pct" type="number" min="0" max="100" step="0.1" placeholder="%" aria-label="${esc(t('ed.pctDe', { p: et.siglas }))}">
           <div class="stepper">
             <button type="button" class="menos" aria-label="${esc(t('ed.quitar', { p: et.siglas }))}">−</button>
             <input class="n" type="number" min="0" max="${c.escanos}" value="${v}" inputmode="numeric" aria-label="${esc(t('ed.escDe', { p: et.siglas, c: c.nombre }))}">
             <button type="button" class="mas" aria-label="${esc(t('ed.anadir', { p: et.siglas }))}">+</button>
           </div>`;
      return `<div class="prow ${v ? 'con' : ''}" data-p="${esc(p.id)}">
        <span class="dot" style="--c:${esc(p.color)}"></span>
        <span class="sig">${esc(et.siglas)}</span>
        <span class="pname" title="${esc(et.nombre)}">${esc(et.nombre)}${et.alias ? ` <em class="suma">→ ${esc(p.siglas)}</em>` : ''}</span>
        ${ctrl}${cmp}
      </div>`;
    }).join('');
    const acciones = readOnly ? '' : `
      <div class="circ-actions">
        <button type="button" class="btn-link toggle-pct">${t('ed.calcPct')}</button>
        <button type="button" class="btn-link aplicar-pct">${t('ed.aplicar')}</button>
        <button type="button" class="btn-link vaciar">${t('ed.vaciar')}</button>
        <button type="button" class="btn-link siguiente">${t('ed.siguiente')}</button>
      </div>
      <p class="pct-help">${t('ed.pctHelp', { u: config.umbral })}</p>`;
    return `<details class="circ" data-c="${esc(c.id)}">
      <summary>
        <span class="cname">${esc(c.nombre)}</span>
        <span class="minibar"></span>
        <span class="cmp-icon"></span>
        <span class="badge"></span>
      </summary>
      <div class="circ-body">${filas}${acciones}</div>
    </details>`;
  }

  function render() {
    const abiertas = new Set([...root.querySelectorAll('details.circ[open]')].map((d) => d.dataset.c));
    root.innerHTML = `
      <div class="editor-tools">
        <input type="search" class="buscar" placeholder="${esc(t('ed.buscar'))}" value="${esc(filtro.q)}" aria-label="${esc(t('ed.buscar'))}">
        ${readOnly && !comparar ? '' : `<label class="check"><input type="checkbox" class="solo-inc" ${filtro.incompletas ? 'checked' : ''}> ${readOnly ? t('ed.soloFalladas') : t('ed.soloInc')}</label>`}
        <button type="button" class="btn-link abrir-todas">${t('ed.abrir')}</button>
        <button type="button" class="btn-link cerrar-todas">${t('ed.cerrar')}</button>
      </div>
      <div class="circs">
        ${ccaas.map((cc) => `<section class="ccaa" data-ccaa="${esc(cc)}"><h3>${esc(nombreCcaa(cc))}</h3>
          ${circs.filter((c) => c.ccaa === cc).map(htmlCirc).join('')}</section>`).join('')}
      </div>`;
    for (const c of circs) {
      actualizar(c.id);
      if (abiertas.has(c.id)) root.querySelector(`details[data-c="${c.id}"]`).open = true;
    }
    aplicarFiltro();
  }

  function actualizar(cid) {
    const c = cmap[cid];
    const det = root.querySelector(`details[data-c="${cid}"]`);
    if (!det) return;
    const st = estadoCirc(escanos[cid], c);
    det.classList.toggle('completa', st.completa);
    det.classList.toggle('exceso', st.exceso);
    det.classList.toggle('vacia', st.suma === 0);
    det.querySelector('.badge').textContent = `${st.suma}/${c.escanos}`;
    det.querySelector('.minibar').innerHTML = Object.entries(escanos[cid] || {})
      .sort((a, b) => b[1] - a[1])
      .map(([pid, n]) => `<span style="flex:${n};background:${esc(pmap[pid]?.color || '#888')}" title="${esc(pmap[pid] ? etiquetaPartido(pmap[pid], c).siglas : pid)} ${n}"></span>`)
      .join('') + (st.suma < c.escanos ? `<span class="hueco" style="flex:${c.escanos - st.suma}"></span>` : '');
    const icon = det.querySelector('.cmp-icon');
    if (realCompleta(cid)) {
      const ok = igualReparto(escanos[cid], comparar[cid]);
      det.classList.toggle('acierto', ok);
      det.classList.toggle('fallo', !ok);
      icon.textContent = ok ? '✓' : '✗';
    } else {
      icon.textContent = '';
      det.classList.remove('acierto', 'fallo');
    }
    if (!readOnly) {
      det.querySelectorAll('.prow').forEach((row) => {
        const v = val(cid, row.dataset.p);
        row.classList.toggle('con', v > 0);
        row.querySelector('.mas').disabled = st.suma >= c.escanos;
        row.querySelector('.menos').disabled = v <= 0;
      });
    }
  }

  function visible(det) {
    const c = cmap[det.dataset.c];
    if (filtro.q && !normalizar(c.nombre).includes(normalizar(filtro.q)) && !normalizar(c.ccaa).includes(normalizar(filtro.q)) && !normalizar(nombreCcaa(c.ccaa)).includes(normalizar(filtro.q))) return false;
    if (filtro.incompletas) {
      if (readOnly) return det.classList.contains('fallo');
      return !det.classList.contains('completa');
    }
    return true;
  }

  function aplicarFiltro() {
    root.querySelectorAll('section.ccaa').forEach((sec) => {
      let alguna = false;
      sec.querySelectorAll('details.circ').forEach((d) => {
        const v = visible(d);
        d.hidden = !v;
        alguna ||= v;
      });
      sec.hidden = !alguna;
    });
  }

  function cambio(cid) {
    actualizar(cid);
    onChange(cid);
  }

  function siguienteIncompleta(desde) {
    const ids = circs.map((c) => c.id);
    const start = desde ? ids.indexOf(desde) + 1 : 0;
    for (let k = 0; k < ids.length; k++) {
      const id = ids[(start + k) % ids.length];
      if (!estadoCirc(escanos[id], cmap[id]).completa) {
        const det = root.querySelector(`details[data-c="${id}"]`);
        if (desde) root.querySelector(`details[data-c="${desde}"]`).open = false;
        det.hidden = false;
        det.closest('section').hidden = false;
        det.open = true;
        det.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    toast(t('ed.todasCompletas'), 'ok');
  }

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.matches('.abrir-todas, .cerrar-todas')) {
      const abrir = btn.matches('.abrir-todas');
      root.querySelectorAll('details.circ').forEach((d) => { if (!d.hidden) d.open = abrir; });
      return;
    }
    if (readOnly) return;
    const det = btn.closest('details.circ');
    if (!det) return;
    const cid = det.dataset.c;
    const c = cmap[cid];
    if (btn.matches('.mas, .menos')) {
      const row = btn.closest('.prow');
      const pid = row.dataset.p;
      const st = estadoCirc(escanos[cid], c);
      let n = val(cid, pid) + (btn.matches('.mas') ? 1 : -1);
      if (btn.matches('.mas') && st.suma >= c.escanos) return;
      n = Math.max(0, Math.min(c.escanos, n));
      setVal(cid, pid, n);
      row.querySelector('.n').value = n;
      cambio(cid);
    } else if (btn.matches('.toggle-pct')) {
      det.classList.toggle('modo-pct');
      if (det.classList.contains('modo-pct')) det.querySelector('.pct')?.focus();
    } else if (btn.matches('.aplicar-pct')) {
      det.classList.add('modo-pct');
      const votos = {};
      det.querySelectorAll('.prow').forEach((row) => {
        const v = parseFloat(row.querySelector('.pct').value.replace(',', '.'));
        if (v > 0) votos[row.dataset.p] = v;
      });
      if (!Object.keys(votos).length) { toast(t('ed.escribePct')); return; }
      const res = dhondt(votos, c.escanos, config.umbral);
      delete escanos[cid];
      for (const [pid, n] of Object.entries(res)) setVal(cid, pid, n);
      det.querySelectorAll('.prow').forEach((row) => { row.querySelector('.n').value = val(cid, row.dataset.p); });
      cambio(cid);
    } else if (btn.matches('.vaciar')) {
      delete escanos[cid];
      det.querySelectorAll('.n').forEach((i) => { i.value = 0; });
      cambio(cid);
    } else if (btn.matches('.siguiente')) {
      siguienteIncompleta(cid);
    }
  });

  root.addEventListener('input', (e) => {
    const el = e.target;
    if (el.matches('.buscar')) { filtro.q = el.value; aplicarFiltro(); return; }
    if (el.matches('.n') && !readOnly) {
      const cid = el.closest('details.circ').dataset.c;
      const pid = el.closest('.prow').dataset.p;
      const n = Math.max(0, Math.min(cmap[cid].escanos, Math.round(Number(el.value) || 0)));
      setVal(cid, pid, n);
      cambio(cid);
    }
  });

  root.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('.solo-inc')) { filtro.incompletas = el.checked; aplicarFiltro(); return; }
    if (el.matches('.n') && !readOnly) {
      const cid = el.closest('details.circ').dataset.c;
      el.value = val(cid, el.closest('.prow').dataset.p);
    }
  });

  render();

  return {
    refrescar(nuevas = {}) {
      if ('escanos' in nuevas) escanos = nuevas.escanos;
      if ('comparar' in nuevas) comparar = nuevas.comparar;
      render();
    },
    siguienteIncompleta: () => siguienteIncompleta(null),
    /** Abre una circunscripción (p. ej. al pulsar en el mapa) y la muestra. */
    abrir(cid) {
      const det = root.querySelector(`details[data-c="${cid}"]`);
      if (!det) return;
      det.hidden = false;
      det.closest('section').hidden = false;
      det.open = true;
      det.scrollIntoView({ behavior: 'smooth', block: 'center' });
      det.classList.add('resaltada');
      setTimeout(() => det.classList.remove('resaltada'), 1200);
    },
  };
}
