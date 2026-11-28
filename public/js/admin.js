import {
  db, doc, getDoc, getDocs, setDoc, deleteDoc, updateDoc, collection, onSnapshot, serverTimestamp, Timestamp,
  deleteField, arrayUnion, query, where,
} from './firebase.js';
import { DEFAULT_CONFIG } from './defaults.js';
import {
  resumenPorra, limpiarEscanos, escanosTotales, porraMedia, circsEscrutadas, hayResultados, sumaNacional,
} from './scoring.js';
import { crearEditor } from './editor.js';
import { htmlResumen, ranking } from './vistas.js';
import {
  esc, toast, fmtCorto, fmtFecha, toDate, madridLocalToDate, dateToMadridLocal, descargarJSON, normalizar,
} from './util.js';
import { mensajeError, conectarMapa, entrarGoogle } from './app.js';

const TABS = [
  ['', 'Porras'],
  ['grupos', 'Grupos'],
  ['visitas', 'Visitas'],
  ['resultados', 'Resultados'],
  ['config', 'Configuración'],
  ['backup', 'Copia de seguridad'],
];

export async function paginaAdmin(main, rest, ctx) {
  const { state } = ctx;
  if (!state.user || state.user.isAnonymous) {
    main.innerHTML = '<div class="card"><h1>Administración</h1><p>Inicia sesión con tu cuenta de Google de administrador.</p><button class="btn primary" id="btn-l">Entrar con Google</button></div>';
    main.querySelector('#btn-l').onclick = entrarGoogle;
    return;
  }
  if (!state.isAdmin) {
    main.innerHTML = '<div class="card error">No tienes acceso a la administración.</div>';
    return;
  }
  const tab = rest[0] || '';
  main.innerHTML = `
    <div class="admin">
      <nav class="tabs">${TABS.map(([id, t]) => `<a href="#admin${id ? `/${id}` : ''}" class="${tab === id ? 'activo' : ''}">${t}</a>`).join('')}</nav>
      ${state.configExiste ? '' : `<div class="card aviso"><b>La configuración no está publicada.</b> Hasta que no la publiques nadie puede guardar porras.
        <button class="btn primary" id="btn-init">Publicar configuración por defecto</button>
        <span class="muted">(o ajústala antes en <a href="#admin/config">Configuración</a>)</span></div>`}
      <div id="admin-body"></div>
    </div>`;
  main.querySelector('#btn-init')?.addEventListener('click', async () => {
    try {
      await guardarConfig(DEFAULT_CONFIG);
      toast('Configuración publicada', 'ok');
      setTimeout(() => window.dispatchEvent(new HashChangeEvent('hashchange')), 300);
    } catch (e) { toast(mensajeError(e), 'error'); }
  });
  const body = main.querySelector('#admin-body');
  if (tab === 'grupos') return tabGrupos(body, ctx);
  if (tab === 'visitas') return tabVisitas(body, ctx);
  if (tab === 'resultados') return tabResultados(body, ctx);
  if (tab === 'config') return tabConfig(body, ctx);
  if (tab === 'backup') return tabBackup(body, ctx);
  if (tab === 'editar' && rest[1]) return tabEditar(body, decodeURIComponent(rest[1]), ctx);
  return tabPorras(body, ctx);
}

// ---------- Porras ----------

