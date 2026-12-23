// Enkel IndexedDB-wrapper. Alt lagres lokalt på telefonen.
const DB_NAME = 'bokloggen';
const VERSION = 1;
let dbp;

function open() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        for (const s of ['books', 'wishes', 'quotes']) {
          const store = d.createObjectStore(s, { keyPath: 'id' });
          if (s === 'quotes') store.createIndex('bookId', 'bookId');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}

function run(storeName, mode, fn) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(storeName, mode);
        const store = t.objectStore(storeName);
        let out;
        const r = fn(store);
        if (r) r.onsuccess = () => (out = r.result);
        t.oncomplete = () => resolve(out);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      })
  );
}

export const all = (s) => run(s, 'readonly', (st) => st.getAll());
export const get = (s, id) => run(s, 'readonly', (st) => st.get(id));
export const put = (s, v) => run(s, 'readwrite', (st) => st.put(v));
export const del = (s, id) => run(s, 'readwrite', (st) => st.delete(id));
export const quotesFor = (bookId) =>
  run('quotes', 'readonly', (st) => st.index('bookId').getAll(bookId));

export async function deleteBook(id) {
  const qs = await quotesFor(id);
  for (const q of qs) await del('quotes', q.id);
  await del('books', id);
}

export const uid = () =>
  globalThis.crypto?.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export async function exportAll() {
  return {
    app: 'bokloggen',
    version: 1,
    exportedAt: new Date().toISOString(),
    books: await all('books'),
    wishes: await all('wishes'),
    quotes: await all('quotes'),
  };
}

export async function importAll(data) {
  if (!data || data.app !== 'bokloggen') throw new Error('Filen ser ikke ut som en Bokloggen-sikkerhetskopi.');
  for (const s of ['books', 'wishes', 'quotes']) {
    for (const v of data[s] || []) await put(s, v);
  }
}
