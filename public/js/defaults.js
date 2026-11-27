import { toDate } from './util.js';

// Reparto de escaños del RD 806/2026 de convocatoria: igual que 2023 salvo
// Madrid (37 → 38) y Cádiz (9 → 8). Total: 350.
// ⚠️ Compruébalo contra el BOE antes de abrir la porra; se puede editar desde #admin.
export const CIRCUNSCRIPCIONES = [
  { id: 'almeria', nombre: 'Almería', ccaa: 'Andalucía', escanos: 6 },
  { id: 'cadiz', nombre: 'Cádiz', ccaa: 'Andalucía', escanos: 8 },
  { id: 'cordoba', nombre: 'Córdoba', ccaa: 'Andalucía', escanos: 6 },
  { id: 'granada', nombre: 'Granada', ccaa: 'Andalucía', escanos: 7 },
  { id: 'huelva', nombre: 'Huelva', ccaa: 'Andalucía', escanos: 5 },
  { id: 'jaen', nombre: 'Jaén', ccaa: 'Andalucía', escanos: 5 },
  { id: 'malaga', nombre: 'Málaga', ccaa: 'Andalucía', escanos: 11 },
  { id: 'sevilla', nombre: 'Sevilla', ccaa: 'Andalucía', escanos: 12 },
  { id: 'huesca', nombre: 'Huesca', ccaa: 'Aragón', escanos: 3 },
  { id: 'teruel', nombre: 'Teruel', ccaa: 'Aragón', escanos: 3 },
  { id: 'zaragoza', nombre: 'Zaragoza', ccaa: 'Aragón', escanos: 7 },
  { id: 'asturias', nombre: 'Asturias', ccaa: 'Asturias', escanos: 7 },
  { id: 'baleares', nombre: 'Illes Balears', ccaa: 'Illes Balears', escanos: 8 },
  { id: 'laspalmas', nombre: 'Las Palmas', ccaa: 'Canarias', escanos: 8 },
  { id: 'tenerife', nombre: 'Santa Cruz de Tenerife', ccaa: 'Canarias', escanos: 7 },
  { id: 'cantabria', nombre: 'Cantabria', ccaa: 'Cantabria', escanos: 5 },
  { id: 'albacete', nombre: 'Albacete', ccaa: 'Castilla-La Mancha', escanos: 4 },
  { id: 'ciudadreal', nombre: 'Ciudad Real', ccaa: 'Castilla-La Mancha', escanos: 5 },
  { id: 'cuenca', nombre: 'Cuenca', ccaa: 'Castilla-La Mancha', escanos: 3 },
  { id: 'guadalajara', nombre: 'Guadalajara', ccaa: 'Castilla-La Mancha', escanos: 3 },
  { id: 'toledo', nombre: 'Toledo', ccaa: 'Castilla-La Mancha', escanos: 6 },
  { id: 'avila', nombre: 'Ávila', ccaa: 'Castilla y León', escanos: 3 },
  { id: 'burgos', nombre: 'Burgos', ccaa: 'Castilla y León', escanos: 4 },
  { id: 'leon', nombre: 'León', ccaa: 'Castilla y León', escanos: 4 },
  { id: 'palencia', nombre: 'Palencia', ccaa: 'Castilla y León', escanos: 3 },
  { id: 'salamanca', nombre: 'Salamanca', ccaa: 'Castilla y León', escanos: 4 },
  { id: 'segovia', nombre: 'Segovia', ccaa: 'Castilla y León', escanos: 3 },
  { id: 'soria', nombre: 'Soria', ccaa: 'Castilla y León', escanos: 2 },
  { id: 'valladolid', nombre: 'Valladolid', ccaa: 'Castilla y León', escanos: 5 },
  { id: 'zamora', nombre: 'Zamora', ccaa: 'Castilla y León', escanos: 3 },
  { id: 'barcelona', nombre: 'Barcelona', ccaa: 'Cataluña', escanos: 32 },
  { id: 'girona', nombre: 'Girona', ccaa: 'Cataluña', escanos: 6 },
  { id: 'lleida', nombre: 'Lleida', ccaa: 'Cataluña', escanos: 4 },
  { id: 'tarragona', nombre: 'Tarragona', ccaa: 'Cataluña', escanos: 6 },
  { id: 'alicante', nombre: 'Alicante/Alacant', ccaa: 'Comunitat Valenciana', escanos: 12 },
  { id: 'castellon', nombre: 'Castellón/Castelló', ccaa: 'Comunitat Valenciana', escanos: 5 },
  { id: 'valencia', nombre: 'Valencia/València', ccaa: 'Comunitat Valenciana', escanos: 16 },
  { id: 'badajoz', nombre: 'Badajoz', ccaa: 'Extremadura', escanos: 5 },
  { id: 'caceres', nombre: 'Cáceres', ccaa: 'Extremadura', escanos: 4 },
  { id: 'acoruna', nombre: 'A Coruña', ccaa: 'Galicia', escanos: 8 },
  { id: 'lugo', nombre: 'Lugo', ccaa: 'Galicia', escanos: 4 },
  { id: 'ourense', nombre: 'Ourense', ccaa: 'Galicia', escanos: 4 },
  { id: 'pontevedra', nombre: 'Pontevedra', ccaa: 'Galicia', escanos: 7 },
  { id: 'madrid', nombre: 'Madrid', ccaa: 'Comunidad de Madrid', escanos: 38 },
  { id: 'murcia', nombre: 'Murcia', ccaa: 'Región de Murcia', escanos: 10 },
  { id: 'navarra', nombre: 'Navarra', ccaa: 'Navarra', escanos: 5 },
  { id: 'alava', nombre: 'Araba/Álava', ccaa: 'País Vasco', escanos: 4 },
  { id: 'gipuzkoa', nombre: 'Gipuzkoa', ccaa: 'País Vasco', escanos: 6 },
  { id: 'bizkaia', nombre: 'Bizkaia', ccaa: 'País Vasco', escanos: 8 },
  { id: 'larioja', nombre: 'La Rioja', ccaa: 'La Rioja', escanos: 4 },
  { id: 'ceuta', nombre: 'Ceuta', ccaa: 'Ceuta', escanos: 1 },
  { id: 'melilla', nombre: 'Melilla', ccaa: 'Melilla', escanos: 1 },
];

