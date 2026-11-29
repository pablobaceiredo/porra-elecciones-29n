import {
  auth, db, login, logout, entrarAnonimo, esAdmin, onAuthStateChanged, doc, getDoc, setDoc, deleteDoc,
  onSnapshot, serverTimestamp, increment,
} from './firebase.js';
import { normalizarConfig } from './defaults.js';
import {
  puntuar, resumenPorra, limpiarEscanos, circsEscrutadas, igualReparto,
} from './scoring.js';
import { crearEditor } from './editor.js';
import {
  htmlResumen, htmlDesglose, htmlReglas, htmlTablaRanking, htmlResultadoReal, notaProvisional,
} from './vistas.js';
import {
  esc, toast, fmtFecha, fmtCorto, toDate, cuentaAtras, ls, TZ,
} from './util.js';
import { paginaAdmin, recalcularGeneral } from './admin.js';
import {
  t, IDIOMAS, idioma, setIdioma,
} from './i18n.js';
import {
  paginaMisGrupos, paginaGrupo, misGrupos, actualizarMisEntradas,
} from './grupos.js';

export const state = {
  config: normalizarConfig(null),
  configExiste: false,
  user: null,
  isAdmin: false,
  dirty: false,
};

const listo = { config: false, auth: false };
let limpiezas = [];
let routeToken = 0;

export const plazoAbierto = () => Date.now() < state.config.deadline.getTime();
export const onCleanup = (fn) => limpiezas.push(fn);
export const setDirty = (v) => { state.dirty = v; };

// ---------- Arranque ----------

onSnapshot(doc(db, 'config', 'main'), (s) => {
  state.configExiste = s.exists();
  state.config = normalizarConfig(s.exists() ? s.data() : null);
  document.title = state.config.titulo;
  programarCierre();
  pintarCabecera();
  if (!listo.config) { listo.config = true; arrancar(); }
}, (err) => {
  console.error(err);
  toast(t('err.config', { msg: err.message }), 'error');
  if (!listo.config) { listo.config = true; arrancar(); }
});

onAuthStateChanged(auth, async (u) => {
  state.user = u;
  state.isAdmin = await esAdmin(u);
  pintarCabecera();
  if (!listo.auth) { listo.auth = true; arrancar(); contarVisita(); } else route();
});

function arrancar() { if (listo.config && listo.auth) route(); }

/**
 * Al llegar el cierre, vuelve a pintar la página para que aparezcan los rankings sin recargar.
 * 20 s de margen: la base de datos usa la hora del servidor y el reloj del usuario puede ir adelantado.
 */
let temporizadorCierre = null;
function programarCierre() {
  clearTimeout(temporizadorCierre);
  const ms = state.config.deadline.getTime() - Date.now();
  if (ms > 0 && ms < 2147483000) {
    temporizadorCierre = setTimeout(() => { pintarCuentaAtras(); if (!state.dirty) route(); }, ms + 20000);
  }
}

/**
 * Contador de visitas: cada navegador suma 1 visitante al día (y 1 «nuevo» la primera vez).
 * Sin cookies: solo una marca en localStorage. Las visitas del creador no cuentan.
 */
function contarVisita() {
  if (state.isAdmin) return;
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); // AAAA-MM-DD
  if (ls.get('visita-dia') === hoy) return;
  const nuevo = !ls.get('visitante');
  ls.set('visita-dia', hoy);
  ls.set('visitante', true);
  setDoc(doc(db, 'visitas', hoy), { visitantes: increment(1), nuevos: increment(nuevo ? 1 : 0) }, { merge: true })
    .catch((e) => console.warn('No se pudo contar la visita', e));
}

window.addEventListener('beforeunload', (e) => {
  if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
});

// Enlace de invitación ?g=código → página del grupo.
(() => {
  const g = new URLSearchParams(location.search).get('g');
  if (g) history.replaceState(null, '', `${location.pathname}#/g/${encodeURIComponent(g.trim())}`);
})();

let hashActual = location.hash;
window.addEventListener('hashchange', () => {
  if (state.dirty && !confirm(t('gen.salirSinGuardar'))) {
    history.replaceState(null, '', hashActual);
    return;
  }
  hashActual = location.hash;
  route();
});

