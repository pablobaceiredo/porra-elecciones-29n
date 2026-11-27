// Grupos («ligas»): cualquiera con cuenta de Google puede crear uno e invitar con un enlace.
// Una porra por persona; cada persona puede estar en varios grupos.
//   grupos/{id}: { nombre, creador, admins: [uid], miembros: { uid: { nombre, desde, completa } }, baneados: [uid] }
//   usuarios/{uid}: { grupos: [id] }   (para listar «Mis grupos»)
import {
  db, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp, deleteField, arrayUnion, arrayRemove,
} from './firebase.js';
import {
  resumenPorra, porraMedia, circsEscrutadas, compararRanking,
} from './scoring.js';
import { htmlResumen, htmlTablaRanking, filaRanking } from './vistas.js';
import { esc, toast, fmtFecha, normalizar } from './util.js';
import {
  state, plazoAbierto, mensajeError, entrarGoogle, htmlEntrar, conectarEntrar,
} from './app.js';

export const enlaceGrupo = (id) => `${location.origin}/?g=${encodeURIComponent(id)}`;

function codigoGrupo(nombre) {
  const slug = normalizar(nombre).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 16) || 'grupo';
  const azar = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
  return `${slug}-${azar}`;
}

/** Extrae el código de grupo de un enlace pegado o de un código suelto. */
function codigoDeTexto(t) {
  const s = (t || '').trim();
  try { const u = new URL(s); return u.searchParams.get('g') || u.hash.replace(/^#\/g\//, '') || null; } catch { /* no es URL */ }
  return s.replace(/^.*[?&]g=/, '') || null;
}

async function miPorra() {
  if (!state.user) return null;
  try { const s = await getDoc(doc(db, 'predicciones', state.user.uid)); return s.exists() ? s.data() : null; } catch { return null; }
}

/** Grupos en los que sigue estando el usuario (los que le expulsaron se descartan). */
export async function misGrupos() {
  if (!state.user) return [];
  const uid = state.user.uid;
  const u = await getDoc(doc(db, 'usuarios', uid)).catch(() => null);
  const ids = u?.exists() ? (u.data().grupos || []) : [];
  const grupos = await Promise.all(ids.map((id) => getDoc(doc(db, 'grupos', id)).then((s) => (s.exists() ? { id, ...s.data() } : null)).catch(() => null)));
  return grupos.filter((g) => g && (g.miembros?.[uid] || g.admins?.includes(uid)));
}

async function apuntarEnMiLista(id, quitar = false) {
  await setDoc(doc(db, 'usuarios', state.user.uid), { grupos: quitar ? arrayRemove(id) : arrayUnion(id) }, { merge: true });
}

export async function unirseAGrupo(id) {
  const p = await miPorra();
  const nombre = (p?.nombre || state.user.displayName || 'Sin nombre').slice(0, 40);
  await updateDoc(doc(db, 'grupos', id), {
    [`miembros.${state.user.uid}`]: { nombre, desde: Date.now(), completa: !!p?.completa },
  });
  await apuntarEnMiLista(id);
}

/** Tras guardar la porra: actualiza nombre y «completa» en cada grupo del usuario. */
export async function actualizarMisEntradas(nombre, completa) {
  const uid = state.user.uid;
  for (const g of await misGrupos()) {
    if (!g.miembros?.[uid]) continue;
    await updateDoc(doc(db, 'grupos', g.id), {
      [`miembros.${uid}`]: { nombre: nombre.slice(0, 40), desde: g.miembros[uid].desde || Date.now(), completa },
    }).catch((e) => console.warn('No se pudo actualizar el grupo', g.id, e));
  }
}

// ---------- Mis grupos ----------

export async function paginaMisGrupos(main, vivo) {
  if (!state.user) {
    main.innerHTML = `<div class="card hero"><h1>Grupos</h1>
      <p class="lead">Crea un grupo para competir con tus amigos, familia o compañeros, o únete a uno con el enlace que te pasen.</p>
      ${htmlEntrar()}</div>`;
    conectarEntrar(main);
    return;
  }
  const grupos = await misGrupos();
  if (!vivo()) return;
  const uid = state.user.uid;
  const anonimo = state.user.isAnonymous;
  main.innerHTML = `
    <div class="card">
      <h1>Mis grupos</h1>
      ${grupos.length ? `<ul class="lista-grupos">${grupos.map((g) => `<li>
          <a href="#/g/${encodeURIComponent(g.id)}"><b>${esc(g.nombre)}</b></a>
          <span class="muted">${Object.keys(g.miembros || {}).length} participantes</span>
          ${g.admins?.includes(uid) ? '<span class="tag">admin</span>' : ''}
        </li>`).join('')}</ul>` : '<p class="muted">Todavía no estás en ningún grupo.</p>'}
    </div>
    <div class="dos-columnas">
      <div class="card">
        <h2>Crear un grupo</h2>
        ${anonimo
    ? '<p>Para crear un grupo necesitas entrar con Google (así no pierdes el control del grupo si cambias de móvil).</p><button class="btn" id="btn-vincular">Vincular con Google</button>'
    : `<p class="muted">Serás su administrador: podrás invitar con un enlace, ver quién ha completado la porra y expulsar o bloquear a gente.</p>
        <form id="form-crear" class="fila-botones">
          <input id="nombre-grupo" class="input-grupo" maxlength="40" placeholder="Nombre (p. ej. Amigos de la uni)" required>
          <button class="btn primary" type="submit">Crear grupo</button>
        </form>`}
      </div>
      <div class="card">
        <h2>Unirme a un grupo</h2>
        <p class="muted">Pega el enlace de invitación que te han pasado.</p>
        <form id="form-unir" class="fila-botones">
          <input id="codigo-grupo" class="input-grupo" placeholder="https://…/?g=…" required>
          <button class="btn" type="submit">Ir al grupo</button>
        </form>
      </div>
    </div>`;
  main.querySelector('#btn-vincular')?.addEventListener('click', entrarGoogle);
  main.querySelector('#form-crear')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = main.querySelector('#nombre-grupo').value.trim();
    if (!nombre) return;
    const id = codigoGrupo(nombre);
    const p = await miPorra();
    try {
      await setDoc(doc(db, 'grupos', id), {
        nombre,
        creador: uid,
        admins: [uid],
        baneados: [],
        miembros: { [uid]: { nombre: (p?.nombre || state.user.displayName || 'Admin').slice(0, 40), desde: Date.now(), completa: !!p?.completa } },
        creado: serverTimestamp(),
      });
      await apuntarEnMiLista(id);
      toast('Grupo creado. ¡Comparte el enlace!', 'ok');
      location.hash = `#/g/${encodeURIComponent(id)}`;
    } catch (err) { toast(mensajeError(err), 'error'); }
  });
  main.querySelector('#form-unir').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = codigoDeTexto(main.querySelector('#codigo-grupo').value);
    if (id) location.hash = `#/g/${encodeURIComponent(id)}`;
  });
}

