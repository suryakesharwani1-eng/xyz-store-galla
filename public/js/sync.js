// CLOUD BACKUP + SYNC (Firebase Auth + Cloud Firestore Lite)
//
// The phone's IndexedDB is the real book. Firestore holds a copy.
//   PULL: read records whose serverAt is newer than our bookmark.
//         A record that also has an unsent local change is left for PUSH.
//   PUSH: for each outbox item, one Firestore transaction compares revisions:
//         cloud rev == the rev we last saw -> write rev+1
//         cloud mut == our mut             -> an earlier try DID reach; nothing to do
//         otherwise                        -> CONFLICT (below)
//   CONFLICT: the change made later wins. The losing version is saved as an
//         'audit' record with action 'conflict', and the owner can swap it back
//         in Settings. Nothing is thrown away.
//   DELETE: a record is only marked deleted:true, so other phones learn about it.
// Firestore Lite has no offline queue of its own, so there is exactly ONE queue: our outbox.
import { firebaseConfig, emulator } from './config.js';
import { ENTITIES, write, wrap, getAll, getMeta, setMeta } from './db.js';
import * as store from './store.js';

const PAGE = 300, PARALLEL = 5, OVERLAP_MS = 2 * 60 * 1000, TIMEOUT_MS = 30_000;
export const configured = !!(firebaseConfig?.apiKey && firebaseConfig?.projectId);

let A, F, auth, fs, user = null, timer, running = false, again = false;
/** state: off | signedout | synced | pending | syncing | failed */
export const status = { state: 'off', message: '', email: '', lastSync: null };
const listeners = new Set();
export const onStatus = (fn) => listeners.add(fn);
function set(state, message = '') {
  Object.assign(status, { state, message, email: user?.email || '' });
  for (const fn of listeners) fn(status);
}

export async function initSync() {
  if (!configured) return set('off');
  status.lastSync = await getMeta(store.getDb(), 'lastSync') || null;
  set('signedout');
  const base = '../vendor/firebase/';
  const App = await import(base + 'firebase-app.js');
  [A, F] = await Promise.all([import(base + 'firebase-auth.js'), import(base + 'firebase-firestore-lite.js')]);
  const app = App.initializeApp(firebaseConfig);
  auth = A.initializeAuth(app, { persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence] });
  fs = F.getFirestore(app);
  if (emulator) {
    A.connectAuthEmulator(auth, emulator.auth, { disableWarnings: true });
    F.connectFirestoreEmulator(fs, emulator.host, emulator.port);
  }
  A.onAuthStateChanged(auth, (u) => {
    user = u;
    if (u) { idle(); syncNow(); } else set('signedout');
  });
  store.subscribe((source) => {
    if (user && source === 'local') { if (!running) idle(); schedule(2500); }
  });
  addEventListener('online', () => schedule(500));
  addEventListener('offline', () => user && !running && idle());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && schedule(500));
  setInterval(() => document.visibilityState === 'visible' && syncNow(), 5 * 60 * 1000);
}
function idle() {
  const n = store.pendingCount();
  if (n) set('pending', navigator.onLine ? '' : 'Internet nahi hai. Data phone mein safe hai.');
  else if (status.lastSync) set('synced');
  else set('pending');
}
function schedule(ms) { clearTimeout(timer); timer = setTimeout(syncNow, ms); }