function tabPorras(body, { state, onCleanup, vivo }) {
  let preds = [];
  let bloqueados = [];
  let grupos = [];
  let q = '';
  let filtroGrupo = 'todos';
  body.innerHTML = `<div class="card">
    <div class="fila-tools"><h2>Porras <span id="n-porras" class="muted"></span></h2>
      <div class="fila-botones">
        <select id="filtro-grupo" aria-label="Filtrar por grupo"></select>
        <input type="search" id="buscar" placeholder="Buscar nombre…">
      </div></div>
    <div class="scroll-x" id="tabla-porras"></div>
  </div>
  <div class="card"><h2>Bloqueados</h2><div id="tabla-bloq"></div>
    <p class="muted">Un usuario bloqueado no puede crear ni modificar su porra (su porra actual, si existe, se mantiene: elimínala si quieres sacarla del ranking).</p>
  </div>`;
  const cfg = state.config;

  function pintar() {
    if (!vivo()) return;
    const bset = new Set(bloqueados.map((b) => b.id));
    const gruposDe = (uid) => grupos.filter((g) => g.miembros?.[uid]);
    const fg = body.querySelector('#filtro-grupo');
    fg.innerHTML = `<option value="todos">Todos los grupos</option>${grupos.map((g) => `<option value="${esc(g.id)}">${esc(g.nombre)} (${Object.keys(g.miembros || {}).length})</option>`).join('')}<option value="sin">Sin grupo (${preds.filter((p) => !gruposDe(p.id).length).length})</option>`;
    fg.value = filtroGrupo;
    const anadir = (uid) => `<select class="sel-anadir" aria-label="Añadir a un grupo"><option value="">＋ Añadir a…</option>${grupos.filter((g) => !g.miembros?.[uid]).map((g) => `<option value="${esc(g.id)}">${esc(g.nombre)}</option>`).join('')}</select>`;
    const lista = preds
      .filter((p) => filtroGrupo === 'todos' || (filtroGrupo === 'sin' ? !gruposDe(p.id).length : grupos.find((g) => g.id === filtroGrupo)?.miembros?.[p.id]))
      .filter((p) => !q || normalizar(p.nombre).includes(normalizar(q)))
      .sort((a, b) => (toDate(b.actualizado)?.getTime() || 0) - (toDate(a.actualizado)?.getTime() || 0));
    body.querySelector('#n-porras').textContent = `(${preds.length} · ${preds.filter((p) => resumenPorra(p.escanos, cfg).completa).length} completas)`;
    body.querySelector('#tabla-porras').innerHTML = lista.length ? `<table class="tabla">
      <thead><tr><th>Nombre</th><th>Grupos</th><th>Estado</th><th>Actualizada</th><th></th></tr></thead>
      <tbody>${lista.map((p) => {
    const r = resumenPorra(p.escanos, cfg);
    return `<tr data-uid="${esc(p.id)}">
          <td>${esc(p.nombre)}${bset.has(p.id) ? ' <span class="tag ko">bloqueado</span>' : ''}</td>
          <td>${gruposDe(p.id).map((g) => `<a href="#/g/${encodeURIComponent(g.id)}">${esc(g.nombre)}</a>`).join(', ') || '<span class="muted">—</span>'}${p.general ? ' <span class="tag">general</span>' : ''}<br>${anadir(p.id)}</td>
          <td>${r.completa ? '<span class="ok">completa</span>' : `<span class="warn">${r.completas}/${r.total} circ.</span>`} · ${r.asignados} esc.</td>
          <td>${esc(fmtCorto(p.actualizado))}</td>
          <td class="acciones">
            <a class="btn-link" href="#/porra/${encodeURIComponent(p.id)}">Ver</a>
            <a class="btn-link" href="#admin/editar/${encodeURIComponent(p.id)}">Editar</a>
            <button class="btn-link" data-acc="${bset.has(p.id) ? 'desbloquear' : 'bloquear'}">${bset.has(p.id) ? 'Desbloquear' : 'Bloquear'}</button>
            <button class="btn-link peligro" data-acc="eliminar">Eliminar</button>
          </td></tr>`;
  }).join('')}</tbody></table>` : '<p class="muted">No hay porras.</p>';

    body.querySelector('#tabla-bloq').innerHTML = bloqueados.length
      ? `<table class="tabla"><tbody>${bloqueados.map((b) => `<tr data-uid="${esc(b.id)}"><td>${esc(b.nombre || b.id)}</td><td>${esc(fmtCorto(b.fecha))}</td>
          <td class="acciones"><button class="btn-link" data-acc="desbloquear">Desbloquear</button></td></tr>`).join('')}</tbody></table>`
      : '<p class="muted">Nadie bloqueado.</p>';
  }

  onCleanup(onSnapshot(collection(db, 'predicciones'), (s) => {
    preds = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    pintar();
  }, (e) => toast(mensajeError(e), 'error')));
  onCleanup(onSnapshot(collection(db, 'grupos'), (s) => {
    grupos = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.nombre.localeCompare(b.nombre));
    pintar();
  }, (e) => toast(mensajeError(e), 'error')));
  onCleanup(onSnapshot(collection(db, 'bloqueados'), (s) => {
    bloqueados = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    pintar();
  }, (e) => toast(mensajeError(e), 'error')));

  body.querySelector('#buscar').addEventListener('input', (e) => { q = e.target.value; pintar(); });
  body.querySelector('#filtro-grupo').addEventListener('change', (e) => { filtroGrupo = e.target.value; pintar(); });
  body.addEventListener('change', async (e) => {
    const sel = e.target.closest('select.sel-anadir');
    if (!sel || !sel.value) return;
    const uid = sel.closest('tr').dataset.uid;
    const p = preds.find((x) => x.id === uid);
    try {
      await updateDoc(doc(db, 'grupos', sel.value), { [`miembros.${uid}`]: { nombre: (p?.nombre || 'Sin nombre').slice(0, 40), desde: Date.now(), completa: !!p?.completa } });
      await setDoc(doc(db, 'usuarios', uid), { grupos: arrayUnion(sel.value) }, { merge: true });
      toast('Añadido al grupo', 'ok');
    } catch (err) { toast(mensajeError(err), 'error'); }
  });

  body.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-acc]');
    if (!btn) return;
    const uid = btn.closest('tr').dataset.uid;
    const p = preds.find((x) => x.id === uid);
    const quien = p ? `«${p.nombre}»` : uid;
    try {
      if (btn.dataset.acc === 'eliminar') {
        if (!confirm(`¿Eliminar la porra de ${quien}? No se puede deshacer.`)) return;
        await deleteDoc(doc(db, 'predicciones', uid));
        toast('Porra eliminada', 'ok');
      } else if (btn.dataset.acc === 'bloquear') {
        if (!confirm(`¿Bloquear a ${quien}? No podrá crear ni editar su porra.`)) return;
        await setDoc(doc(db, 'bloqueados', uid), { nombre: p?.nombre || null, fecha: serverTimestamp() });
        toast('Usuario bloqueado', 'ok');
      } else if (btn.dataset.acc === 'desbloquear') {
        await deleteDoc(doc(db, 'bloqueados', uid));
        toast('Usuario desbloqueado', 'ok');
      }
    } catch (err) { toast(mensajeError(err), 'error'); }
  });
}

