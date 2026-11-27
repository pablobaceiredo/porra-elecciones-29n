import {
  auth, db, login, logout, entrarAnonimo, esAdmin, onAuthStateChanged, doc, getDoc, setDoc, deleteDoc,
  onSnapshot, serverTimestamp,
} from './firebase.js';
import { normalizarConfig } from './defaults.js';
import {
  puntuar, resumenPorra, limpiarEscanos, circsEscrutadas, igualReparto,
} from './scoring.js';
import { crearEditor } from './editor.js';
import {
  htmlResumen, htmlDesglose, htmlReglas, htmlTablaRanking,
} from './vistas.js';
import {
  esc, toast, fmtFecha, fmtCorto, toDate, cuentaAtras, ls,
} from './util.js';
import { paginaAdmin, recalcularGeneral } from './admin.js';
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
  pintarCabecera();
  if (!listo.config) { listo.config = true; arrancar(); }
}, (err) => {
  console.error(err);
  toast(`No se pudo leer la configuración: ${err.message}`, 'error');
  if (!listo.config) { listo.config = true; arrancar(); }
});

onAuthStateChanged(auth, async (u) => {
  state.user = u;
  state.isAdmin = await esAdmin(u);
  pintarCabecera();
  if (!listo.auth) { listo.auth = true; arrancar(); } else route();
});

function arrancar() { if (listo.config && listo.auth) route(); }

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
  if (state.dirty && !confirm('Tienes cambios sin guardar. ¿Salir igualmente?')) {
    history.replaceState(null, '', hashActual);
    return;
  }
  hashActual = location.hash;
  route();
});

setInterval(pintarCuentaAtras, 30000);

// ---------- Cabecera ----------

