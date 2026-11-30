// Garde les photos d'origine dans le navigateur (IndexedDB), pour les retrouver après une actualisation.
// Tout reste sur l'appareil : rien n'est envoyé. « Tout effacer » vide aussi ce stockage.
const DB = 'pressgo', VER = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!('indexedDB' in self)) return reject(new Error('no-idb'));
    const req = indexedDB.open(DB, VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}

function tx(stores, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const out = fn(t);
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('abort'));
  }));
}
const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

// Vérifie que le stockage marche (il est souvent bloqué en navigation privée).
export async function available() {
  try { await open(); return true; } catch { return false; }
}

// Synchronise : ajoute les nouvelles photos, retire celles enlevées, garde l'ordre.
export function sync(list, stored) {
  const keys = list.map((x) => x.key);
  const now = new Set(keys);
  const toAdd = list.filter((x) => !stored.has(x.key));
  return tx(['files', 'meta'], 'readwrite', (t) => {
    const fs = t.objectStore('files'), ms = t.objectStore('meta');
    for (const x of toAdd) fs.put({ file: x.file, dir: x.dir }, x.key);
    // On efface tout ce qui n'est plus dans la liste (y compris d'anciennes photos jamais reprises).
    fs.getAllKeys().onsuccess = (e) => { for (const k of e.target.result) if (!now.has(k)) fs.delete(k); };
    ms.put({ order: keys, at: Date.now() }, 'state');
  }).then(() => { stored.clear(); keys.forEach((k) => stored.add(k)); });
}

export function clear(stored) {
  stored?.clear();
  return tx(['files', 'meta'], 'readwrite', (t) => { t.objectStore('files').clear(); t.objectStore('meta').clear(); });
}

// Renvoie { at, list: [{ key, file, dir }] } dans l'ordre d'origine, ou null.
export async function load() {
  const db = await open();
  const state = await reqP(db.transaction('meta', 'readonly').objectStore('meta').get('state'));
  if (!state || !state.order?.length) return null;
  const t = db.transaction('files', 'readonly');
  const fs = t.objectStore('files');
  // Toutes les lectures lancées d'un coup : certains Safari ferment la transaction entre deux « await ».
  const vals = await Promise.all(state.order.map((key) => reqP(fs.get(key))));
  const list = [];
  state.order.forEach((key, i) => { if (vals[i]?.file) list.push({ key, file: vals[i].file, dir: vals[i].dir || '' }); });
  return list.length ? { at: state.at, list } : null;
}