const AUTH_ERRORS = {
  'auth/invalid-credential': 'Email ya password galat hai.',
  'auth/wrong-password': 'Email ya password galat hai.',
  'auth/user-not-found': 'Email ya password galat hai.',
  'auth/invalid-email': 'Email sahi likhein.',
  'auth/email-already-in-use': 'Is email ka account pehle se hai. Login karein.',
  'auth/weak-password': 'Password kam se kam 8 akshar ka rakhein.',
  'auth/network-request-failed': 'Internet nahi hai. Login ke liye internet chahiye.',
  'auth/too-many-requests': 'Bahut baar galat koshish hui. Thodi der baad karein.',
  'auth/operation-not-allowed': 'Firebase mein Email/Password login ya naya account band hai (setup guide dekhein).',
  'auth/admin-restricted-operation': 'Naye account banana Firebase mein band hai.',
};
async function authCall(fn) {
  if (!auth) throw new store.UserError('Cloud abhi load nahi hua. App dobara kholein.');
  try { return await fn(); }
  catch (e) { throw new store.UserError(AUTH_ERRORS[e.code] || `Login error: ${e.code || e.message}`); }
}
export const signIn = (email, pw) => authCall(() => A.signInWithEmailAndPassword(auth, email, pw));
export const signUp = (email, pw) => {
  if (pw.length < 8) throw new store.UserError(AUTH_ERRORS['auth/weak-password']);
  return authCall(() => A.createUserWithEmailAndPassword(auth, email, pw));
};
export const resetPassword = (email) => authCall(() => A.sendPasswordResetEmail(auth, email));
export const signOut = () => authCall(() => A.signOut(auth));

class Failure extends Error {}
function explain(e) {
  if (e instanceof Failure) return e.message;
  const c = e?.code || '';
  if (c.includes('permission-denied')) return 'Cloud ne mana kiya. Firestore rules publish hue hain ya nahi, dekhein.';
  if (c.includes('resource-exhausted')) return 'Aaj ki free cloud limit poori ho gayi. Data phone mein safe hai, kal sync hoga.';
  if (c.includes('unauthenticated')) return 'Dobara login karein.';
  if (c.includes('not-found')) return 'Firestore database nahi mila. Setup guide dekhein.';
  return 'Cloud tak nahi pahunch paye. Data phone mein safe hai, dobara koshish hogi.';
}
const withTimeout = (p) => {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timeout')), TIMEOUT_MS); })])
    .finally(() => clearTimeout(t));
};

export async function syncNow() {
  if (!user) return;
  if (running) { again = true; return; }
  if (!navigator.onLine) return idle();
  running = true;
  try {
    const locked = async (lock) => {
      if (!lock) return false;                     // another tab is already syncing
      await checkOwner();
      set('syncing');
      await pull();
      await push();
      status.lastSync = Date.now();
      await setMeta(store.getDb(), 'lastSync', status.lastSync);
      return true;
    };
    if (navigator.locks) await navigator.locks.request('xyz-galla-sync', { ifAvailable: true }, locked);
    else await locked(true);
    await store.refreshPending();
    idle();
  } catch (e) {
    console.warn('Sync failed', e);
    set('failed', explain(e));
    if (!(e instanceof Failure)) schedule(60_000);
  } finally {
    running = false;
    if (again) { again = false; schedule(1000); }
  }
}

/** Never mix two accounts' books on one phone. */
async function checkOwner() {
  const db = store.getDb();
  const linked = await getMeta(db, 'linkedUid');
  if (!linked) await setMeta(db, 'linkedUid', user.uid);
  else if (linked !== user.uid)
    throw new Failure('Is phone ka data doosre account ka hai. Usi account se login karein, ya backup lekar Settings se data hatayein.');
}

const col = (entity) => F.collection(fs, 'users', user.uid, entity);
const ref = (entity, id) => F.doc(fs, 'users', user.uid, entity, id);
const fromCloud = (d) => { const { serverAt, ...rec } = d; return rec; };
const toCloud = (rec, rev) => ({ ...rec, rev, serverAt: F.serverTimestamp() });

