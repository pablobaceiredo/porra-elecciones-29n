// ⚠️ Pega aquí apiKey, messagingSenderId y appId de tu app web:
// Consola de Firebase → ⚙️ Configuración del proyecto → Tus apps → App web → "Configuración del SDK".
// (Estos datos no son secretos: es normal que estén en el código del navegador.)
export const firebaseConfig = {
  apiKey: 'AIzaSyCbBsPQc1qivYReCv6A4x0QXZNbqvgBRkA',
  // Debe ser el .firebaseapp.com: es el único dominio de vuelta que acepta el cliente OAuth de Google.
  authDomain: 'porra-elecciones.firebaseapp.com',
  projectId: 'porra-elecciones',
  storageBucket: 'porra-elecciones.firebasestorage.app',
  messagingSenderId: '238991434916',
  appId: '1:238991434916:web:7c317aca09fa2054377231',
};

// El email del administrador se configura SOLO en firestore.rules (adminEmails()).

// En localhost la app usa los emuladores (firebase emulators:start).
export const USE_EMULATORS = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
