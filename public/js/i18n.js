// Traducciones: castellano, català, euskara, galego, English.
import { TEXTOS, CCAA } from './textos.js';

export const IDIOMAS = [['es', 'Castellano'], ['ca', 'Català'], ['eu', 'Euskara'], ['gl', 'Galego'], ['en', 'English']];
const LOCALES = {
  es: 'es-ES', ca: 'ca-ES', eu: 'eu-ES', gl: 'gl-ES', en: 'en-GB',
};

function detectar() {
  try { const g = localStorage.getItem('idioma'); if (g && LOCALES[g]) return g; } catch { /* sin almacenamiento */ }
  for (const l of navigator.languages || [navigator.language || 'es']) {
    const c = l.toLowerCase().split('-')[0];
    if (c === 'va') return 'ca';
    if (LOCALES[c]) return c;
  }
  return 'en';
}

let actual = detectar();
document.documentElement.lang = actual;

export const idioma = () => actual;
export const locale = () => LOCALES[actual];

export function setIdioma(c) {
  if (!LOCALES[c]) return;
  actual = c;
  try { localStorage.setItem('idioma', c); } catch { /* sin almacenamiento */ }
  document.documentElement.lang = c;
}

/** Texto traducido; {var} se sustituye por vars.var. Si falta, castellano; si tampoco, la clave. */
export function t(clave, vars = {}) {
  const s = TEXTOS[actual]?.[clave] ?? TEXTOS.es[clave] ?? clave;
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}

/** Nombre de una comunidad autónoma en el idioma actual. */
export const nombreCcaa = (n) => CCAA[actual]?.[n] ?? n;

/** Nombre de un bloque: se traduce si sigue llamándose como por defecto. */
export function nombreBloque(b) {
  const clave = `bloque.${b.id}`;
  return TEXTOS.es[clave] === b.nombre ? t(clave) : b.nombre;
}