export const BLOQUES = [
  { id: 'izq', nombre: 'Izquierda', color: '#e4572e', puntua: true },
  { id: 'der', nombre: 'Derecha', color: '#2a6fdb', puntua: true },
  { id: 'otros', nombre: 'Otros', color: '#9aa0a6', puntua: false },
];

// Candidaturas al Congreso según el BOE de 3/11/2026 (BOE-A-2026-23103, con la corrección BOE-A-2026-23383).
// ambito: CCAA o ids de circunscripción donde se presenta (null = toda España).
// excluir: CCAA o ids donde NO se presenta.
// alias: nombre con el que se presenta en un territorio; sus escaños suman al partido.
// posicion: orden izquierda → derecha en el hemiciclo. El orden del array se usa para desempatar.
export const PARTIDOS = [
  {
    id: 'PP', siglas: 'PP', nombre: 'Partido Popular', color: '#1d84ce', bloque: 'der', posicion: 15, ambito: null,
    alias: [{ ambito: ['navarra'], siglas: 'UPN-PP', nombre: 'Unión del Pueblo Navarro en coalición con el PP' }],
  },
  {
    id: 'PSOE', siglas: 'PSOE', nombre: 'Partido Socialista', color: '#e30613', bloque: 'izq', posicion: 7, ambito: null,
    alias: [
      { ambito: ['Cataluña'], siglas: 'PSC', nombre: 'Partit dels Socialistes de Catalunya' },
      { ambito: ['País Vasco'], siglas: 'PSE-EE', nombre: 'Partido Socialista de Euskadi' },
      { ambito: ['Galicia'], siglas: 'PSdeG', nombre: 'Partido dos Socialistas de Galicia' },
      { ambito: ['baleares'], siglas: 'PSIB', nombre: 'Partido Socialista de las Islas Baleares' },
      { ambito: ['navarra'], siglas: 'PSN', nombre: 'Partido Socialista de Navarra' },
    ],
  },
  { id: 'VOX', siglas: 'VOX', nombre: 'Vox', color: '#5ab031', bloque: 'der', posicion: 17, ambito: null },
  {
    id: 'FA', siglas: 'FA', nombre: 'Frente Amplio (Sumar, IU, Más Madrid, Comuns…)', color: '#e5007d', bloque: 'izq', posicion: 5,
    ambito: null, excluir: ['teruel', 'ceuta', 'melilla'],
    alias: [
      { ambito: ['Cataluña'], siglas: 'Comuns', nombre: 'Comuns-Front Ampli' },
      { ambito: ['Comunitat Valenciana'], siglas: 'Compromís', nombre: 'Compromís: Front Valencià (Compromís, EUPV, Podem, ERPV)' },
      { ambito: ['Canarias'], siglas: 'UPC', nombre: 'Unidad del Pueblo Canario (NC-BC, Podemos, IU, Sumar)' },
      { ambito: ['baleares'], siglas: 'Ara Més', nombre: 'Ara Més-Front Ampli' },
      { ambito: ['Aragón'], siglas: 'CHA-FA', nombre: 'Chunta Aragonesista-Frente Amplio Aragón' },
      { ambito: ['Galicia'], siglas: 'Fronte Ampla', nombre: 'Frente Amplio-Fronte Ampla' },
      { ambito: ['alava', 'navarra'], siglas: 'Fronte Zabala', nombre: 'Frente Amplio-Fronte Zabala' },
      { ambito: ['asturias'], siglas: 'FA Asturies', nombre: 'Frente Ampliu por Asturies' },
      { ambito: ['Andalucía'], siglas: 'FA Andaluz', nombre: 'Frente Amplio Andaluz' },
    ],
  },
  {
    id: 'PODEMOS', siglas: 'Podemos', nombre: 'Podemos', color: '#6b2e7a', bloque: 'izq', posicion: 3, ambito: null,
    // En Cataluña apoya a ERC; en la C. Valenciana y Canarias va dentro de Compromís y UPC (suman a FA).
    excluir: ['Cataluña', 'Comunitat Valenciana', 'Canarias', 'baleares', 'melilla'],
  },
  {
    id: 'SALF', siglas: 'SALF', nombre: 'Se Acabó La Fiesta', color: '#795548', bloque: 'der', posicion: 16, ambito: null,
    excluir: ['bizkaia', 'gipuzkoa', 'cantabria', 'ciudadreal', 'girona', 'lleida'],
  },
  { id: 'ERC', siglas: 'ERC', nombre: 'Esquerra Republicana (con Podem)', color: '#f5a623', bloque: 'izq', posicion: 6, ambito: ['Cataluña'] },
  { id: 'JUNTS', siglas: 'Junts', nombre: 'Junts per Catalunya', color: '#00b3a7', bloque: 'otros', posicion: 13, ambito: ['Cataluña'] },
  { id: 'BILDU', siglas: 'Bildu', nombre: 'EH Bildu', color: '#a4c400', bloque: 'izq', posicion: 1, ambito: ['País Vasco', 'navarra'] },
  { id: 'PNV', siglas: 'PNV', nombre: 'EAJ-PNV', color: '#1e6b3a', bloque: 'otros', posicion: 10, ambito: ['País Vasco'] },
  { id: 'GBAI', siglas: 'Geroa Bai', nombre: 'Geroa Bai', color: '#d9822b', bloque: 'otros', posicion: 9, ambito: ['navarra'] },
  { id: 'BNG', siglas: 'BNG', nombre: 'Bloque Nacionalista Galego', color: '#76b3dd', bloque: 'izq', posicion: 4, ambito: ['Galicia'] },
  {
    id: 'CC', siglas: 'CC', nombre: 'Coalición Canaria-Primero Canarias', color: '#f2cd00', bloque: 'otros', posicion: 12, ambito: ['Canarias'],
    alias: [
      { ambito: ['laspalmas'], siglas: '1ºCAN-CC', nombre: 'Municipalistas Primero Canarias-Coalición Canaria' },
      { ambito: ['tenerife'], siglas: 'CC-1ºCAN', nombre: 'Coalición Canaria-Municipalistas Primero Canarias' },
    ],
  },
  { id: 'ADELANTE', siglas: 'Adelante', nombre: 'Adelante Andalucía', color: '#2e9e5b', bloque: 'izq', posicion: 2, ambito: ['Andalucía'] },
  { id: 'DRAGO', siglas: 'Drago', nombre: 'Drago Canarias', color: '#00838f', bloque: 'izq', posicion: 2.5, ambito: ['Canarias'] },
  { id: 'TE', siglas: 'TE', nombre: 'Teruel Existe', color: '#0b7a5c', bloque: 'otros', posicion: 8, ambito: ['teruel'] },
  { id: 'SY', siglas: 'Soria Ya', nombre: 'Soria ¡Ya!', color: '#7cb342', bloque: 'otros', posicion: 8.5, ambito: ['soria'] },
  { id: 'OTROS', siglas: 'Otros', nombre: 'Otros partidos', color: '#8d8d8d', bloque: 'otros', posicion: 11, ambito: null },
];