// ---------- Visitas ----------

function tabVisitas(body, { onCleanup, vivo }) {
  let dias = [];
  let porras = [];
  let grupos = 0;
  body.innerHTML = `<div class="card"><h2>Visitas</h2>
    <p class="muted">Cada navegador cuenta una vez al día; «nuevos» son los que entran por primera vez (aproximadamente, personas distintas). Tus visitas no cuentan. No usa cookies.</p>
    <div class="stats" id="vis-stats"></div>
    <div id="vis-dias"></div></div>`;
  function pintar() {
    if (!vivo()) return;
    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
    const tot = dias.reduce((a, d) => a + (d.visitantes || 0), 0);
    const nuevos = dias.reduce((a, d) => a + (d.nuevos || 0), 0);
    const deHoy = dias.find((d) => d.id === hoy);
    const completas = porras.filter((p) => p.completa).length;
    body.querySelector('#vis-stats').innerHTML = [
      ['Hoy', deHoy?.visitantes || 0, `${deHoy?.nuevos || 0} nuevos`],
      ['Personas distintas', nuevos, 'aprox., desde el inicio'],
      ['Visitas diarias', tot, 'suma de todos los días'],
      ['Porras', porras.length, `${completas} completas`],
      ['Grupos', grupos, ''],
    ].map(([t, v, s], i) => `<div class="stat ${i === 0 ? 'principal' : ''}"><span>${t}</span><b>${v}</b><small>${s}</small></div>`).join('');
    const max = Math.max(1, ...dias.map((d) => d.visitantes || 0));
    body.querySelector('#vis-dias').innerHTML = dias.length ? `<table class="tabla visitas">
      <thead><tr><th>Día</th><th>Visitantes</th><th>Nuevos</th><th></th></tr></thead>
      <tbody>${[...dias].reverse().slice(0, 60).map((d) => `<tr><td>${esc(d.id.slice(8, 10))}/${esc(d.id.slice(5, 7))}</td><td>${d.visitantes || 0}</td><td>${d.nuevos || 0}</td>
        <td class="barra-celda"><span class="barra-vis" style="width:${((d.visitantes || 0) / max) * 100}%"></span></td></tr>`).join('')}</tbody></table>`
      : '<p class="muted">Todavía no hay visitas registradas (empiezan a contarse desde ahora).</p>';
  }
  onCleanup(onSnapshot(collection(db, 'visitas'), (s) => {
    dias = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.id.localeCompare(b.id));
    pintar();
  }, (e) => toast(mensajeError(e), 'error')));
  onCleanup(onSnapshot(collection(db, 'predicciones'), (s) => { porras = s.docs.map((d) => d.data()); pintar(); }, () => {}));
  onCleanup(onSnapshot(collection(db, 'grupos'), (s) => { grupos = s.docs.length; pintar(); }, () => {}));
}

// ---------- Grupos (todos, vista del creador) ----------

function tabGrupos(body, { onCleanup, vivo }) {
  let grupos = [];
  body.innerHTML = `<div class="card">
    <h2>Todos los grupos <span id="n-grupos" class="muted"></span></h2>
    <p class="muted">Los crea cualquier usuario con cuenta de Google desde «Grupos». Como creador de la app puedes entrar en cualquiera con poderes de administrador. Para crear uno tuyo, ve a <a href="#/grupos">Grupos</a>.</p>
    <div id="lista-grupos"></div>
  </div>`;
  function pintar() {
    if (!vivo()) return;
    body.querySelector('#n-grupos').textContent = `(${grupos.length})`;
    body.querySelector('#lista-grupos').innerHTML = grupos.length ? `<div class="scroll-x"><table class="tabla">
      <thead><tr><th>Grupo</th><th>Creado por</th><th>Participantes</th><th>Completas</th><th></th></tr></thead>
      <tbody>${grupos.map((g) => {
    const ms = Object.values(g.miembros || {});
    return `<tr data-id="${esc(g.id)}">
          <td><a href="#/g/${encodeURIComponent(g.id)}"><b>${esc(g.nombre)}</b></a></td>
          <td>${esc(g.miembros?.[g.creador]?.nombre || '—')}</td>
          <td>${ms.length}</td>
          <td>${ms.filter((m) => m.completa).length}</td>
          <td class="acciones"><a class="btn-link" href="#/g/${encodeURIComponent(g.id)}">Abrir</a>
            <button class="btn-link peligro" data-acc="borrar">Borrar</button></td></tr>`;
  }).join('')}</tbody></table></div>` : '<p class="muted">Todavía no hay grupos.</p>';
  }
  onCleanup(onSnapshot(collection(db, 'grupos'), (s) => {
    grupos = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.nombre.localeCompare(b.nombre));
    pintar();
  }, (e) => toast(mensajeError(e), 'error')));
  body.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-acc="borrar"]');
    if (!btn) return;
    const g = grupos.find((x) => x.id === btn.closest('tr').dataset.id);
    if (!g || !confirm(`¿Borrar el grupo «${g.nombre}»? Las porras de sus miembros no se borran.`)) return;
    try { await deleteDoc(doc(db, 'grupos', g.id)); toast('Grupo borrado', 'ok'); } catch (err) { toast(mensajeError(err), 'error'); }
  });
}

