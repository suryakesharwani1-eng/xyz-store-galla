// Thin promise wrapper around IndexedDB. Only store.js, sync.js and backup.js use it.
export const ENTITIES = ['txns', 'customers', 'days', 'audit', 'settings'];
const VERSION = 1;

export function openDb(name = 'xyz-galla') {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const e of ENTITIES) db.createObjectStore(e, { keyPath: 'id' });
      db.createObjectStore('outbox', { keyPath: 'key' }); // changes not yet in the cloud
      db.createObjectStore('meta', { keyPath: 'key' });   // this phone only, never synced
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('App doosre tab mein khula hai. Use band karein.'));
  });
}

export const wrap = (req) => new Promise((res, rej) => {
  req.onsuccess = () => res(req.result);
  req.onerror = () => rej(req.error);
});

/**
 * Run fn inside ONE read-write transaction: either everything in it is saved
 * or nothing is. Resolves only after the data is committed to disk.
 */
export function write(db, stores, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite', { durability: 'strict' });
    let out, failure;
    tx.oncomplete = () => resolve(out);
    tx.onabort = () => reject(failure || tx.error || new Error('Save nahi hua'));
    (async () => fn((name) => tx.objectStore(name)))().then((v) => { out = v; }, (err) => {
      failure = err;
      try { tx.abort(); } catch { reject(err); }
    });
  });
}
export const getAll = (db, store) => wrap(db.transaction(store).objectStore(store).getAll());
export const getMeta = async (db, key) => (await wrap(db.transaction('meta').objectStore('meta').get(key)))?.value;
export const setMeta = (db, key, value) => write(db, ['meta'], (s) => { s('meta').put({ key, value }); });
