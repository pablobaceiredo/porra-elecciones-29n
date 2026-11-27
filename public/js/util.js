import { locale, idioma } from './i18n.js';

export const TZ = 'Europe/Madrid';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/** Quita tildes y pasa a minúsculas, para búsquedas. */
export function normalizar(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function toDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v.toDate === 'function') return v.toDate();
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Partes de una fecha en hora peninsular (siempre con un formato numérico fiable). */
function partes(d) {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  const g = (t) => p.find((x) => x.type === t)?.value;
  const dias = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    dia: Number(g('day')), mes: Number(g('month')), anio: Number(g('year')), hora: g('hour'), min: g('minute'), semana: dias[g('weekday')],
  };
}

const EU_DIAS = ['igandea', 'astelehena', 'asteartea', 'asteazkena', 'osteguna', 'ostirala', 'larunbata'];
const EU_MESES = ['urtarrilaren', 'otsailaren', 'martxoaren', 'apirilaren', 'maiatzaren', 'ekainaren', 'uztailaren', 'abuztuaren', 'irailaren', 'urriaren', 'azaroaren', 'abenduaren'];

const GL_DIAS = ['domingo', 'luns', 'martes', 'mércores', 'xoves', 'venres', 'sábado'];
const GL_MESES = ['xaneiro', 'febreiro', 'marzo', 'abril', 'maio', 'xuño', 'xullo', 'agosto', 'setembro', 'outubro', 'novembro', 'decembro'];

const soportado = (l) => { try { return Intl.DateTimeFormat.supportedLocalesOf([l]).length > 0; } catch { return false; } };

export function fmtFecha(d) {
  d = toDate(d);
  if (!d) return '—';
  // Muchos navegadores no traen el formato de fecha en euskera ni en gallego: lo construimos a mano.
  if (idioma() === 'eu') {
    const p = partes(d);
    return `${EU_DIAS[p.semana]}, ${EU_MESES[p.mes - 1]} ${p.dia}a, ${p.hora}:${p.min}`;
  }
  if (idioma() === 'gl') {
    const p = partes(d);
    return `${GL_DIAS[p.semana]}, ${p.dia} de ${GL_MESES[p.mes - 1]}, ${p.hora}:${p.min}`;
  }
  return d.toLocaleString(soportado(locale()) ? locale() : 'es-ES', {
    timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
}

export function fmtCorto(d) {
  d = toDate(d);
  if (!d) return '—';
  const p = partes(d);
  return `${String(p.dia).padStart(2, '0')}/${String(p.mes).padStart(2, '0')} ${p.hora}:${p.min}`;
}

export function cuentaAtras(ms) {
  if (ms <= 0) return '0 min';
  const min = Math.floor(ms / 60000);
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
}

/** Desfase (ms) de una zona horaria respecto a UTC en un instante dado. */
function tzOffsetMs(date, tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date);
  const g = (t) => Number(parts.find((p) => p.type === t).value);
  const asUTC = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second'));
  return asUTC - Math.floor(date.getTime() / 1000) * 1000;
}

/** 'YYYY-MM-DDTHH:mm' interpretado como hora peninsular → Date. */
export function madridLocalToDate(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(str || '');
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const off = tzOffsetMs(new Date(guess), TZ);
  return new Date(guess - off);
}

/** Date → 'YYYY-MM-DDTHH:mm' en hora peninsular (para <input type="datetime-local">). */
export function dateToMadridLocal(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }).formatToParts(date);
  const g = (t) => parts.find((p) => p.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`;
}

let toastTimer;
export function toast(msg, tipo = 'info') {
  const el = document.getElementById('toast');
  if (!el) return alert(msg);
  el.textContent = msg;
  el.className = `toast ${tipo}`;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, tipo === 'error' ? 6000 : 3000);
}

export function descargarJSON(nombre, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* sin almacenamiento */ } },
};