// ---------- Editar la porra de un usuario ----------

async function tabEditar(body, uid, { state, setDirty, vivo }) {
  const ref = doc(db, 'predicciones', uid);
  const snap = await getDoc(ref);
  if (!vivo()) return;
  if (!snap.exists()) { body.innerHTML = '<div class="card aviso">Esa porra no existe.</div>'; return; }
  const pred = snap.data();
  const escanos = structuredClone(pred.escanos || {});
  body.innerHTML = `
    <div class="card cabecera-porra">
      <div><h2>Editando la porra de ${esc(pred.nombre)}</h2><p class="muted">Guardada el ${esc(fmtCorto(pred.actualizado))}</p></div>
      <label class="campo">Nombre <input id="nombre" maxlength="40" value="${esc(pred.nombre)}"></label>
    </div>
    <div class="layout-2">
      <aside class="lateral"><div id="resumen" class="card sticky"></div></aside>
      <div id="editor"></div>
    </div>
    <div class="savebar"><span id="dirty-msg"></span><a class="btn" href="#admin">Volver</a><button class="btn primary" id="btn-guardar">Guardar cambios</button></div>`;
  const pintar = () => {
    body.querySelector('#resumen').innerHTML = htmlResumen(escanos, state.config);
    body.querySelector('#dirty-msg').innerHTML = state.dirty ? '<span class="warn">● Cambios sin guardar</span>' : '';
  };
  const cambio = () => { setDirty(true); pintar(); };
  const editor = crearEditor(body.querySelector('#editor'), { config: state.config, escanos, onChange: cambio });
  conectarMapa(body.querySelector('#resumen'), editor);
  body.querySelector('#nombre').addEventListener('input', cambio);
  pintar();
  body.querySelector('#btn-guardar').onclick = async () => {
    const nombre = body.querySelector('#nombre').value.trim().slice(0, 40);
    if (!nombre) { toast('El nombre no puede estar vacío', 'error'); return; }
    const limpio = limpiarEscanos(escanos, state.config);
    try {
      await setDoc(ref, {
        uid,
        nombre,
        escanos: limpio,
        completa: resumenPorra(limpio, state.config).completa,
        creado: pred.creado || serverTimestamp(),
        actualizado: serverTimestamp(),
        ...(typeof pred.general === 'boolean' ? { general: pred.general } : {}),
      });
      setDirty(false);
      pintar();
      toast('Porra actualizada', 'ok');
    } catch (e) { toast(mensajeError(e), 'error'); }
  };
}

// ---------- Clasificación general (precalculada) ----------

let ultimoRecalculo = 0;

/** Calcula la clasificación de quienes han aceptado salir en ella y la guarda en un solo documento. */
export async function recalcularGeneral(cfg) {
  const [snapP, snapR] = await Promise.all([
    getDocs(query(collection(db, 'predicciones'), where('general', '==', true))),
    getDoc(doc(db, 'resultados', 'oficial')),
  ]);
  const res = snapR.exists() ? snapR.data() : null;
  const resEsc = res?.escanos || {};
  const preds = snapP.docs.map((d) => ({ id: d.id, ...d.data() }));
  const filas = ranking(preds, res, cfg).slice(0, 3000).map((f) => {
    const {
      total, circ, partidoCirc, partidos, ganador, orden, bloques, mayoria, desempate,
    } = f.score;
    return {
      id: f.id, nombre: f.nombre, incompleta: f.incompleta, top: f.top, actualizadoMs: f.actualizadoMs, cambio: f.cambio || 0,
      score: {
        total, circ, partidoCirc, partidos, ganador, orden, bloques, mayoria, desempate,
      },
    };
  });
  const completas = preds.filter((p) => resumenPorra(p.escanos, cfg).completa);
  await setDoc(doc(db, 'clasificacion', 'general'), {
    filas,
    media: porraMedia(completas.map((p) => p.escanos), cfg),
    completas: completas.length,
    escrutadas: circsEscrutadas(resEsc, cfg).length,
    conPuntos: hayResultados(res, cfg),
    definitivo: !!res?.definitivo || circsEscrutadas(resEsc, cfg).length === cfg.circunscripciones.length,
    actualizado: serverTimestamp(),
  });
  ultimoRecalculo = Date.now();
  return filas.length;
}

// ---------- Resultados ----------