async function pull() {
  const db = store.getDb();
  for (const entity of ENTITIES) {
    const key = `cursor/${user.uid}/${entity}`;
    const cursor = await getMeta(db, key) || 0;
    let after = null;
    for (;;) {
      // The small overlap re-reads the last 2 minutes, in case two phones wrote at the same moment.
      const parts = [F.where('serverAt', '>=', F.Timestamp.fromMillis(Math.max(0, cursor - OVERLAP_MS))), F.orderBy('serverAt')];
      if (after) parts.push(F.startAfter(after));
      const snap = await withTimeout(F.getDocs(F.query(col(entity), ...parts, F.limit(PAGE))));
      if (snap.empty) break;
      const docs = snap.docs.map((d) => d.data());
      const newest = docs.at(-1).serverAt.toMillis();
      const applied = await write(db, [entity, 'outbox', 'meta'], async (s) => {
        const out = [];
        for (const d of docs) {
          const local = await wrap(s(entity).get(d.id));
          if (local && local.rev >= d.rev) continue;                         // already have it
          if (await wrap(s('outbox').get(`${entity}/${d.id}`))) continue;    // push() decides
          const rec = fromCloud(d);
          s(entity).put(rec);
          out.push({ entity, rec });
        }
        s('meta').put({ key, value: newest });
        return out;
      });
      if (applied.length) await store.absorb(applied);
      if (snap.size < PAGE) break;
      after = snap.docs.at(-1);
    }
  }
}

async function push() {
  const queue = await getAll(store.getDb(), 'outbox');
  let failure;
  const worker = async () => {
    while (queue.length && !failure) {
      const item = queue.shift();
      try { await pushOne(item); } catch (e) { failure = e; }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  if (failure) throw failure;
}

async function pushOne({ key, entity, id }) {
  const db = store.getDb();
  const local = await wrap(db.transaction(entity).objectStore(entity).get(id));
  if (!local) return write(db, ['outbox'], (s) => { s('outbox').delete(key); });

  const res = await withTimeout(F.runTransaction(fs, async (tx) => {
    const snap = await tx.get(ref(entity, id));
    const cloud = snap.exists() ? fromCloud(snap.data()) : null;
    if (!cloud) { tx.set(ref(entity, id), toCloud(local, 1)); return { rev: 1 }; }
    if (cloud.mut === local.mut || entity === 'audit') return { rev: cloud.rev };
    if (cloud.rev === local.rev) { tx.set(ref(entity, id), toCloud(local, cloud.rev + 1)); return { rev: cloud.rev + 1 }; }
    if (store.sameContent(cloud, local)) return { take: cloud };
    // CONFLICT: both sides changed since they last agreed.
    const localWins = local.updatedAt > cloud.updatedAt ||
      (local.updatedAt === cloud.updatedAt && local.mut > cloud.mut);
    const [winner, loser] = localWins ? [local, cloud] : [cloud, local];
    const note = {
      id: `conflict-${loser.mut}`, action: 'conflict', entity, refId: id, at: Date.now(),
      before: store.content(loser), after: store.content(winner),
      createdAt: Date.now(), updatedAt: Date.now(), deleted: false, mut: crypto.randomUUID(), dev: store.getDeviceId(),
    };
    // Same transaction: the losing version is stored in the cloud or nothing is written.
    tx.set(ref('audit', note.id), toCloud(note, 1));
    if (!localWins) return { take: cloud, note };
    tx.set(ref(entity, id), toCloud(local, cloud.rev + 1));
    return { rev: cloud.rev + 1, note };
  }));

  const applied = await write(db, [...new Set([entity, 'audit', 'outbox'])], async (s) => {
    const out = [];
    const now = await wrap(s(entity).get(id));
    if (now.mut === local.mut) {
      const rec = res.take ?? { ...now, rev: res.rev };
      s(entity).put(rec);
      s('outbox').delete(key);
      out.push({ entity, rec });
    } else if (res.rev) {
      const rec = { ...now, rev: res.rev };       // edited again meanwhile: stays in the outbox
      s(entity).put(rec);
      out.push({ entity, rec });
      again = true;
    } else again = true;
    if (res.note) { const rec = { ...res.note, rev: 1 }; s('audit').put(rec); out.push({ entity: 'audit', rec }); }
    return out;
  });
  await store.absorb(applied);
}
