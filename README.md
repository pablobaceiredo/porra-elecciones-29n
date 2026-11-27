# Porra 29N

© 2026 Pablo Baceiredo Macho — idea, diseño y titularidad. Código desarrollado con la asistencia de Claude (Anthropic). Ver [LICENSE](LICENSE).

Porra pública de las elecciones generales del 29 de noviembre de 2026: cada participante predice el reparto de escaños en las 52 circunscripciones y compite en grupos de amigos y en una clasificación general.

- **Idiomas**: castellano, català, euskara, galego e inglés (selector en la cabecera; textos en `public/js/textos.js`).
- **Jugadores** (`/#/`): entran con Google (o solo con nombre), rellenan su porra (con calculadora D'Hondt, hemiciclo y mapa), se unen a grupos con un enlace y, si quieren, aparecen en la clasificación general.
- **Administradores de grupo** (`/#/grupos`): cualquiera con Google crea un grupo, invita con un enlace, ve quién ha completado la porra (no sus escaños antes del cierre), expulsa/bloquea, nombra coadmins y ve el ranking del grupo.
- **Creador** (`/#admin`, emails en `firestore.rules`): todas las porras y grupos, resultados oficiales, configuración (partidos, plazo, puntuación), clasificación general y copias de seguridad.

Datos en Firestore: `config/main`, `resultados/oficial`, `predicciones/{uid}` (una por persona; `general: true` si sale en la clasificación general), `grupos/{código}` (`miembros`, `admins`, `baneados`), `usuarios/{uid}` (sus grupos), `clasificacion/general` (precalculada al publicar resultados, para que cada visita cueste una sola lectura), `bloqueados/{uid}`.

Visibilidad: hasta el cierre cada uno solo ve su porra. Después, cualquiera con sesión puede leer una porra concreta (p. ej. desde su grupo), pero solo se pueden *listar* las de quienes aceptaron salir en la clasificación general.

## Puesta en marcha

1. **Crea el proyecto** en <https://console.firebase.google.com>.
   - *Build → Authentication → Get started* → activa el proveedor **Google**.
   - *Build → Firestore Database → Create database* (modo producción, región `eur3` o `europe-southwest1`).
   - *Configuración del proyecto → Tus apps → Web (`</>`)* → copia el objeto `firebaseConfig`.
2. **Rellena los marcadores**:
   - `public/js/firebase-config.js`: pega `apiKey`, `messagingSenderId` y `appId` (deja `authDomain` como `<tu-proyecto>.web.app`).
   - `firestore.rules`: tu email (en minúsculas) en `adminEmails()`. Es el único sitio donde está: la web pregunta a Firestore si eres admin.
   - `.firebaserc`: el id del proyecto.
3. **Despliega** (necesitas Node.js):
   ```sh
   npm install -g firebase-tools
   firebase login
   firebase deploy --only firestore:rules,hosting
   ```
4. En *Authentication → Settings → Authorized domains* comprueba que está `<tu-proyecto>.web.app`.
5. Entra en `https://<tu-proyecto>.web.app/#admin` con tu cuenta y pulsa **«Publicar configuración por defecto»**. Hasta ese momento nadie puede guardar porras.

### Probar en local

```sh
firebase emulators:start
```
Abre <http://localhost:5000>. En `localhost` la app se conecta sola a los emuladores (ver `USE_EMULATORS`); el login de Google del emulador te deja inventar usuarios. Para entrar como admin en el emulador usa el email que pusiste en `adminEmails()`.

## Antes de abrir la porra: revisa en #admin → Configuración

- **Escaños por circunscripción**: vienen con el reparto del RD 806/2026 tal y como lo recoge la prensa (el de 2023 con Madrid 38 y Cádiz 8). Contrástalo con el BOE.
- **Partidos y ámbito**: PP, PSOE, Vox, Frente Amplio, Podemos y SALF en toda España; ERC, Junts y Aliança Catalana en Cataluña; Bildu en País Vasco y Navarra; PNV en País Vasco; BNG en Galicia; CC en Canarias; UPN en Navarra; Teruel Existe en Teruel; y «Otros» en todas. Ajusta según las candidaturas proclamadas (BOE del 3 de noviembre).
- **Bloques**: Izquierda (PSOE, FA, Podemos, ERC, Bildu, BNG), Derecha (PP, Vox, SALF, UPN) y Otros (PNV, Junts, CC, AC, TE, Otros; no puntúa).
- ⚠️ No cambies `id` de partidos o circunscripciones cuando ya haya porras.

## Puntuación por defecto

| Concepto | Puntos |
|---|---|
| Circunscripción con reparto exacto | tantos como escaños tiene (Soria 2, Madrid 38; máx. 350) |
| Partido con los escaños exactos en una circunscripción | 1 por partido (solo partidos que sacan escaño) |
| Escaños totales por partido | exacto 10 · ±1 → 6 · ±2 → 3 |
| Ganador (más escaños) | 5 |
| Orden de las 6 primeras fuerzas | 3 por posición + 5 si todas |
| Escaños por bloque (Izquierda, Derecha) | exacto 15 · ±2 → 10 · ±5 → 6 · ±10 → 3 |
| Mayoría absoluta (qué bloque llega a 176, o ninguno) | 10 |

Desempate: menor desviación total en escaños por partido; después, quien guardó antes. Los pesos se cambian en *#admin → Configuración* sin tocar código, y las puntuaciones se recalculan al momento.

## Noche electoral

1. A las 20:00 el plazo se cierra solo (las reglas comparan con la hora del servidor). Las porras se hacen públicas y aparece el ranking.
2. Descarga una copia en *#admin → Copia de seguridad*.
3. En *#admin → Resultados* ve rellenando circunscripciones según se cierren (o activa «Publicar automáticamente al editar»). El ranking de todos se actualiza en directo; solo puntúan las circunscripciones completas.
4. Cuando acabe el escrutinio marca «Resultado definitivo».

## Estructura

```
firestore.rules         reglas de seguridad (plazo, admin, validación)
public/index.html
public/css/styles.css
public/js/
  firebase-config.js    ← tu configuración y emails de admin
  firebase.js           inicialización y login
  defaults.js           circunscripciones, partidos, bloques, puntuación
  scoring.js            D'Hondt, totales y puntuación (lógica pura)
  editor.js             editor de escaños por circunscripción
  hemiciclo.js          dibujo del hemiciclo (SVG)
  vistas.js             resumen, desglose y reglas
  app.js                router y páginas de usuario
  admin.js              panel de administración
```

Datos en Firestore: `config/main`, `predicciones/{uid}`, `resultados/oficial`, `bloqueados/{uid}`.

## Pruebas de las reglas de seguridad

```sh
cd tests && npm install && npm test   # necesita Java (p. ej. brew install openjdk)
```