// ---------- Página de un grupo ----------

export async function paginaGrupo(main, id, vivo, onCleanup) {
  const ref = doc(db, 'grupos', id);
  let g = null;
  let res = null;
  let porras = null; // tras el cierre: porras de los miembros
  let cargandoPorras = false;
  const cfg = state.config;

  async function cargarPorras() {
    if (cargandoPorras || porras) return;
    cargandoPorras = true;
    const uids = Object.keys(g.miembros || {});
    const docs = await Promise.all(uids.map((u) => getDoc(doc(db, 'predicciones', u)).then((s) => (s.exists() ? { id: u, ...s.data() } : null)).catch(() => null)));
    porras = docs.filter(Boolean);
    cargandoPorras = false;
    pintar();
  }

  function pintar() {
    if (!vivo()) return;
    if (!g) { main.innerHTML = '<div class="card aviso">Este grupo no existe o lo han borrado. Revisa el enlace.</div>'; return; }
    const uid = state.user?.uid;
    const miembros = Object.entries(g.miembros || {}).sort((a, b) => a[1].nombre.localeCompare(b[1].nombre));
    const soyMiembro = !!(uid && g.miembros?.[uid]);
    const soyAdmin = !!(uid && (g.admins?.includes(uid) || state.isAdmin));
    const baneado = !!(uid && g.baneados?.includes(uid));
    const cerrado = !plazoAbierto();
    const verRanking = (cerrado && soyMiembro) || state.isAdmin;

    // Cabecera
    let acciones = '';
    if (!state.user) acciones = `<p>Entra para unirte a este grupo:</p>${htmlEntrar()}`;
    else if (baneado) acciones = '<p class="error">Los administradores de este grupo te han bloqueado.</p>';
    else if (!soyMiembro) acciones = '<button class="btn primary grande" id="btn-unirme">Unirme a este grupo</button>';
    else {
      acciones = `<div class="invitar"><span>Invita con este enlace:</span> <code class="enlace">${esc(enlaceGrupo(id))}</code>
        <button class="btn small" id="btn-copiar">Copiar</button></div>`;
    }

    const filasMiembros = miembros.map(([u, m]) => `<tr data-uid="${esc(u)}">
        <td>${esc(m.nombre)}${g.admins?.includes(u) ? ' <span class="tag">admin</span>' : ''}${u === g.creador ? ' <span class="tag">creador</span>' : ''}</td>
        <td>${m.completa ? '<span class="ok">✓ completa</span>' : '<span class="muted">pendiente</span>'}</td>
        ${soyAdmin ? `<td class="acciones">${u === g.creador ? '' : `
          <button class="btn-link" data-acc="${g.admins?.includes(u) ? 'quitar-admin' : 'hacer-admin'}">${g.admins?.includes(u) ? 'Quitar admin' : 'Hacer admin'}</button>
          <button class="btn-link" data-acc="expulsar">Expulsar</button>
          <button class="btn-link peligro" data-acc="bloquear">Bloquear</button>`}</td>` : ''}
      </tr>`).join('');

    const gestion = soyAdmin ? `<div class="card">
        <h2>Administrar el grupo</h2>
        <div class="fila-botones">
          <button class="btn" id="btn-renombrar">Renombrar</button>
          <button class="btn peligro" id="btn-borrar-grupo">Borrar grupo</button>
        </div>
        ${(g.baneados || []).length ? `<h3>Bloqueados</h3><ul>${g.baneados.map((u) => `<li>${esc(u.slice(0, 8))}… <button class="btn-link" data-desbanear="${esc(u)}">Desbloquear</button></li>`).join('')}</ul>` : ''}
        <p class="muted">Antes del cierre solo ves si cada miembro ha completado su porra, no sus escaños: tú también juegas 😉.</p>
      </div>` : '';

    main.innerHTML = `
      <div class="card cabecera-porra">
        <div>
          <h1>${esc(g.nombre)}</h1>
          <p class="muted">${miembros.length} participantes · ${miembros.filter(([, m]) => m.completa).length} con la porra completa</p>
        </div>
        ${soyMiembro && uid !== g.creador ? '<button class="btn-link peligro" id="btn-salir">Salir del grupo</button>' : ''}
      </div>
      <div class="card">${acciones}</div>
      ${verRanking ? '<div class="layout-ranking"><div class="card" id="ranking-grupo"><div class="loading">Cargando ranking…</div></div><aside class="lateral"><div class="card" id="res-real"></div><div class="card" id="media"></div></aside></div>' : ''}
      ${!cerrado && soyMiembro ? `<div class="card aviso">El ranking del grupo se publica al cierre, el ${esc(fmtFecha(cfg.deadline))}. <a href="#/">Completa tu porra</a>.</div>` : ''}
      <div class="card"><h2>Participantes</h2>
        <div class="scroll-x"><table class="tabla"><tbody>${filasMiembros || '<tr><td class="muted">Nadie todavía</td></tr>'}</tbody></table></div>
      </div>
      ${gestion}`;
    conectarEntrar(main);
    if (verRanking) {
      if (!porras) cargarPorras();
      else pintarRanking();
    }
  }

  function pintarRanking() {
    const el = main.querySelector('#ranking-grupo');
    if (!el || !porras) return;
    const resEsc = res?.escanos || {};
    const n = circsEscrutadas(resEsc, cfg).length;
    const filas = porras.map((p) => filaRanking(p, resEsc, cfg)).sort(compararRanking);
    el.innerHTML = htmlTablaRanking(filas, cfg, {
      titulo: `Ranking · ${esc(g.nombre)}`, conPuntos: n > 0, provisional: n > 0 && !res?.definitivo, uidPropio: state.user?.uid,
    });
    main.querySelector('#res-real').innerHTML = n
      ? htmlResumen(resEsc, cfg, { titulo: res?.definitivo ? 'Resultado definitivo' : `Escrutinio provisional · ${n}/${cfg.circunscripciones.length} circ.`, progreso: false })
      : '<h3>Resultado</h3><p class="muted">Esperando resultados…</p>';
    const completas = porras.filter((p) => resumenPorra(p.escanos, cfg).completa);
    main.querySelector('#media').innerHTML = completas.length
      ? htmlResumen(null, cfg, { totales: porraMedia(completas.map((p) => p.escanos), cfg), titulo: `La porra media del grupo (${completas.length})`, progreso: false, mapa: false })
      : '<p class="muted">Ninguna porra completa en el grupo.</p>';
    el.querySelectorAll('tr[data-href]').forEach((tr) => tr.addEventListener('click', (e) => { if (!e.target.closest('a')) location.hash = tr.dataset.href; }));
  }

  onCleanup(onSnapshot(ref, (s) => {
    const antes = g;
    g = s.exists() ? { id, ...s.data() } : null;
    if (antes && g && Object.keys(antes.miembros || {}).join() !== Object.keys(g.miembros || {}).join()) porras = null;
    pintar();
  }, (e) => { main.innerHTML = `<div class="card error">${esc(mensajeError(e))}</div>`; }));
  onCleanup(onSnapshot(doc(db, 'resultados', 'oficial'), (s) => { res = s.exists() ? s.data() : null; pintarRanking(); }, () => {}));

  const alPulsar = async (e) => {
    const t = e.target.closest('button');
    if (!t || !g) return;
    const uid = state.user?.uid;
    try {
      if (t.id === 'btn-unirme') {
        await unirseAGrupo(id);
        toast(`Te has unido a «${g.nombre}»`, 'ok');
      } else if (t.id === 'btn-copiar') {
        const url = enlaceGrupo(id);
        try { await navigator.clipboard.writeText(url); toast('Enlace copiado', 'ok'); } catch { prompt('Copia el enlace:', url); }
      } else if (t.id === 'btn-salir') {
        if (!confirm(`¿Salir de «${g.nombre}»? Tu porra no se borra.`)) return;
        await updateDoc(ref, { [`miembros.${uid}`]: deleteField() });
        await apuntarEnMiLista(id, true);
        toast('Has salido del grupo', 'ok');
      } else if (t.id === 'btn-renombrar') {
        const nuevo = prompt('Nuevo nombre del grupo:', g.nombre)?.trim();
        if (nuevo && nuevo !== g.nombre) await updateDoc(ref, { nombre: nuevo.slice(0, 40) });
      } else if (t.id === 'btn-borrar-grupo') {
        if (!confirm(`¿Borrar el grupo «${g.nombre}»? Las porras de sus miembros no se borran.`)) return;
        await deleteDoc(ref);
        toast('Grupo borrado', 'ok');
        location.hash = '#/grupos';
      } else if (t.dataset.desbanear) {
        await updateDoc(ref, { baneados: g.baneados.filter((x) => x !== t.dataset.desbanear) });
      } else if (t.dataset.acc) {
        const u = t.closest('tr').dataset.uid;
        const nombre = g.miembros?.[u]?.nombre || u;
        if (t.dataset.acc === 'hacer-admin') await updateDoc(ref, { admins: arrayUnion(u) });
        else if (t.dataset.acc === 'quitar-admin') await updateDoc(ref, { admins: arrayRemove(u) });
        else if (t.dataset.acc === 'expulsar') {
          if (!confirm(`¿Expulsar a ${nombre}? Podrá volver a entrar con el enlace.`)) return;
          await updateDoc(ref, { [`miembros.${u}`]: deleteField(), admins: arrayRemove(u) });
        } else if (t.dataset.acc === 'bloquear') {
          if (!confirm(`¿Bloquear a ${nombre}? Saldrá del grupo y no podrá volver a entrar.`)) return;
          await updateDoc(ref, { [`miembros.${u}`]: deleteField(), admins: arrayRemove(u), baneados: arrayUnion(u) });
        }
      }
    } catch (err) { toast(mensajeError(err), 'error'); }
  };
  main.addEventListener('click', alPulsar);
  onCleanup(() => main.removeEventListener('click', alPulsar));
}

