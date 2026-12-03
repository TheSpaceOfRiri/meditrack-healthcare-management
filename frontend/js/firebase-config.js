/* MediTrack Firebase web configuration.
 * Project: MediTrack (meditrack-3fd6f), web app: meditrack-web.
 * Firebase web config values are public-by-design (they identify the
 * project; security comes from Auth + Firestore/Storage rules, not from
 * hiding the config). Never put backend secrets (AI_API_KEY, database
 * passwords, JWT_SECRET) in this file or any frontend file.
 * Cloud Storage is NOT enabled on this project (Spark plan) — profile
 * photos stay in the browser session until Storage is added; see
 * docs/FIREBASE_SETUP.md.
 */
window.MEDITRACK_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCIjFtm1oilbErSm6Qr_5CMBqmkWbWAY_Q',
  authDomain: 'meditrack-3fd6f.firebaseapp.com',
  projectId: 'meditrack-3fd6f',
  storageBucket: 'meditrack-3fd6f.firebasestorage.app',
  messagingSenderId: '910031860326',
  appId: '1:910031860326:web:e1d58b1fa75aaf779133a7',
  measurementId: 'G-5BBEP3L1WR'
};
