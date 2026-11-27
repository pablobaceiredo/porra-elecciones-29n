import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, serverTimestamp, Timestamp, deleteField, increment,
} from 'firebase/firestore';

// Uso: node tests/reglas.test.mjs firestore.rules  (dentro de firebase emulators:exec)
const env = await initializeTestEnvironment({
  projectId: 'demo-porra',
  firestore: { rules: readFileSync(process.argv[2], 'utf8'), host: '127.0.0.1', port: 8080 },
});
const porra = (uid, extra = {}) => ({
  uid, nombre: uid.toUpperCase(), escanos: { soria: { PP: 1, PSOE: 1 } }, completa: true,
  creado: serverTimestamp(), actualizado: serverTimestamp(), ...extra,
});
const grupo = (creador, extra = {}) => ({
  nombre: 'Uni', creador, admins: [creador], baneados: [], creado: serverTimestamp(),
  miembros: { [creador]: { nombre: creador.toUpperCase(), desde: Date.now() } }, ...extra,
});
async function sembrar(deadline) {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'config/main'), { deadline: Timestamp.fromDate(deadline) });
    await setDoc(doc(db, 'grupos/g1'), grupo('a', { miembros: { a: { nombre: 'A', desde: 1 }, b: { nombre: 'B', desde: 1 } }, baneados: ['malo'] }));
    for (const u of ['a', 'b', 'c']) await setDoc(doc(db, `predicciones/${u}`), porra(u, { general: u !== 'c' }));
  });
}
const G = { firebase: { sign_in_provider: 'google.com' } };
const user = (uid) => env.authenticatedContext(uid, G).firestore();
const anonimo = (uid) => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const sup = () => env.authenticatedContext('super', { ...G, email: 'baceiredopablo@gmail.com', email_verified: true }).firestore();
const nadie = () => env.unauthenticatedContext().firestore();
let ok = 0; let ko = 0;
async function t(n, p) { try { await p; ok++; console.log('OK  ', n); } catch (e) { ko++; console.log('FAIL', n, '→', e.message.split('\n')[0]); } }
const ent = (n) => ({ nombre: n, desde: Date.now(), completa: true });

await sembrar(new Date(Date.now() + 86400e3));
console.log('--- plazo abierto');
await t('guardar porra con general=true', assertSucceeds(setDoc(doc(user('d'), 'predicciones/d'), porra('d', { general: true }))));
await t('guardar porra con campo raro falla', assertFails(setDoc(doc(user('d'), 'predicciones/d'), porra('d', { grupo: 'x' }))));
await t('a NO lee la porra de b', assertFails(getDoc(doc(user('a'), 'predicciones/b'))));
await t('usuario Google crea grupo', assertSucceeds(setDoc(doc(user('x'), 'grupos/g2'), grupo('x'))));
await t('anónimo NO crea grupo', assertFails(setDoc(doc(anonimo('y'), 'grupos/g3'), grupo('y'))));
await t('NO crear grupo poniendo a otro de admin', assertFails(setDoc(doc(user('x'), 'grupos/g4'), grupo('x', { admins: ['zz'] }))));
await t('cualquiera lee un grupo por código', assertSucceeds(getDoc(doc(nadie(), 'grupos/g1'))));
await t('usuario NO lista grupos', assertFails(getDocs(collection(user('a'), 'grupos'))));
await t('c se une a g1', assertSucceeds(updateDoc(doc(user('c'), 'grupos/g1'), { 'miembros.c': ent('C') })));
await t('anónimo también se puede unir', assertSucceeds(updateDoc(doc(anonimo('an'), 'grupos/g1'), { 'miembros.an': ent('Anon') })));
await t('c actualiza su entrada (completa)', assertSucceeds(updateDoc(doc(user('c'), 'grupos/g1'), { 'miembros.c': { ...ent('C2'), completa: false } })));
await t('c NO mete a otro', assertFails(updateDoc(doc(user('c'), 'grupos/g1'), { 'miembros.zz': ent('Z') })));
await t('c NO renombra el grupo', assertFails(updateDoc(doc(user('c'), 'grupos/g1'), { nombre: 'Hack' })));
await t('c NO se hace admin', assertFails(updateDoc(doc(user('c'), 'grupos/g1'), { admins: ['a', 'c'] })));
await t('baneado NO se une', assertFails(updateDoc(doc(user('malo'), 'grupos/g1'), { 'miembros.malo': ent('M') })));
await t('c se sale', assertSucceeds(updateDoc(doc(user('c'), 'grupos/g1'), { 'miembros.c': deleteField() })));
await t('admin a expulsa y banea a b', assertSucceeds(updateDoc(doc(user('a'), 'grupos/g1'), { 'miembros.b': deleteField(), baneados: ['malo', 'b'] })));
await t('admin a renombra y nombra coadmin', assertSucceeds(updateDoc(doc(user('a'), 'grupos/g1'), { nombre: 'Uni 2', admins: ['a', 'an'] })));
await t('admin NO cambia el creador', assertFails(updateDoc(doc(user('a'), 'grupos/g1'), { creador: 'an' })));
await t('no admin NO borra grupo', assertFails(deleteDoc(doc(user('c'), 'grupos/g1'))));
await t('usuario escribe su lista de grupos', assertSucceeds(setDoc(doc(user('c'), 'usuarios/c'), { grupos: ['g1'] })));
await t('usuario NO escribe la de otro', assertFails(setDoc(doc(user('c'), 'usuarios/a'), { grupos: [] })));
await t('creador lista grupos y lee usuarios', assertSucceeds(Promise.all([getDocs(collection(sup(), 'grupos')), getDoc(doc(sup(), 'usuarios/c'))])));
await t('creador gestiona cualquier grupo', assertSucceeds(updateDoc(doc(sup(), 'grupos/g2'), { nombre: 'Moderado' })));
await t('admin de grupo borra su grupo', assertSucceeds(deleteDoc(doc(user('x'), 'grupos/g2'))));
await t('NADIE lista porras antes del cierre', assertFails(getDocs(query(collection(user('a'), 'predicciones'), where('general', '==', true)))));
await t('usuario NO escribe la clasificación', assertFails(setDoc(doc(user('a'), 'clasificacion/general'), { filas: [] })));
await t('creador escribe la clasificación', assertSucceeds(setDoc(doc(sup(), 'clasificacion/general'), { filas: [] })));
await t('cualquiera lee la clasificación', assertSucceeds(getDoc(doc(nadie(), 'clasificacion/general'))));