setInterval(pintarCuentaAtras, 30000);

// La barra de arriba acompaña al bajar; fuera de la foto se vuelve granate para que se lea.
const marcarScroll = () => document.getElementById('topbar').classList.toggle('scrolled', window.scrollY > 40);
window.addEventListener('scroll', marcarScroll, { passive: true });
marcarScroll();

// Menú plegable (en pantallas estrechas).
document.getElementById('menu-btn').addEventListener('click', () => {
  const abierto = document.getElementById('topbar').classList.toggle('abierto');
  document.getElementById('menu-btn').setAttribute('aria-expanded', String(abierto));
});
window.addEventListener('hashchange', () => {
  document.getElementById('topbar').classList.remove('abierto');
  document.getElementById('menu-btn').setAttribute('aria-expanded', 'false');
});

// ---------- Cabecera ----------

function pintarCabecera() {
  const nav = document.getElementById('nav');
  const links = [['', t('nav.miPorra')], ['grupos', t('nav.grupos')], ['ranking', t('nav.clasificacion')], ['reglas', t('nav.reglas')], ['ayuda', t('nav.ayuda')]];
  if (state.isAdmin) links.push(['admin', t('nav.admin')]);
  const seg = seccionActual() === 'g' ? 'grupos' : seccionActual();
  nav.innerHTML = links.map(([h, txt]) => `<a href="${h === 'admin' ? '#admin' : `#/${h}`}" class="${seg === h ? 'activo' : ''}">${txt}</a>`).join('');
  document.getElementById('brand-nombre').textContent = state.config.titulo;
  document.getElementById('brand-sub').textContent = t('cab.sub');

  const ub = document.getElementById('user-box');
  // Los que entran solo con su nombre (anónimos) no tienen "Salir": perderían el acceso a su porra.
  if (state.user && !state.user.isAnonymous) {
    ub.innerHTML = `${botonTema()}${selectorIdioma()}<span class="uname">${esc(state.user.displayName || state.user.email)}</span><button class="btn-link" id="btn-logout">${t('cab.salir')}</button>`;
    ub.querySelector('#btn-logout').onclick = async () => {
      if (state.dirty && !confirm(t('gen.salirSinGuardar'))) return;
      state.dirty = false;
      await logout();
    };
  } else {
    ub.innerHTML = `${botonTema()}${selectorIdioma()}<button class="btn small" id="btn-google">${state.user ? t('cab.vincular') : t('cab.entrarGoogle')}</button>`;
    ub.querySelector('#btn-google').onclick = entrarGoogle;
  }
  ub.querySelector('#sel-idioma').onchange = (e) => cambiarIdioma(e.target.value);
  ub.querySelector('#btn-tema').onclick = () => {
    const nuevo = temaActual() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = nuevo;
    try { localStorage.setItem('tema', nuevo); } catch { /* sin almacenamiento */ }
    pintarCabecera();
  };
  document.getElementById('pie').innerHTML = `${t('pie')}<br><span class="credito-foto">${t('pie.foto')}</span>`;
  pintarCuentaAtras();
}

const temaActual = () => document.documentElement.dataset.theme
  || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

function botonTema() {
  const noche = temaActual() === 'dark';
  const icono = noche
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="currentColor"/></svg>';
  const txt = noche ? t('cab.modoDia') : t('cab.modoNoche');
  return `<button type="button" class="btn-tema" id="btn-tema" title="${txt}" aria-label="${txt}">${icono}</button>`;
}

function selectorIdioma() {
  return `<select id="sel-idioma" class="sel-idioma" aria-label="${t('cab.idioma')}">${IDIOMAS.map(([c, n]) => `<option value="${c}" ${c === idioma() ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
}

function cambiarIdioma(c) {
  if (state.dirty && !confirm(t('gen.salirSinGuardar'))) { pintarCabecera(); return; }
  setIdioma(c);
  route();
}

function pintarCuentaAtras() {
  const el = document.getElementById('countdown');
  const dl = state.config.deadline;
  const resta = dl.getTime() - Date.now();
  el.className = `countdown ${resta > 0 ? (resta < 3 * 3600e3 ? 'urgente' : '') : 'cerrado'}`;
  el.innerHTML = resta > 0
    ? t('cuenta.abierto', { fecha: esc(fmtFecha(dl)), resta: cuentaAtras(resta) })
    : t('cuenta.cerrado', { fecha: esc(fmtFecha(dl)) });
}

const CLAVE_NOMBRE = 'porra-nombre';
/** Botones para entrar (Google o solo con nombre). Usar con conectarEntrar(). */
export function htmlEntrar() {
  return `<p><button class="btn primary grande" data-entrar="google">${t('entrar.google')}</button></p>
    <p class="muted">${t('entrar.googleNota')}</p>
    <details class="sin-google">
      <summary>${t('entrar.sinGoogle')}</summary>
      <form class="form-nombre" data-entrar="nombre">
        <input name="nombre" maxlength="40" placeholder="${esc(t('entrar.tuNombre'))}" autocomplete="nickname" required>
        <button class="btn" type="submit">${t('entrar.entrar')}</button>
      </form>
      <p class="muted">${t('entrar.ojo')}</p>
    </details>`;
}

export function conectarEntrar(root) {
  root.querySelectorAll('[data-entrar="google"]').forEach((b) => b.addEventListener('click', entrarGoogle));
  root.querySelectorAll('form[data-entrar="nombre"]').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = f.nombre.value.trim();
    if (!nombre) return;
    const btn = f.querySelector('button');
    btn.disabled = true;
    ls.set(CLAVE_NOMBRE, nombre);
    try {
      await entrarAnonimo(); // onAuthStateChanged vuelve a pintar la página
    } catch (err) {
      btn.disabled = false;
      toast(t('err.entrar', { msg: mensajeError(err) }), 'error');
    }
  }));
}

