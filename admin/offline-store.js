'use strict';

// PROxyz Admin offline store. Private app data is stored per authenticated user
// in IndexedDB; it is never placed in the Service Worker Cache API.
(() => {
  const DB_NAME = 'proxyz-admin-offline';
  const DB_VERSION = 1;
  let dbPromise = null;

  function openDb() {
    if (!('indexedDB' in window)) return Promise.reject(new Error('Perangkat tidak mendukung penyimpanan offline.'));
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('profiles')) db.createObjectStore('profiles', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('snapshots')) {
          const store = db.createObjectStore('snapshots', { keyPath: 'key' });
          store.createIndex('userId', 'userId', { unique: false });
        }
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error || new Error('Penyimpanan offline gagal dibuka.'));
      request.onblocked = () => reject(new Error('Penyimpanan offline sedang dipakai tab lain. Tutup tab PROxyz lain lalu coba lagi.'));
    });
    return dbPromise;
  }

  function requestValue(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Operasi penyimpanan offline gagal.'));
    });
  }

  async function put(storeName, value) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error('Penyimpanan offline gagal.'));
      tx.onabort = () => reject(tx.error || new Error('Penyimpanan offline dibatalkan.'));
    });
  }

  async function get(storeName, key) {
    const db = await openDb();
    const tx = db.transaction(storeName, 'readonly');
    return requestValue(tx.objectStore(storeName).get(key)).then(value => value || null);
  }

  async function getAll(storeName) {
    const db = await openDb();
    const tx = db.transaction(storeName, 'readonly');
    return requestValue(tx.objectStore(storeName).getAll()).then(rows => rows || []);
  }

  function snapshotKey(userId, path) {
    return `${String(userId)}::${String(path)}`;
  }

  function sanitizePrivateFields(value) {
    if (Array.isArray(value)) return value.map(sanitizePrivateFields);
    if (!value || typeof value !== 'object') return value;
    const clean = {};
    for (const [key, item] of Object.entries(value)) {
      if (/(?:token|cookie|otp|authorization|password|secret|credential|privatekey)/i.test(key)) continue;
      clean[key] = sanitizePrivateFields(item);
    }
    return clean;
  }

  async function saveProfile(profile) {
    const user = profile && typeof profile === 'object' ? profile : null;
    const userId = String(user?.userId || '').trim();
    if (!userId) return false;
    // Do not retain session tokens, cookie values, OTPs, passwords or auth headers.
    const safeProfile = sanitizePrivateFields(user);
    await put('profiles', { key: 'last-admin-profile', userId, profile: safeProfile, savedAt: new Date().toISOString(), build: '1.5.54' });
    return true;
  }

  async function getProfile() {
    const row = await get('profiles', 'last-admin-profile');
    if (!row || !row.profile || !row.userId || row.profile.userId !== row.userId) return null;
    return row;
  }

  async function saveSnapshot(userId, path, data) {
    const owner = String(userId || '').trim();
    const requestPath = String(path || '').trim();
    if (!owner || !requestPath.startsWith('/api/') || !data || typeof data !== 'object') return false;
    const copy = sanitizePrivateFields(data);
    const serialized = JSON.stringify(copy);
    if (serialized.length > 4 * 1024 * 1024) return false;
    await put('snapshots', {
      key: snapshotKey(owner, requestPath), userId: owner, path: requestPath,
      data: copy, savedAt: new Date().toISOString(), build: '1.5.54'
    });
    return true;
  }

  async function getSnapshot(userId, path) {
    const owner = String(userId || '').trim();
    if (!owner) return null;
    const row = await get('snapshots', snapshotKey(owner, path));
    return row && row.userId === owner && row.path === path && row.data ? row : null;
  }

  async function listSnapshots(userId) {
    const owner = String(userId || '').trim();
    if (!owner) return [];
    return (await getAll('snapshots')).filter(row => row.userId === owner);
  }

  async function saveMeta(userId, name, value) {
    const owner = String(userId || '').trim();
    if (!owner) return false;
    await put('meta', { key: `${owner}::${String(name)}`, userId: owner, name: String(name), value, savedAt: new Date().toISOString() });
    return true;
  }

  async function getMeta(userId, name) {
    const owner = String(userId || '').trim();
    if (!owner) return null;
    const row = await get('meta', `${owner}::${String(name)}`);
    return row && row.userId === owner ? row : null;
  }

  async function clearAll() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['snapshots', 'meta', 'profiles'], 'readwrite');
      tx.objectStore('snapshots').clear();
      tx.objectStore('meta').clear();
      tx.objectStore('profiles').clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error('Seluruh data offline gagal dihapus.'));
      tx.onabort = () => reject(tx.error || new Error('Penghapusan data offline dibatalkan.'));
    });
  }

  async function clearUser(userId) {
    const owner = String(userId || '').trim();
    if (!owner) return false;
    const db = await openDb();
    const [snapshots, meta, profile] = await Promise.all([getAll('snapshots'), getAll('meta'), getProfile()]);
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['snapshots', 'meta', 'profiles'], 'readwrite');
      const snapshotStore = tx.objectStore('snapshots');
      const metaStore = tx.objectStore('meta');
      for (const row of snapshots) if (row.userId === owner) snapshotStore.delete(row.key);
      for (const row of meta) if (row.userId === owner) metaStore.delete(row.key);
      if (profile?.userId === owner) tx.objectStore('profiles').delete('last-admin-profile');
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error('Cache pengguna gagal dibersihkan.'));
    });
  }

  window.PROXYZOfflineStore = Object.freeze({ openDb, saveProfile, getProfile, saveSnapshot, getSnapshot, listSnapshots, saveMeta, getMeta, clearUser, clearAll });
})();