async function tabResultados(body, { state, setDirty, vivo }) {
  const ref = doc(db, 'resultados', 'oficial');
  const snap = await getDoc(ref);
  if (!vivo()) return;
  const datos = snap.exists() ? snap.data() : {};
  let escanos = structuredClone(datos.escanos || {});
  let publicado = datos; // último estado publicado (para la «foto» anterior de las flechas)
  const cfg = state.config;
  const nac = datos.nacional || {};
  body.innerHTML = `
    <div class="card">
      <h2>1 · Avance nacional provisional</h2>
      <p class="muted">Escaños totales de cada partido según va el escrutinio (p. ej., el reparto provisional del Ministerio). Con esto ya puntúan <b>escaños por partido, ganador, orden, bloques y mayoría</b> aunque no haya cerrado ninguna circunscripción. Publícalo cada vez que cambie: las flechas ▲▼ del ranking comparan con la actualización anterior. Cuando estén cerradas las 52 circunscripciones, se usan sus totales y esto deja de contar.</p>
      <div class="nac-grid">${cfg.partidos.map((p) => `<label class="nac"><span class="dot" style="--c:${esc(p.color)}"></span><span>${esc(p.siglas)}</span>
        <input type="number" min="0" max="350" inputmode="numeric" data-p="${esc(p.id)}" value="${Number(nac[p.id]) || ''}"></label>`).join('')}</div>
      <div class="fila-botones nac-pie">
        <span>Suma: <b id="nac-suma"></b> / ${escanosTotales(cfg)}</span>
        <span class="muted" id="nac-estado">${datos.actualizadoNacional ? `Última actualización: ${esc(fmtCorto(datos.actualizadoNacional))}` : 'Sin avance publicado'}</span>
        <button class="btn primary" id="btn-nac">Publicar actualización nacional</button>
        <button class="btn-link peligro" id="btn-nac-quitar">Quitar avance</button>
      </div>
    </div>
    <h2>2 · Circunscripciones cerradas</h2>
    <div class="card cabecera-porra">
      <div><h2>Resultados oficiales</h2>
        <p class="muted" id="res-estado">${datos.actualizado ? `Publicados por última vez el ${esc(fmtCorto(datos.actualizado))}` : 'Sin publicar todavía'}</p>
        <p class="muted">Mete cada circunscripción cuando cierre definitivamente: solo puntúa cuando tiene todos sus escaños asignados.</p></div>
      <div class="opciones">
        <label class="check"><input type="checkbox" id="definitivo" ${datos.definitivo ? 'checked' : ''}> Resultado definitivo</label>
        <label class="check"><input type="checkbox" id="auto"> Publicar automáticamente (como mucho cada 20 s)</label>
        <button class="btn small" id="btn-general">Recalcular clasificación general</button>
      </div>
    </div>
    <div class="layout-2">
      <aside class="lateral"><div id="resumen" class="card sticky"></div></aside>
      <div>
        <div id="editor"></div>
        <details class="card"><summary>Importar / exportar JSON</summary>
          <p class="muted">Formato: <code>{"madrid": {"PP": 15, "PSOE": 11, …}, …}</code></p>
          <textarea id="json" rows="8" spellcheck="false"></textarea>
          <div class="fila-botones"><button class="btn" id="btn-exp">Exportar al cuadro</button><button class="btn" id="btn-imp">Importar del cuadro</button></div>
        </details>
      </div>
    </div>
    <div class="savebar"><span id="dirty-msg"></span><button class="btn primary" id="btn-publicar">Publicar resultados</button></div>`;
  const $ = (s) => body.querySelector(s);
  let timer = null;

  const pintar = () => {
    $('#resumen').innerHTML = htmlResumen(escanos, state.config, { titulo: 'Resultado' });
    $('#dirty-msg').innerHTML = state.dirty ? '<span class="warn">● Cambios sin publicar</span>' : '<span class="ok">✓ Publicado</span>';
  };

  async function publicar() {
    clearTimeout(timer);
    timer = null;
    try {
      // mergeFields: sustituye estos campos enteros y conserva el avance nacional y la «foto» anterior.
      const nuevo = { escanos: limpiarEscanos(escanos, state.config), definitivo: $('#definitivo').checked, actualizado: serverTimestamp() };
      await setDoc(ref, nuevo, { mergeFields: ['escanos', 'definitivo', 'actualizado'] });
      publicado = { ...publicado, ...nuevo };
      setDirty(false);
      $('#res-estado').textContent = `Publicados por última vez el ${fmtCorto(new Date())}`;
      pintar();
      toast('Resultados publicados', 'ok');
      // La clasificación general cuesta una lectura por participante: como mucho cada 3 minutos.
      if (Date.now() - ultimoRecalculo > 180000) recalcularGeneral(state.config).catch((e) => console.error(e));
    } catch (e) { toast(mensajeError(e), 'error'); }
  }

  const cambio = () => {
    setDirty(true);
    pintar();
    if ($('#auto').checked && !timer) timer = setTimeout(() => { timer = null; publicar(); }, 20000);
  };
  const editor = crearEditor($('#editor'), { config: state.config, escanos, onChange: cambio });
  conectarMapa($('#resumen'), editor);
  $('#definitivo').addEventListener('change', cambio);
  $('#btn-publicar').onclick = publicar;

  // --- Avance nacional ---
  const leerNac = () => {
    const out = {};
    body.querySelectorAll('.nac input').forEach((i) => { out[i.dataset.p] = Math.max(0, Math.round(Number(i.value) || 0)); });
    return out;
  };
  const pintarSuma = () => {
    const sum = sumaNacional(leerNac());
    const el = $('#nac-suma');
    el.textContent = sum;
    el.className = sum === escanosTotales(cfg) ? 'ok' : 'warn';
  };
  body.querySelectorAll('.nac input').forEach((i) => i.addEventListener('input', pintarSuma));
  pintarSuma();
  $('#btn-nac').onclick = async () => {
    const nuevo = leerNac();
    const sum = sumaNacional(nuevo);
    if (!sum) { toast('Pon algún escaño', 'error'); return; }
    if (sum !== escanosTotales(cfg) && !confirm(`El avance suma ${sum} escaños, no ${escanosTotales(cfg)}. ¿Publicarlo igualmente?`)) return;
    try {
      // La «foto» anterior (para las flechas del ranking) es lo publicado justo antes de esta actualización.
      const previo = { escanos: publicado.escanos || {}, nacional: publicado.nacional || {} };
      await setDoc(ref, { nacional: nuevo, previo, actualizadoNacional: serverTimestamp(), actualizado: serverTimestamp() }, { mergeFields: ['nacional', 'previo', 'actualizadoNacional', 'actualizado'] });
      publicado = { ...publicado, nacional: nuevo };
      $('#nac-estado').textContent = `Última actualización: ${fmtCorto(new Date())}`;
      toast('Avance nacional publicado', 'ok');
      recalcularGeneral(cfg).catch((e) => console.error(e));
    } catch (e) { toast(mensajeError(e), 'error'); }
  };
  $('#btn-nac-quitar').onclick = async () => {
    if (!confirm('¿Quitar el avance nacional? Las categorías nacionales quedarán pendientes hasta que cierren todas las circunscripciones.')) return;
    try {
      await setDoc(ref, { nacional: deleteField(), previo: deleteField(), actualizado: serverTimestamp() }, { mergeFields: ['nacional', 'previo', 'actualizado'] });
      publicado = { ...publicado, nacional: {} };
      body.querySelectorAll('.nac input').forEach((i) => { i.value = ''; });
      pintarSuma();
      $('#nac-estado').textContent = 'Sin avance publicado';
      toast('Avance quitado', 'ok');
      recalcularGeneral(cfg).catch((e) => console.error(e));
    } catch (e) { toast(mensajeError(e), 'error'); }
  };
  $('#btn-general').onclick = async () => {
    try { const n = await recalcularGeneral(state.config); toast(`Clasificación general actualizada (${n} participantes)`, 'ok'); } catch (e) { toast(mensajeError(e), 'error'); }
  };
  $('#btn-exp').onclick = () => { $('#json').value = JSON.stringify(limpiarEscanos(escanos, state.config), null, 1); };
  $('#btn-imp').onclick = () => {
    try {
      const obj = JSON.parse($('#json').value);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('Debe ser un objeto');
      escanos = limpiarEscanos(obj, state.config);
      editor.refrescar({ escanos });
      cambio();
      toast('Importado. Revisa y publica.', 'ok');
    } catch (e) { toast(`JSON no válido: ${e.message}`, 'error'); }
  };
  pintar();
}