// Tramos: se busca el primero cuyo "hasta" (diferencia máxima en escaños) se cumpla.
export const PUNTUACION = {
  // Circunscripción con el reparto exacto: base + porEscano × escaños (Soria 2, Madrid 38).
  circunscripcion: { base: 0, porEscano: 1 },
  // Por cada partido con los escaños exactos en una circunscripción (solo si tiene alguno).
  partidoCirc: 1,
  partido: [ // escaños totales de cada partido en el Congreso
    { hasta: 0, puntos: 10 },
    { hasta: 1, puntos: 6 },
    { hasta: 2, puntos: 3 },
  ],
  ganador: 5, // partido con más escaños
  orden: { posiciones: 6, puntos: 3, pleno: 5 }, // por posición acertada + bonus si aciertas todas
  bloques: [ // escaños totales de cada bloque que puntúa
    { hasta: 0, puntos: 15 },
    { hasta: 2, puntos: 10 },
    { hasta: 5, puntos: 6 },
    { hasta: 10, puntos: 3 },
  ],
  // Acertar qué bloque (de los que puntúan) llega a la mayoría absoluta, o que ninguno llega.
  mayoriaAbsoluta: 10,
};

export const DEFAULT_CONFIG = {
  titulo: 'Porra 29N',
  // Domingo 29/11/2026 a las 20:00 hora peninsular (CET = UTC+1).
  deadline: new Date('2026-11-29T20:00:00+01:00'),
  umbral: 3,
  mayoria: 176,
  circunscripciones: CIRCUNSCRIPCIONES,
  partidos: PARTIDOS,
  bloques: BLOQUES,
  puntuacion: PUNTUACION,
};