function pintarCabecera() {
  const nav = document.getElementById('nav');
  const links = [['', 'Mi porra'], ['grupos', 'Grupos'], ['ranking', 'Clasificación'], ['reglas', 'Reglas'], ['ayuda', 'Ayuda']];
  if (state.isAdmin) links.push(['admin', 'Admin']);
  const seg = seccionActual() === 'g' ? 'grupos' : seccionActual();
  nav.innerHTML = links.map(([h, t]) => `<a href="${h === 'admin' ? '#admin' : `#/${h}`}" class="${seg === h ? 'activo' : ''}">${t}</a>`).join('');
  document.querySelector('.brand').innerHTML = esc(state.config.titulo).replace(/(\S+)$/, '<strong>$1</strong>');

  const ub = document.getElementById('user-box');
  // Los que entran solo con su nombre (anónimos) no tienen "Salir": perderían el acceso a su porra.
  if (state.user && !state.user.isAnonymous) {
    ub.innerHTML = `<span class="uname">${esc(state.user.displayName || state.user.email)}</span><button class="btn-link" id="btn-logout">Salir</button>`;
    ub.querySelector('#btn-logout').onclick = async () => {
      if (state.dirty && !confirm('Tienes cambios sin guardar. ¿Salir igualmente?')) return;
      state.dirty = false;
      await logout();
    };
  } else {
    ub.innerHTML = `<button class="btn small" id="btn-google">${state.user ? 'Vincular con Google' : 'Entrar con Google'}</button>`;
    ub.querySelector('#btn-google').onclick = entrarGoogle;
  }
  pintarCuentaAtras();
}

function pintarCuentaAtras() {
  const el = document.getElementById('countdown');
  const dl = state.config.deadline;
  const resta = dl.getTime() - Date.now();
  el.className = `countdown ${resta > 0 ? (resta < 3 * 3600e3 ? 'urgente' : '') : 'cerrado'}`;
  el.innerHTML = resta > 0
    ? `Cierre de porras: <b>${esc(fmtFecha(dl))}</b> (hora peninsular) · quedan <b>${cuentaAtras(resta)}</b>`
    : `Plazo cerrado el ${esc(fmtFecha(dl))}. ¡Que gane el mejor!`;
}

const CLAVE_NOMBRE = 'porra-nombre';
/** Botones para entrar (Google o solo con nombre). Usar con conectarEntrar(). */
export function htmlEntrar() {
  return `<p><button class="btn primary grande" data-entrar="google">Entrar con Google</button></p>
    <p class="muted">Con tu cuenta de Google podrás cambiar tu porra desde cualquier móvil u ordenador hasta el cierre.</p>
    <details class="sin-google">
      <summary>¿No tienes cuenta de Google? Entra solo con tu nombre</summary>
      <form class="form-nombre" data-entrar="nombre">
        <input name="nombre" maxlength="40" placeholder="Tu nombre" autocomplete="nickname" required>
        <button class="btn" type="submit">Entrar</button>
      </form>
      <p class="muted">Ojo: así tu porra queda ligada a este móvil/navegador y solo podrás modificarla desde él.</p>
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
      toast(`No se pudo entrar: ${mensajeError(err)}`, 'error');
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
      toast('Listo: tu porra queda guardada en tu cuenta de Google', 'ok');
      route();
    }
  } catch (e) {
    console.error(e);
    toast(`No se pudo entrar con Google: ${e.code || e.message}`, 'error');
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
  main.innerHTML = '<div class="loading">Cargando…</div>';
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
  if (e?.code === 'permission-denied') return 'No tienes permiso para esto (¿ha cerrado el plazo o no has iniciado sesión?).';
  if (e?.code === 'unavailable') return 'Sin conexión con el servidor. Inténtalo de nuevo.';
  return e?.message || String(e);
}

// ---------- Páginas ----------

function paginaReglas(main) {
  main.innerHTML = `<div class="card pagina-reglas">
    <h1>Reglas</h1>
    <p>Rellena el reparto de escaños de cada una de las ${state.config.circunscripciones.length} circunscripciones; la suma forma tu hemiciclo.
    Puedes modificar tu porra tantas veces como quieras hasta el <b>${esc(fmtFecha(state.config.deadline))}</b> (hora peninsular). Después la verán los miembros de tus grupos, y todo el mundo si activas la clasificación general.</p>
    <h2>Puntuación</h2>
    ${htmlReglas(state.config)}
  </div>`;
}

async function paginaInicio(main, vivo) {
  const cfg = state.config;
  if (!state.user) {
    main.innerHTML = `<div class="hero card">
      <h1>${esc(cfg.titulo)}</h1>
      <p class="lead">Elecciones generales del domingo 29 de noviembre. Predice el reparto de escaños en cada circunscripción, forma tu hemiciclo y compite con los demás.</p>
      ${plazoAbierto()
    ? `<p>Tienes hasta el <b>${esc(fmtFecha(cfg.deadline))}</b> (hora peninsular).</p>${htmlEntrar()}`
    : '<p>El plazo ha terminado. <a href="#/ranking">Ver la clasificación</a>.</p>'}
      <div class="pasos">
        <div><b>1.</b> Reparte los escaños de las 52 circunscripciones.</div>
        <div><b>2.</b> Crea un grupo o únete al de tus amigos con su enlace.</div>
        <div><b>3.</b> La noche electoral, sigue el ranking en directo.</div>
      </div>
      <p><a href="#/ayuda">¿Cómo funciona?</a> · <a href="#/reglas">¿Cómo se puntúa?</a></p>
      <p class="credito">Una porra creada por <b>Pablo Baceiredo Macho</b></p>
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
    main.innerHTML = '<div class="card error">El administrador ha bloqueado tu participación en la porra.</div>';
    return;
  }
  if (!state.configExiste) {
    main.innerHTML = '<div class="card aviso">La porra todavía no está abierta: el administrador tiene que publicar la configuración.</div>';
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
          <h1>Mi porra</h1>
          <p class="muted" id="estado-guardado"></p>
          <p class="muted" id="grupo-info"></p>
        </div>
        <div class="opciones">
          <label class="campo">Nombre en el ranking
            <input id="nombre" maxlength="40" value="${esc(nombre)}" autocomplete="nickname">
          </label>
          <label class="check"><input type="checkbox" id="general" ${existente?.general ? 'checked' : ''}> Aparecer en la clasificación general</label>
        </div>
      </div>
      ${ls.get('bienvenida-vista') ? '' : `<div class="card bienvenida">
        <button class="btn-link cerrar" id="btn-bienvenida" aria-label="Cerrar">✕</button>
        <h2>👋 ¡Bienvenido/a!</h2>
        <ol>
          <li>Abre cada provincia y reparte sus escaños con <b>+</b>/<b>−</b>, o pon % de voto y pulsa «Aplicar D'Hondt».</li>
          <li>El hemiciclo y el mapa se van rellenando. Pulsa una provincia del mapa para ir a ella.</li>
          <li>Pulsa <b>Guardar porra</b>. Puedes cambiarla cuantas veces quieras hasta el ${esc(fmtFecha(state.config.deadline))}.</li>
          <li>En <a href="#/grupos">Grupos</a> crea uno para tus amigos o únete con su enlace.</li>
        </ol>
        <p class="muted">Más detalles en <a href="#/ayuda">Ayuda</a> y <a href="#/reglas">Reglas</a>.</p>
      </div>`}
      ${recuperado ? '<div class="card aviso">Hemos recuperado cambios que no llegaste a guardar. Revísalos y pulsa «Guardar porra».</div>' : ''}
      ${state.user.isAnonymous ? `<div class="card aviso fila-tools">
        <span>Has entrado sin cuenta: tu porra solo se puede modificar desde este móvil/navegador.</span>
        <button class="btn small" id="btn-vincular">Vincular con Google</button>
      </div>` : ''}
      <div class="layout-2">
        <aside class="lateral"><div id="resumen" class="card sticky"></div></aside>
        <div>
          <p class="ayuda">Abre cada circunscripción y reparte sus escaños con <b>+</b>/<b>−</b>, o usa «Calcular con % de voto» para que se apliquen la barrera y D'Hondt automáticamente.</p>
          <div id="editor"></div>
          ${existente ? '<p class="borrar-porra"><button class="btn-link peligro" id="btn-borrar">Borrar mi porra</button></p>' : ''}
        </div>
      </div>
      <div class="savebar">
        <span id="dirty-msg"></span>
        <button class="btn" id="btn-siguiente">Siguiente incompleta</button>
        <button class="btn primary" id="btn-guardar">Guardar porra</button>
      </div>
    </div>`;

  const $ = (s) => main.querySelector(s);
  const inputNombre = $('#nombre');
  let ultimoGuardado = existente;

  misGrupos().then((gs) => {
    if (!vivo()) return;
    $('#grupo-info').innerHTML = gs.length
      ? `Tus grupos: ${gs.map((g) => `<a href="#/g/${encodeURIComponent(g.id)}">${esc(g.nombre)}</a>`).join(', ')}`
      : 'Aún no estás en ningún grupo. <a href="#/grupos">Crea uno o únete</a>.';
  }).catch(() => {});
  $('#btn-bienvenida')?.addEventListener('click', (e) => { ls.set('bienvenida-vista', true); e.target.closest('.bienvenida').remove(); });

  function pintarEstado() {
    const r = resumenPorra(escanos, state.config);
    $('#resumen').innerHTML = htmlResumen(escanos, state.config);
    $('#estado-guardado').innerHTML = ultimoGuardado
      ? `Guardada el ${esc(fmtCorto(ultimoGuardado.actualizado))}${ultimoGuardado.completa ? ' · completa ✓' : ' · <span class="warn">incompleta</span>'}`
      : 'Todavía no has guardado tu porra.';
    $('#dirty-msg').innerHTML = state.dirty
      ? '<span class="warn">● Cambios sin guardar</span>'
      : (ultimoGuardado ? '<span class="ok">✓ Guardada</span>' : '');
    $('#dirty-msg').title = `${r.completas}/${r.total} circunscripciones completas`;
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
    if (!nom) { toast('Pon un nombre para el ranking', 'error'); inputNombre.focus(); return; }
    if (!plazoAbierto()) { toast('El plazo ya ha terminado', 'error'); return; }
    const limpio = limpiarEscanos(escanos, state.config);
    const r = resumenPorra(limpio, state.config);
    if (!r.completa && !confirm(`Te faltan ${r.total - r.completas} circunscripciones por completar. ¿Guardar igualmente? Podrás seguir editándola hasta el cierre.`)) return;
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
      toast(r.completa ? '¡Porra guardada!' : 'Porra guardada (incompleta)', 'ok');
    } catch (e) {
      console.error(e);
      toast(`No se pudo guardar: ${mensajeError(e)}`, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  $('#btn-borrar')?.addEventListener('click', async () => {
    if (!confirm('¿Seguro que quieres borrar tu porra? No se puede deshacer.')) return;
    try {
      await deleteDoc(ref);
      ls.del(claveBorrador);
      setDirty(false);
      toast('Porra borrada', 'ok');
      route();
    } catch (e) { toast(mensajeError(e), 'error'); }
  });

  // Si el plazo vence con la página abierta, pasamos a modo lectura.
  const t = setInterval(() => {
    if (!plazoAbierto()) {
      clearInterval(t);
      if (state.dirty) toast('El plazo ha terminado: ya no se pueden guardar cambios.', 'error');
      setDirty(false);
      route();
    }
  }, 15000);
  onCleanup(() => clearInterval(t));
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
        main.innerHTML = `<div class="card aviso">Las porras de los demás se podrán ver a partir del ${esc(fmtFecha(state.config.deadline))}.</div>`;
      } else {
        main.innerHTML = `<div class="card"><p>Entra para ver las porras:</p>${htmlEntrar()}</div>`;
        conectarEntrar(main);
      }
      return;
    }
    throw e;
  }
  if (!vivo()) return;
  if (!snap.exists()) {
    main.innerHTML = propia
      ? '<div class="card aviso">No llegaste a enviar porra antes del cierre. ¡Otra vez será! <a href="#/grupos">Ver mis grupos</a>.</div>'
      : '<div class="card aviso">Esta porra no existe (o ha sido eliminada).</div>';
    return;
  }
  const pred = snap.data();
  const r = resumenPorra(pred.escanos, state.config);

  main.innerHTML = `
    <div class="card cabecera-porra">
      <div>
        <h1>${propia ? 'Mi porra' : `Porra de ${esc(pred.nombre)}`}</h1>
        <p class="muted">Guardada el ${esc(fmtCorto(pred.actualizado))} · ${r.completas}/${r.total} circunscripciones completas</p>
      </div>
      <a class="btn" href="javascript:history.back()">← Volver</a>
    </div>
    <div id="puntos"></div>
    <div class="dos-resumenes">
      <div class="card" id="res-pred"></div>
      <div class="card" id="res-real"></div>
    </div>
    <h2>Circunscripciones</h2>
    <div id="editor"></div>`;

  main.querySelector('#res-pred').innerHTML = htmlResumen(pred.escanos, state.config, { titulo: 'Porra', progreso: false });
  const editor = crearEditor(main.querySelector('#editor'), {
    config: state.config, escanos: structuredClone(pred.escanos || {}), readOnly: true,
  });
  conectarMapa(main.querySelector('.dos-resumenes'), editor);

  escucharResultados((res) => {
    if (!vivo()) return;
    const resEsc = res?.escanos || {};
    const n = circsEscrutadas(resEsc, state.config).length;
    const score = puntuar(pred.escanos, resEsc, state.config);
    main.querySelector('#puntos').innerHTML = htmlDesglose(score, state.config);
    main.querySelector('#res-pred').innerHTML = htmlResumen(pred.escanos, state.config, {
      titulo: 'Porra', progreso: false, aciertos: n ? score.detalle.circs : null,
    });
    main.querySelector('#res-real').innerHTML = n
      ? htmlResumen(resEsc, state.config, { titulo: `Resultado ${res?.definitivo ? 'definitivo' : `provisional (${n}/${state.config.circunscripciones.length} circ.)`}`, progreso: false })
      : '<h3>Resultado</h3><p class="muted">Aún no hay resultados.</p>';
    editor.refrescar({ comparar: n ? resEsc : null });
  });
}

// ---------- Clasificación general ----------
// Se lee de un documento precalculado (clasificacion/general) que actualiza el creador al publicar
// resultados: así cada visita cuesta 1 lectura y no una por participante.

async function paginaGeneral(main, vivo) {
  const cfg = state.config;
  if (plazoAbierto() && !state.isAdmin) {
    main.innerHTML = `<div class="card aviso"><h1>Clasificación general</h1>
      <p>La clasificación de todos los participantes se publicará con los resultados, a partir del <b>${esc(fmtFecha(cfg.deadline))}</b>.</p>
      <p>Para aparecer, marca <b>«Aparecer en la clasificación general»</b> en <a href="#/">tu porra</a> y guárdala. Si no lo marcas, solo te verán los miembros de tus grupos.</p></div>`;
    return;
  }
  main.innerHTML = `
    <div class="layout-ranking">
      <div class="card" id="tabla"><div class="loading">Cargando…</div></div>
      <aside class="lateral"><div class="card" id="res-real"></div><div class="card" id="media"></div></aside>
    </div>`;
  let res = null;
  let cl = null;
  const pintar = () => {
    if (!vivo()) return;
    const resEsc = res?.escanos || {};
    const n = circsEscrutadas(resEsc, cfg).length;
    main.querySelector('#res-real').innerHTML = n
      ? htmlResumen(resEsc, cfg, { titulo: res?.definitivo ? 'Resultado definitivo' : `Escrutinio provisional · ${n}/${cfg.circunscripciones.length} circ.`, progreso: false })
      : '<h3>Resultado</h3><p class="muted">Esperando resultados…</p>';
    if (!cl) {
      main.querySelector('#tabla').innerHTML = `<h1>Clasificación general</h1><p class="muted">Todavía no se ha calculado. Se actualiza a medida que llegan los resultados.</p>
        ${state.isAdmin ? '<button class="btn small" id="btn-recalc">Calcular ahora (creador)</button>' : ''}`;
      main.querySelector('#btn-recalc')?.addEventListener('click', () => recalcularGeneral(cfg).catch((e) => toast(mensajeError(e), 'error')));
      return;
    }
    const filas = cl.filas || [];
    const conPuntos = (cl.escrutadas || 0) > 0;
    const propia = state.user && filas.findIndex((f) => f.id === state.user.uid);
    const nota = `Solo aparecen quienes lo han activado en su porra. Actualizada: ${esc(fmtCorto(cl.actualizado))}.`
      + (propia >= 0 ? ` <b>Vas en la posición ${propia + 1}.</b>` : '');
    main.querySelector('#tabla').innerHTML = htmlTablaRanking(filas, cfg, {
      titulo: 'Clasificación general', conPuntos, provisional: conPuntos && !cl.definitivo, uidPropio: state.user?.uid, nota,
    }) + (state.isAdmin ? '<p><button class="btn small" id="btn-recalc">Recalcular ahora (creador)</button></p>' : '');
    main.querySelector('#btn-recalc')?.addEventListener('click', async () => {
      try { await recalcularGeneral(cfg); toast('Clasificación recalculada', 'ok'); } catch (e) { toast(mensajeError(e), 'error'); }
    });
    main.querySelector('#media').innerHTML = cl.media && Object.keys(cl.media).length
      ? htmlResumen(null, cfg, { totales: cl.media, titulo: `La porra media de España (${cl.completas || filas.length})`, progreso: false, mapa: false })
      : '';
    main.querySelectorAll('#tabla tr[data-href]').forEach((tr) => tr.addEventListener('click', (e) => { if (!e.target.closest('a')) location.hash = tr.dataset.href; }));
  };
  onCleanup(onSnapshot(doc(db, 'clasificacion', 'general'), (s) => { cl = s.exists() ? s.data() : null; pintar(); }, () => pintar()));
  escucharResultados((r) => { res = r; pintar(); });
}

// ---------- Ayuda y privacidad ----------

function paginaAyuda(main) {
  const dl = esc(fmtFecha(state.config.deadline));
  main.innerHTML = `<div class="card prosa">
    <h1>Cómo funciona</h1>
    <h2>Si juegas</h2>
    <ol class="reglas">
      <li><b>Entra</b> con tu cuenta de Google (o solo con tu nombre, pero entonces tu porra queda ligada a ese móvil).</li>
      <li><b>Rellena tu porra</b> en «Mi porra»: abre cada una de las 52 circunscripciones y reparte sus escaños. Si prefieres pensar en votos, pon el % de cada partido y pulsa «Aplicar D'Hondt». El hemiciclo y el mapa te enseñan cómo va quedando.</li>
      <li><b>Guárdala</b>. Puedes cambiarla cuantas veces quieras hasta el ${dl} (hora peninsular). Después ya no se puede tocar.</li>
      <li><b>Únete a grupos</b> con el enlace que te pasen tus amigos (o crea el tuyo en «Grupos»). Tienes una sola porra, que compite en todos tus grupos a la vez.</li>
      <li>Si quieres, marca <b>«Aparecer en la clasificación general»</b> para competir con todo el mundo.</li>
      <li><b>La noche electoral</b> se van cargando los resultados por circunscripción y los rankings se actualizan solos. Mira cómo se puntúa en <a href="#/reglas">Reglas</a>.</li>
    </ol>
    <h2>Si organizas un grupo</h2>
    <ol class="reglas">
      <li>En <a href="#/grupos">Grupos</a> escribe un nombre y pulsa <b>Crear grupo</b> (hace falta cuenta de Google). Serás su administrador.</li>
      <li><b>Comparte el enlace de invitación</b> que aparece en la página del grupo. Quien lo abra podrá unirse con un clic.</li>
      <li>Antes del cierre verás quién está en el grupo y quién tiene la porra completa, pero <b>no sus escaños</b> (tú también juegas).</li>
      <li>Puedes <b>expulsar</b> a alguien (podría volver con el enlace), <b>bloquearlo</b> (no podrá volver), nombrar a otros <b>administradores</b>, renombrar o borrar el grupo.</li>
      <li>Al cierre, el grupo tiene su propio ranking con los resultados en directo.</li>
    </ol>
    <p class="muted">Los resultados oficiales, los partidos y la puntuación son los mismos para todos y los gestiona el creador de la app. La porra es un juego sin dinero: no se gestionan apuestas ni premios.</p>
    <p class="credito">© 2026 Pablo Baceiredo Macho · idea, diseño y dirección del proyecto.</p>
  </div>`;
}

function paginaPrivacidad(main) {
  main.innerHTML = `<div class="card prosa">
    <h1>Privacidad</h1>
    <p><b>Responsable:</b> Pablo Baceiredo Macho, creador de la app, que la ofrece de forma gratuita y sin ánimo de lucro. Contacto: <a href="mailto:baceiredopablo@gmail.com">baceiredopablo@gmail.com</a>.</p>
    <p><b>Qué datos se guardan:</b> si entras con Google, tu nombre y email de Google (los gestiona Firebase Authentication, de Google); el nombre que eliges para el ranking; tu porra; y los grupos a los que perteneces. No se usan cookies de publicidad ni analítica.</p>
    <p><b>Para qué:</b> solo para que funcione el juego.</p>
    <p><b>Quién ve qué:</b> hasta el cierre, solo tú ves tu porra. Después, la pueden ver los miembros de tus grupos y, si lo has activado, aparece en la clasificación general con el nombre que elegiste. Los administradores de un grupo ven los nombres de sus miembros y si tienen la porra completa. El creador de la app puede ver todos los datos para administrarla.</p>
    <p><b>Dónde:</b> en Google Firebase (Google Cloud), en servidores de la Unión Europea (Madrid).</p>
    <p><b>Cuánto tiempo:</b> hasta que termine el juego; después se borrarán.</p>
    <p><b>Tus derechos:</b> puedes borrar tu porra desde «Mi porra» hasta el cierre y salir de cualquier grupo cuando quieras. Para cualquier otra petición (acceso, rectificación o supresión de tus datos), escribe a <a href="mailto:baceiredopablo@gmail.com">baceiredopablo@gmail.com</a>.</p>
  </div>`;
}