await sembrar(new Date(Date.now() - 3600e3));
console.log('--- plazo cerrado');
await t('con sesión lee una porra concreta', assertSucceeds(getDoc(doc(user('zz'), 'predicciones/c'))));
await t('sin sesión NO lee porras', assertFails(getDoc(doc(nadie(), 'predicciones/a'))));
await t('lista las de la clasificación general', assertSucceeds(getDocs(query(collection(user('a'), 'predicciones'), where('general', '==', true)))));
const n = (await getDocs(query(collection(user('a'), 'predicciones'), where('general', '==', true)))).size;
await t(`devuelve solo las 2 con general=true: ${n}`, n === 2 ? Promise.resolve() : Promise.reject(new Error(String(n))));
await t('NO lista todas', assertFails(getDocs(collection(user('a'), 'predicciones'))));
await t('NO modifica tras el cierre', assertFails(setDoc(doc(user('a'), 'predicciones/a'), porra('a'))));
await t('creador lista todas', assertSucceeds(getDocs(collection(sup(), 'predicciones'))));
await t('se puede unir a un grupo tras el cierre', assertSucceeds(updateDoc(doc(user('c'), 'grupos/g1'), { 'miembros.c': ent('C') })));

console.log('--- visitas');
await t('sin sesión crea el contador del día (1 visitante, 1 nuevo)', assertSucceeds(setDoc(doc(nadie(), 'visitas/2026-11-28'), { visitantes: 1, nuevos: 1 })));
await t('otro suma 1 visitante (no nuevo)', assertSucceeds(setDoc(doc(nadie(), 'visitas/2026-11-28'), { visitantes: 2, nuevos: 1 })));
await t('con increment también funciona', assertSucceeds(setDoc(doc(user('a'), 'visitas/2026-11-28'), { visitantes: increment(1), nuevos: increment(1) }, { merge: true })));
await t('NO se puede sumar 2 de golpe', assertFails(setDoc(doc(nadie(), 'visitas/2026-11-28'), { visitantes: 5, nuevos: 2 })));
await t('NO se puede crear empezando en 100', assertFails(setDoc(doc(nadie(), 'visitas/2026-11-29'), { visitantes: 100, nuevos: 0 })));
await t('NO se puede poner un id raro', assertFails(setDoc(doc(nadie(), 'visitas/hola'), { visitantes: 1, nuevos: 0 })));
await t('NO se pueden añadir campos', assertFails(setDoc(doc(nadie(), 'visitas/2026-11-30'), { visitantes: 1, nuevos: 0, x: 1 })));
await t('usuario NO lee las visitas', assertFails(getDoc(doc(user('a'), 'visitas/2026-11-28'))));
await t('creador lee las visitas', assertSucceeds(getDocs(collection(sup(), 'visitas'))));

console.log(`\n${ok} OK, ${ko} FAIL`);
await env.cleanup();
process.exit(ko ? 1 : 0);