export async function entrarGoogle() {
  try {
    const vinculado = await login();
    if (vinculado) {
      // Al vincular una cuenta anónima no salta onAuthStateChanged: refrescamos a mano.
      state.user = auth.currentUser;
      state.isAdmin = await esAdmin(state.user);
      toast(t('ok.vinculado'), 'ok');
      route();
    }
  } catch (e) {
    console.error(e);
    toast(t('err.google', { msg: e.code || e.message }), 'error');
  }
}

function seccionActual() {
  const h = location.hash.replace(/^#\/?/, '');
  return h.split('/')[0];
}

// ---------- Router ----------

async function route() {
  limpiezas.forEach((fn) => { try { fn(); } catch { /* nada */ } });
  limpiezas = [];
  state.dirty = false;
  const token = ++routeToken;
  const vivo = () => token === routeToken;
  const [seg, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  const main = document.getElementById('app');
  main.innerHTML = `<div class="loading">${t('gen.cargando')}</div>`;
  pintarCabecera();
  try {
    if (seg === 'admin') await paginaAdmin(main, rest, { vivo, onCleanup, setDirty, state });
    else if (seg === 'ranking') await paginaGeneral(main, vivo);
    else if (seg === 'grupos') await paginaMisGrupos(main, vivo);
    else if (seg === 'g' && rest[0]) await paginaGrupo(main, decodeURIComponent(rest[0]), vivo, onCleanup);
    else if (seg === 'ayuda') paginaAyuda(main);
    else if (seg === 'privacidad') paginaPrivacidad(main);
    else if (seg === 'porra' && rest[0]) await paginaPorra(main, decodeURIComponent(rest[0]), vivo);
    else if (seg === 'reglas') paginaReglas(main);
    else await paginaInicio(main, vivo);
  } catch (e) {
    console.error(e);
    if (vivo()) main.innerHTML = `<div class="card error">${esc(mensajeError(e))}</div>`;
  }
}

export function mensajeError(e) {
  if (e?.code === 'permission-denied') return t('err.permiso');
  if (e?.code === 'unavailable') return t('err.conexion');
  return e?.message || String(e);
}

// ---------- Páginas ----------

function paginaReglas(main) {
  main.innerHTML = `<div class="card pagina-reglas">
    <h1>${t('reglas.titulo')}</h1>
    <p>${t('reglas.intro', { n: state.config.circunscripciones.length, fecha: esc(fmtFecha(state.config.deadline)) })}</p>
    <h2>${t('reglas.puntuacion')}</h2>
    ${htmlReglas(state.config)}
  </div>`;
}

async function paginaInicio(main, vivo) {
  const cfg = state.config;
  if (!state.user) {
    main.innerHTML = `<div class="hero card">
      <h1>${esc(cfg.titulo)}</h1>
      <p class="lead">${t('inicio.lead')}</p>
      ${plazoAbierto()
    ? `<p>${t('inicio.tienesHasta', { fecha: esc(fmtFecha(cfg.deadline)) })}</p>${htmlEntrar()}`
    : `<p>${t('inicio.terminado')}</p>`}
      <div class="pasos">
        <div><b>1.</b> ${t('inicio.paso1')}</div>
        <div><b>2.</b> ${t('inicio.paso2')}</div>
        <div><b>3.</b> ${t('inicio.paso3')}</div>
      </div>
      <p><a href="#/ayuda">${t('inicio.comoFunciona')}</a> · <a href="#/reglas">${t('inicio.comoPuntua')}</a></p>
      <p class="credito">${t('inicio.credito')}</p>
    </div>`;
    conectarEntrar(main);
    return;
  }

  if (!plazoAbierto()) return paginaPorra(main, state.user.uid, vivo, { propia: true });

  const uid = state.user.uid;
  const ref = doc(db, 'predicciones', uid);
  const [snap, bloq] = await Promise.all([
    getDoc(ref),
    getDoc(doc(db, 'bloqueados', uid)).catch(() => null),
  ]);
  if (!vivo()) return;
  if (bloq?.exists()) {
    main.innerHTML = `<div class="card error">${t('porra.bloqueado')}</div>`;
    return;
  }
  if (!state.configExiste) {
    main.innerHTML = `<div class="card aviso">${t('porra.noAbierta')}</div>`;
    return;
  }

  const existente = snap.exists() ? snap.data() : null;
  const guardadoMs = toDate(existente?.actualizado)?.getTime() || 0;
  const claveBorrador = `porra-borrador-${uid}`;
  const borrador = ls.get(claveBorrador);
  let escanos = structuredClone(existente?.escanos || {});
  let nombre = existente?.nombre || ls.get(CLAVE_NOMBRE) || state.user.displayName || '';
  let recuperado = false;
  if (borrador && borrador.ts > guardadoMs
      && (!igualEscanos(borrador.escanos, escanos) || (borrador.nombre && borrador.nombre !== nombre))) {
    escanos = borrador.escanos || {};
    nombre = borrador.nombre || nombre;
    recuperado = true;
  }

  main.innerHTML = `
    <div class="pagina-porra">
      <div class="card cabecera-porra">
        <div>
          <h1>${t('porra.titulo')}</h1>
          <p class="muted" id="estado-guardado"></p>
          <p class="muted" id="grupo-info"></p>
        </div>
        <div class="opciones">
          <label class="campo">${t('porra.nombreRanking')}
            <input id="nombre" maxlength="40" value="${esc(nombre)}" autocomplete="nickname">
          </label>
          <label class="check"><input type="checkbox" id="general" ${existente?.general ? 'checked' : ''}> ${t('porra.general')}</label>
        </div>
      </div>
      ${ls.get('bienvenida-vista') ? '' : `<div class="card bienvenida">
        <button class="btn-link cerrar" id="btn-bienvenida" aria-label="${t('gen.cerrar')}">✕</button>
        <h2>${t('bienv.titulo')}</h2>
        <ol>
          <li>${t('bienv.1')}</li>
          <li>${t('bienv.2')}</li>
          <li>${t('bienv.3', { fecha: esc(fmtFecha(state.config.deadline)) })}</li>
          <li>${t('bienv.4')}</li>
        </ol>
        <p class="muted">${t('bienv.mas')}</p>
      </div>`}
      ${recuperado ? `<div class="card aviso">${t('porra.recuperado')}</div>` : ''}
      ${state.user.isAnonymous ? `<div class="card aviso fila-tools">
        <span>${t('porra.anonimo')}</span>
        <button class="btn small" id="btn-vincular">${t('cab.vincular')}</button>
      </div>` : ''}
      <div class="layout-2">
        <aside class="lateral"><div id="resumen" class="card sticky"></div></aside>
        <div>
          <p class="ayuda">${t('porra.ayuda')}</p>
          <div id="editor"></div>
          ${existente ? `<p class="borrar-porra"><button class="btn-link peligro" id="btn-borrar">${t('porra.borrar')}</button></p>` : ''}
        </div>
      </div>
      <div class="savebar">
        <span id="dirty-msg"></span>
        <button class="btn" id="btn-siguiente">${t('porra.siguiente')}</button>
        <button class="btn primary" id="btn-guardar">${t('porra.guardar')}</button>
      </div>
    </div>`;

  const $ = (s) => main.querySelector(s);
  const inputNombre = $('#nombre');
  let ultimoGuardado = existente;

  misGrupos().then((gs) => {
    if (!vivo()) return;
    $('#grupo-info').innerHTML = gs.length
      ? t('porra.tusGrupos', { lista: gs.map((g) => `<a href="#/g/${encodeURIComponent(g.id)}">${esc(g.nombre)}</a>`).join(', ') })
      : t('porra.sinGrupos');
  }).catch(() => {});
  $('#btn-bienvenida')?.addEventListener('click', (e) => { ls.set('bienvenida-vista', true); e.target.closest('.bienvenida').remove(); });

  function pintarEstado() {
    const r = resumenPorra(escanos, state.config);
    $('#resumen').innerHTML = htmlResumen(escanos, state.config);
    $('#estado-guardado').innerHTML = ultimoGuardado
      ? `${t('porra.guardadaEl', { fecha: esc(fmtCorto(ultimoGuardado.actualizado)) })}${ultimoGuardado.completa ? ` · ${t('porra.completa')}` : ` · <span class="warn">${t('porra.incompleta')}</span>`}`
      : t('porra.noGuardada');
    $('#dirty-msg').innerHTML = state.dirty
      ? `<span class="warn">${t('porra.sinGuardar')}</span>`
      : (ultimoGuardado ? `<span class="ok">${t('porra.guardadaOk')}</span>` : '');
    $('#dirty-msg').title = t('porra.circsCompletas', { n: r.completas, total: r.total });
  }

  function marcarCambio() {
    setDirty(true);
    ls.set(claveBorrador, { escanos, nombre: inputNombre.value, ts: Date.now() });
    pintarEstado();
  }

  const editor = crearEditor($('#editor'), { config: state.config, escanos, onChange: marcarCambio });
  conectarMapa($('#resumen'), editor);
  inputNombre.addEventListener('input', marcarCambio);
  $('#general').addEventListener('change', marcarCambio);
  setDirty(recuperado);
  pintarEstado();

  $('#btn-siguiente').onclick = () => editor.siguienteIncompleta();
  $('#btn-vincular')?.addEventListener('click', entrarGoogle);

  $('#btn-guardar').onclick = async () => {
    const nom = inputNombre.value.trim();
    if (!nom) { toast(t('porra.ponNombre'), 'error'); inputNombre.focus(); return; }
    if (!plazoAbierto()) { toast(t('porra.plazoTerminado'), 'error'); return; }
    const limpio = limpiarEscanos(escanos, state.config);
    const r = resumenPorra(limpio, state.config);
    if (!r.completa && !confirm(t('porra.faltan', { n: r.total - r.completas }))) return;
    const btn = $('#btn-guardar');
    btn.disabled = true;
    try {
      const datos = {
        uid,
        nombre: nom,
        escanos: limpio,
        completa: r.completa,
        general: $('#general').checked,
        creado: ultimoGuardado?.creado || serverTimestamp(),
        actualizado: serverTimestamp(),
      };
      await setDoc(ref, datos);
      // Que los grupos sepan si tienes la porra completa (sin mostrar tus escaños).
      actualizarMisEntradas(nom, r.completa).catch(() => {});
      ultimoGuardado = { ...datos, creado: ultimoGuardado?.creado || new Date(), actualizado: new Date() };
      ls.del(claveBorrador);
      setDirty(false);
      pintarEstado();
      toast(r.completa ? t('porra.guardadaToast') : t('porra.guardadaIncompleta'), 'ok');
    } catch (e) {
      console.error(e);
      toast(t('porra.errGuardar', { msg: mensajeError(e) }), 'error');
    } finally {
      btn.disabled = false;
    }
  };

  $('#btn-borrar')?.addEventListener('click', async () => {
    if (!confirm(t('porra.confirmBorrar'))) return;
    try {
      await deleteDoc(ref);
      ls.del(claveBorrador);
      setDirty(false);
      toast(t('porra.borrada'), 'ok');
      route();
    } catch (e) { toast(mensajeError(e), 'error'); }
  });

  // Si el plazo vence con la página abierta, pasamos a modo lectura.
  const reloj = setInterval(() => {
    if (!plazoAbierto()) {
      clearInterval(reloj);
      if (state.dirty) toast(t('porra.plazoFin'), 'error');
      setDirty(false);
      route();
    }
  }, 15000);
  onCleanup(() => clearInterval(reloj));
}

/** Al pulsar una provincia del mapa se abre esa circunscripción en el editor. */
export function conectarMapa(contenedor, editor) {
  contenedor?.addEventListener('click', (e) => {
    const el = e.target.closest('.mapa [data-c]');
    if (el) editor.abrir(el.dataset.c);
  });
}

function igualEscanos(a, b) {
  const ids = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const id of ids) if (!igualReparto(a?.[id], b?.[id])) return false;
  return true;
}

function escucharResultados(cb) {
  const unsub = onSnapshot(doc(db, 'resultados', 'oficial'), (s) => cb(s.exists() ? s.data() : null),
    (err) => { console.error(err); cb(null); });
  onCleanup(unsub);
}

export async function paginaPorra(main, uid, vivo, { propia = false } = {}) {
  let snap;
  try {
    snap = await getDoc(doc(db, 'predicciones', uid));
  } catch (e) {
    if (e.code === 'permission-denied') {
      if (plazoAbierto()) {
        main.innerHTML = `<div class="card aviso">${t('ver.antesCierre', { fecha: esc(fmtFecha(state.config.deadline)) })}</div>`;
      } else {
        main.innerHTML = `<div class="card"><p>${t('ver.entra')}</p>${htmlEntrar()}</div>`;
        conectarEntrar(main);
      }
      return;
    }
    throw e;
  }
  if (!vivo()) return;
  if (!snap.exists()) {
    main.innerHTML = propia
      ? `<div class="card aviso">${t('ver.noEnviaste')}</div>`
      : `<div class="card aviso">${t('ver.noExiste')}</div>`;
    return;
  }
  const pred = snap.data();
  const r = resumenPorra(pred.escanos, state.config);

  main.innerHTML = `
    <div class="card cabecera-porra">
      <div>
        <h1>${propia ? t('porra.titulo') : t('ver.porraDe', { nombre: esc(pred.nombre) })}</h1>
        <p class="muted">${t('ver.guardada', { fecha: esc(fmtCorto(pred.actualizado)), n: r.completas, total: r.total })}</p>
      </div>
      <a class="btn" href="javascript:history.back()">${t('gen.volver')}</a>
    </div>
    <div id="puntos"></div>
    <div class="dos-resumenes">
      <div class="card" id="res-pred"></div>
      <div class="card" id="res-real"></div>
    </div>
    <h2>${t('ver.circunscripciones')}</h2>
    <div id="editor"></div>`;

  main.querySelector('#res-pred').innerHTML = htmlResumen(pred.escanos, state.config, { titulo: t('ver.porra'), progreso: false });
  const editor = crearEditor(main.querySelector('#editor'), {
    config: state.config, escanos: structuredClone(pred.escanos || {}), readOnly: true,
  });
  conectarMapa(main.querySelector('.dos-resumenes'), editor);

  escucharResultados((res) => {
    if (!vivo()) return;
    const resEsc = res?.escanos || {};
    const n = circsEscrutadas(resEsc, state.config).length;
    const score = puntuar(pred.escanos, res, state.config);
    main.querySelector('#puntos').innerHTML = htmlDesglose(score, state.config)
      + (notaProvisional(res, state.config) ? `<p class="muted">${notaProvisional(res, state.config)}</p>` : '');
    main.querySelector('#res-pred').innerHTML = htmlResumen(pred.escanos, state.config, {
      titulo: t('ver.porra'), progreso: false, aciertos: n ? score.detalle.circs : null,
    });
    main.querySelector('#res-real').innerHTML = htmlResultadoReal(res, state.config);
    editor.refrescar({ comparar: n ? resEsc : null });
  });
}

// ---------- Clasificación general ----------
// Se lee de un documento precalculado (clasificacion/general) que actualiza el creador al publicar
// resultados: así cada visita cuesta 1 lectura y no una por participante.

async function paginaGeneral(main, vivo) {
  const cfg = state.config;
  if (plazoAbierto() && !state.isAdmin) {
    main.innerHTML = `<div class="card aviso"><h1>${t('cl.titulo')}</h1>${t('cl.antes', { fecha: esc(fmtFecha(cfg.deadline)) })}</div>`;
    return;
  }
  main.innerHTML = `
    <div class="layout-ranking">
      <div class="card" id="tabla"><div class="loading">${t('gen.cargando')}</div></div>
      <aside class="lateral"><div class="card" id="res-real"></div><div class="card" id="media"></div></aside>
    </div>`;
  let res = null;
  let cl = null;
  const pintar = () => {
    if (!vivo()) return;
    main.querySelector('#res-real').innerHTML = htmlResultadoReal(res, cfg);
    if (!cl) {
      main.querySelector('#tabla').innerHTML = `<h1>${t('cl.titulo')}</h1><p class="muted">${t('cl.noCalculada')}</p>
        ${state.isAdmin ? `<button class="btn small" id="btn-recalc">${t('cl.recalcular')}</button>` : ''}`;
      main.querySelector('#btn-recalc')?.addEventListener('click', () => recalcularGeneral(cfg).catch((e) => toast(mensajeError(e), 'error')));
      return;
    }
    const filas = cl.filas || [];
    const conPuntos = cl.conPuntos ?? (cl.escrutadas || 0) > 0;
    const propia = state.user && filas.findIndex((f) => f.id === state.user.uid);
    const nota = t('cl.nota', { fecha: esc(fmtCorto(cl.actualizado)) })
      + (propia >= 0 ? ` <b>${t('cl.posicion', { n: propia + 1 })}</b>` : '')
      + (cl.definitivo ? '' : ` ${notaProvisional(res, cfg)}`);
    main.querySelector('#tabla').innerHTML = htmlTablaRanking(filas, cfg, {
      titulo: t('cl.titulo'), conPuntos, provisional: conPuntos && !cl.definitivo, uidPropio: state.user?.uid, nota,
    }) + (state.isAdmin ? `<p><button class="btn small" id="btn-recalc">${t('cl.recalcular')}</button></p>` : '');
    main.querySelector('#btn-recalc')?.addEventListener('click', async () => {
      try { await recalcularGeneral(cfg); toast(t('cl.recalculada'), 'ok'); } catch (e) { toast(mensajeError(e), 'error'); }
    });
    main.querySelector('#media').innerHTML = cl.media && Object.keys(cl.media).length
      ? htmlResumen(null, cfg, { totales: cl.media, titulo: t('cl.media', { n: cl.completas || filas.length }), progreso: false, mapa: false })
      : '';
    main.querySelectorAll('#tabla tr[data-href]').forEach((tr) => tr.addEventListener('click', (e) => { if (!e.target.closest('a')) location.hash = tr.dataset.href; }));
  };
  onCleanup(onSnapshot(doc(db, 'clasificacion', 'general'), (s) => { cl = s.exists() ? s.data() : null; pintar(); }, () => pintar()));
  escucharResultados((r) => { res = r; pintar(); });
}

// ---------- Ayuda y privacidad ----------

function paginaAyuda(main) {
  main.innerHTML = `<div class="card prosa">${t('ayuda.html', { fecha: esc(fmtFecha(state.config.deadline)) })}</div>`;
}

function paginaPrivacidad(main) {
  main.innerHTML = `<div class="card prosa">${t('privacidad.html')}</div>`;
}