const lista = (v, def) => (Array.isArray(v) && v.length ? v : def);

export function normalizarConfig(data) {
  const d = data || {};
  const p = d.puntuacion || {};
  return {
    titulo: d.titulo || DEFAULT_CONFIG.titulo,
    deadline: toDate(d.deadline) || DEFAULT_CONFIG.deadline,
    umbral: Number.isFinite(d.umbral) ? d.umbral : DEFAULT_CONFIG.umbral,
    mayoria: Number.isFinite(d.mayoria) ? d.mayoria : DEFAULT_CONFIG.mayoria,
    circunscripciones: lista(d.circunscripciones, CIRCUNSCRIPCIONES),
    partidos: lista(d.partidos, PARTIDOS),
    bloques: lista(d.bloques, BLOQUES),
    puntuacion: {
      ...PUNTUACION,
      ...p,
      // Configs antiguas guardaban un número fijo por circunscripción.
      circunscripcion: typeof p.circunscripcion === 'number'
        ? { base: p.circunscripcion, porEscano: 0 }
        : { ...PUNTUACION.circunscripcion, ...(p.circunscripcion || {}) },
      partido: lista(p.partido, PUNTUACION.partido),
      bloques: lista(p.bloques, PUNTUACION.bloques),
      orden: { ...PUNTUACION.orden, ...(p.orden || {}) },
    },
  };
}
