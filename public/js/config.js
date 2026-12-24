// Apni Firebase "web app" ki config yahan paste karein (docs/FIREBASE_SETUP.md, step 5).
// apiKey yahan hona surakshit hai: ye sirf project ki pehchaan hai, password nahi.
// Data ki suraksha login + firestore.rules se hoti hai.
// Service-account key ya private key yahan KABHI na daalein.
//
// Khaali chhodne par app poora chalta hai, bas cloud backup band rehta hai.
export const firebaseConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  appId: '',
};

// Sirf testing ke liye (tests/e2e/sync.mjs). Isey null hi rehne dein.
export const emulator = null;
