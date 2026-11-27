import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut, signInAnonymously,
  onAuthStateChanged, connectAuthEmulator, linkWithPopup, signInWithCredential,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, deleteDoc, updateDoc,
  collection, onSnapshot, serverTimestamp, Timestamp, deleteField, query, where, arrayUnion, arrayRemove, increment,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { firebaseConfig, USE_EMULATORS } from './firebase-config.js';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

if (USE_EMULATORS) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

export {
  onAuthStateChanged, doc, getDoc, getDocs, setDoc, deleteDoc, updateDoc, collection,
  onSnapshot, serverTimestamp, Timestamp, deleteField, query, where, arrayUnion, arrayRemove, increment,
};

/**
 * Pregunta a Firestore si el usuario es admin: bloqueados/{id} solo lo puede leer
 * el admin (o el propio uid, y ningún uid real se llama así). Así la lista de
 * emails de admin vive solo en firestore.rules y no se publica en el JS.
 */
export async function esAdmin(user) {
  if (!user || user.isAnonymous) return false;
  try {
    await getDoc(doc(db, 'bloqueados', 'comprobacion-admin'));
    return true;
  } catch {
    return false;
  }
}

/**
 * Entrar con Google. Si el usuario ya había entrado solo con su nombre (cuenta anónima),
 * se vincula esa cuenta a Google conservando el mismo uid, así que no pierde su porra.
 * Devuelve true si la sesión cambió sin que salte onAuthStateChanged (vinculación).
 */
export async function login() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const actual = auth.currentUser;
  try {
    if (actual?.isAnonymous) {
      try {
        await linkWithPopup(actual, provider);
        await actual.reload();
        return true;
      } catch (e) {
        // Esa cuenta de Google ya existía en la porra: entramos con ella.
        if (e.code === 'auth/credential-already-in-use' || e.code === 'auth/email-already-in-use') {
          const cred = GoogleAuthProvider.credentialFromError(e);
          if (cred) { await signInWithCredential(auth, cred); return false; }
        }
        throw e;
      }
    }
    await signInWithPopup(auth, provider);
    return false;
  } catch (e) {
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return false;
    }
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return false;
    throw e;
  }
}

export const logout = () => signOut(auth);

/** Participantes: sin cuenta. Firebase les da un id anónimo que se queda en este navegador. */
export const entrarAnonimo = () => signInAnonymously(auth);
