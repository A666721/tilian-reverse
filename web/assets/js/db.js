// IndexedDB 极简封装：所有方法返回 Promise
const DB_NAME = 'tilian';
const DB_VER = 1;
let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前环境不支持 IndexedDB'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('banks')) db.createObjectStore('banks', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('questions')) {
        const qs = db.createObjectStore('questions', { keyPath: 'id' });
        qs.createIndex('bankId', 'bankId');
        qs.createIndex('type', 'type');
      }
      if (!db.objectStoreNames.contains('wrong')) db.createObjectStore('wrong', { keyPath: 'questionId' });
      if (!db.objectStoreNames.contains('notes')) {
        const ns = db.createObjectStore('notes', { keyPath: 'id' });
        ns.createIndex('questionId', 'questionId');
      }
      if (!db.objectStoreNames.contains('attempts')) db.createObjectStore('attempts', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('exams')) db.createObjectStore('exams', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('打开数据库失败'));
  });
  return dbPromise;
}

function run(storeNames, mode, fn) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(storeNames, mode);
    } catch (err) {
      reject(err);
      return;
    }
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error('数据库事务失败'));
    tx.onabort = () => reject(tx.error || new Error('数据库事务中止'));
    const req = fn(tx);
    if (req) req.onsuccess = () => { result = req.result; };
  }));
}

export const idb = {
  get: (store, key) => run(store, 'readonly', (tx) => tx.objectStore(store).get(key)),
  getAll: (store) => run(store, 'readonly', (tx) => tx.objectStore(store).getAll()),
  getAllByIndex: (store, index, value) => run(store, 'readonly', (tx) => tx.objectStore(store).index(index).getAll(value)),
  put: (store, value) => run(store, 'readwrite', (tx) => tx.objectStore(store).put(value)),
  putMany: (store, values) => run(store, 'readwrite', (tx) => {
    const os = tx.objectStore(store);
    values.forEach((v) => os.put(v));
    return null;
  }),
  del: (store, key) => run(store, 'readwrite', (tx) => tx.objectStore(store).delete(key)),
  delMany: (store, keys) => run(store, 'readwrite', (tx) => {
    const os = tx.objectStore(store);
    keys.forEach((k) => os.delete(k));
    return null;
  }),
  clear: (store) => run(store, 'readwrite', (tx) => tx.objectStore(store).clear()),
};