// ---------- Configuración ----------

export async function guardarConfig(cfg) {
  const deadline = toDate(cfg.deadline);
  await setDoc(doc(db, 'config', 'main'), {
    titulo: cfg.titulo,
    deadline: Timestamp.fromDate(deadline),
    umbral: cfg.umbral,
    mayoria: cfg.mayoria,
    circunscripciones: cfg.circunscripciones,
    partidos: JSON.parse(JSON.stringify(cfg.partidos.map((p) => ({ ...p, ambito: p.ambito && p.ambito.length ? p.ambito : null })))),
    bloques: cfg.bloques,
    puntuacion: cfg.puntuacion,
    actualizado: serverTimestamp(),
  });
}

function validarConfig(cfg) {
  const err = [];
  const avisos = [];
  if (!cfg.titulo) err.push('Falta el título.');
  if (!cfg.deadline || Number.isNaN(cfg.deadline.getTime())) err.push('Fecha de cierre no válida.');
  if (!Array.isArray(cfg.bloques) || !cfg.bloques.length) err.push('Bloques: debe ser una lista no vacía.');
  if (!Array.isArray(cfg.partidos) || !cfg.partidos.length) err.push('Partidos: debe ser una lista no vacía.');
  if (!Array.isArray(cfg.circunscripciones) || !cfg.circunscripciones.length) err.push('Circunscripciones: debe ser una lista no vacía.');
  if (err.length) return { err, avisos };

  const bids = new Set(cfg.bloques.map((b) => b.id));
  const ids = new Set();
  for (const p of cfg.partidos) {
    if (!p.id || !/^[A-Za-z0-9_]+$/.test(p.id)) err.push(`Partido con id no válido: ${JSON.stringify(p.id)} (solo letras, números y _).`);
    if (ids.has(p.id)) err.push(`Partido repetido: ${p.id}`);
    ids.add(p.id);
    if (!p.siglas) err.push(`Al partido ${p.id} le faltan las siglas.`);
    if (!/^#[0-9a-fA-F]{3,8}$/.test(p.color || '')) err.push(`Color no válido en ${p.id} (usa #rrggbb).`);
    if (!bids.has(p.bloque)) err.push(`El partido ${p.id} tiene un bloque que no existe: ${p.bloque}`);
    if (p.ambito != null && !Array.isArray(p.ambito)) err.push(`ambito de ${p.id} debe ser null o una lista.`);
  }
  const cids = new Set();
  const ccaas = new Set(cfg.circunscripciones.map((c) => c.ccaa));
  for (const c of cfg.circunscripciones) {
    if (!c.id || !/^[a-z0-9]+$/.test(c.id)) err.push(`Circunscripción con id no válido: ${JSON.stringify(c.id)} (minúsculas y números).`);
    if (cids.has(c.id)) err.push(`Circunscripción repetida: ${c.id}`);
    cids.add(c.id);
    if (!Number.isInteger(c.escanos) || c.escanos < 1) err.push(`Escaños no válidos en ${c.id}.`);
  }
  for (const p of cfg.partidos) {
    const lugares = [...(p.ambito || []), ...(p.excluir || []), ...(p.alias || []).flatMap((x) => x.ambito || [])];
    for (const a of lugares) if (!ccaas.has(a) && !cids.has(a)) avisos.push(`«${a}» (en ${p.id}) no coincide con ninguna CCAA ni circunscripción.`);
    if (p.excluir != null && !Array.isArray(p.excluir)) err.push(`excluir de ${p.id} debe ser una lista.`);
    if (p.alias != null && (!Array.isArray(p.alias) || p.alias.some((x) => !Array.isArray(x.ambito) || !x.siglas))) err.push(`alias de ${p.id} debe ser una lista de {"ambito": [...], "siglas": "...", "nombre": "..."}.`);
  }
  const total = escanosTotales(cfg);
  if (total !== 350) avisos.push(`Las circunscripciones suman ${total} escaños (no 350).`);
  const P = cfg.puntuacion || {};
  for (const k of ['partidoCirc', 'ganador', 'mayoriaAbsoluta']) if (!Number.isFinite(P[k])) err.push(`puntuacion.${k} debe ser un número.`);
  if (!P.circunscripcion || !Number.isFinite(P.circunscripcion.base) || !Number.isFinite(P.circunscripcion.porEscano)) err.push('puntuacion.circunscripcion debe ser {"base": n, "porEscano": n}.');
  for (const k of ['partido', 'bloques']) {
    if (!Array.isArray(P[k]) || P[k].some((t) => !Number.isFinite(t.hasta) || !Number.isFinite(t.puntos))) err.push(`puntuacion.${k} debe ser una lista de {"hasta": n, "puntos": n}.`);
  }
  if (!P.orden || !['posiciones', 'puntos', 'pleno'].every((k) => Number.isFinite(P.orden[k]))) err.push('puntuacion.orden debe tener posiciones, puntos y pleno.');
  return { err, avisos };
}

function tabConfig(body, { state, setDirty }) {
  const json = (v) => JSON.stringify(v, null, 2);
  body.innerHTML = `
    <div class="card">
      <h2>Configuración</h2>
      <p class="muted">⚠️ No cambies los <code>id</code> de partidos o circunscripciones cuando ya haya porras: los escaños se guardan por id.</p>
      <div class="form-grid">
        <label class="campo">Título <input id="c-titulo"></label>
        <label class="campo">Cierre (hora peninsular) <input id="c-deadline" type="datetime-local"></label>
        <label class="campo">Barrera electoral (%) <input id="c-umbral" type="number" step="0.1" min="0"></label>
        <label class="campo">Mayoría absoluta <input id="c-mayoria" type="number" min="1"></label>
      </div>
      <p class="muted" id="c-deadline-txt"></p>
      <div class="fila-botones"><button class="btn peligro" id="btn-cerrar">Cerrar el plazo ahora</button></div>
      <h3>Puntuación</h3>
      <p class="muted">Circunscripción exacta = <code>base</code> + <code>porEscano</code> × escaños. <code>partidoCirc</code>: por partido acertado en cada circunscripción. Tramos: <code>hasta</code> = diferencia máxima en escaños para llevarse esos <code>puntos</code>. <code>mayoriaAbsoluta</code>: acertar qué bloque llega a la mayoría.</p>
      <textarea id="c-puntuacion" rows="16" spellcheck="false"></textarea>
      <h3>Bloques</h3>
      <p class="muted"><code>puntua: false</code> hace que el bloque se muestre pero no dé puntos.</p>
      <textarea id="c-bloques" rows="8" spellcheck="false"></textarea>
      <h3>Partidos</h3>
      <p class="muted"><code>ambito</code>: <code>null</code> = toda España, o lista de CCAA / ids de circunscripción (p. ej. <code>["Cataluña"]</code>, <code>["teruel"]</code>). <code>excluir</code>: dónde no se presenta. <code>alias</code>: nombre local cuyos escaños suman al partido. <code>posicion</code>: orden izquierda → derecha en el hemiciclo. El orden de la lista se usa para desempatar.</p>
      <textarea id="c-partidos" rows="20" spellcheck="false"></textarea>
      <h3>Circunscripciones <span class="muted" id="c-total"></span></h3>
      <textarea id="c-circs" rows="20" spellcheck="false"></textarea>
      <div id="c-errores"></div>
    </div>
    <div class="savebar"><span id="dirty-msg"></span>
      <button class="btn" id="btn-defecto">Rellenar con valores por defecto</button>
      <button class="btn primary" id="btn-guardar">Guardar configuración</button>
    </div>`;
  const $ = (s) => body.querySelector(s);

  function rellenar(cfg) {
    $('#c-titulo').value = cfg.titulo;
    $('#c-deadline').value = dateToMadridLocal(toDate(cfg.deadline));
    $('#c-umbral').value = cfg.umbral;
    $('#c-mayoria').value = cfg.mayoria;
    $('#c-puntuacion').value = json(cfg.puntuacion);
    $('#c-bloques').value = json(cfg.bloques);
    $('#c-partidos').value = `[\n${cfg.partidos.map((p) => `  ${JSON.stringify(p)}`).join(',\n')}\n]`;
    $('#c-circs').value = `[\n${cfg.circunscripciones.map((c) => `  ${JSON.stringify(c)}`).join(',\n')}\n]`;
    actualizarInfo();
  }

  function leer() {
    const parse = (id, nombre) => {
      try { return JSON.parse($(id).value); } catch (e) { throw new Error(`${nombre}: JSON no válido (${e.message})`); }
    };
    return {
      titulo: $('#c-titulo').value.trim(),
      deadline: madridLocalToDate($('#c-deadline').value),
      umbral: Number($('#c-umbral').value),
      mayoria: Number($('#c-mayoria').value),
      puntuacion: parse('#c-puntuacion', 'Puntuación'),
      bloques: parse('#c-bloques', 'Bloques'),
      partidos: parse('#c-partidos', 'Partidos'),
      circunscripciones: parse('#c-circs', 'Circunscripciones'),
    };
  }

  function actualizarInfo() {
    const d = madridLocalToDate($('#c-deadline').value);
    $('#c-deadline-txt').textContent = d ? `Cierre: ${fmtFecha(d)} (hora peninsular) = ${d.toISOString()} UTC` : '';
    try {
      const cs = JSON.parse($('#c-circs').value);
      $('#c-total').textContent = `(${cs.length} circunscripciones, ${cs.reduce((a, c) => a + (c.escanos || 0), 0)} escaños)`;
    } catch { $('#c-total').textContent = ''; }
  }

  rellenar(state.config);
  body.addEventListener('input', () => { setDirty(true); actualizarInfo(); $('#dirty-msg').innerHTML = '<span class="warn">● Cambios sin guardar</span>'; });

  $('#btn-defecto').onclick = () => {
    if (!confirm('¿Rellenar el formulario con los valores por defecto? (No se guarda hasta que pulses Guardar.)')) return;
    rellenar(DEFAULT_CONFIG);
    setDirty(true);
  };

  $('#btn-cerrar').onclick = async () => {
    if (!confirm('¿Cerrar el plazo ahora? Nadie podrá modificar su porra y todas se harán públicas.')) return;
    try {
      await guardarConfig({ ...state.config, deadline: new Date() });
      setDirty(false);
      toast('Plazo cerrado', 'ok');
      rellenar({ ...state.config, deadline: new Date() });
    } catch (e) { toast(mensajeError(e), 'error'); }
  };

  $('#btn-guardar').onclick = async () => {
    let cfg;
    try { cfg = leer(); } catch (e) { $('#c-errores').innerHTML = `<div class="error">${esc(e.message)}</div>`; return; }
    const { err, avisos } = validarConfig(cfg);
    $('#c-errores').innerHTML = [
      ...err.map((x) => `<div class="error">${esc(x)}</div>`),
      ...avisos.map((x) => `<div class="aviso">${esc(x)}</div>`),
    ].join('');
    if (err.length) { toast('Hay errores en la configuración', 'error'); return; }
    if (avisos.length && !confirm(`Avisos:\n\n${avisos.join('\n')}\n\n¿Guardar igualmente?`)) return;
    try {
      await guardarConfig(cfg);
      setDirty(false);
      $('#dirty-msg').innerHTML = '<span class="ok">✓ Guardada</span>';
      toast('Configuración guardada', 'ok');
    } catch (e) { toast(mensajeError(e), 'error'); }
  };
}

// ---------- Copia de seguridad ----------

function tabBackup(body, { state }) {
  body.innerHTML = `<div class="card">
    <h2>Copia de seguridad</h2>
    <p>Descarga un JSON con la configuración, los resultados, todas las porras y los bloqueados. Recomendable hacerlo justo después del cierre.</p>
    <button class="btn primary" id="btn-desc">Descargar copia</button>
  </div>`;
  body.querySelector('#btn-desc').onclick = async () => {
    try {
      const [preds, bloq, res, grs] = await Promise.all([
        getDocs(collection(db, 'predicciones')),
        getDocs(collection(db, 'bloqueados')),
        getDoc(doc(db, 'resultados', 'oficial')),
        getDocs(collection(db, 'grupos')),
      ]);
      const ser = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v && typeof v.toDate === 'function' ? v.toDate().toISOString() : v)));
      descargarJSON(`porra-backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, ser({
        exportado: new Date().toISOString(),
        config: { ...state.config, deadline: state.config.deadline.toISOString() },
        resultados: res.exists() ? res.data() : null,
        predicciones: preds.docs.map((d) => ({ id: d.id, ...d.data() })),
        bloqueados: bloq.docs.map((d) => ({ id: d.id, ...d.data() })),
        grupos: grs.docs.map((d) => ({ id: d.id, ...d.data() })),
      }));
    } catch (e) { toast(mensajeError(e), 'error'); }
  };
}
