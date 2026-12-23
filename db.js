// Lagringsfasade: appen snakker bare med denne filen.
// Er GitHub koblet til (se innstillinger) lagres alt i et privat repo, ellers lokalt i nettleseren.
import * as local from './store-local.js';
import * as cloud from './store-github.js';

const be = () => (cloud.configured() ? cloud : local);

let busyCount = 0;
let busyCb = () => {};
export const onBusy = (cb) => (busyCb = cb);
async function busy(fn) {
  busyCount++;
  busyCb(true);
  try {
    return await fn();
  } finally {
    busyCount--;
    if (!busyCount) busyCb(false);
  }
}

export const mode = () => (cloud.configured() ? 'github' : 'local');
export const cloudConfig = () => cloud.config();
export const uid = local.uid;

/** Må kalles og avventes ved oppstart: henter data fra GitHub hvis det er koblet til. */
export const init = () => (cloud.configured() ? cloud.init() : Promise.resolve());
/** Henter nye data fra GitHub. Returnerer true hvis noe er endret. */
export const refresh = () => (cloud.configured() ? cloud.refresh() : Promise.resolve(false));

export const all = (s) => be().all(s);
export const get = (s, id) => be().get(s, id);
export const quotesFor = (bookId) => be().quotesFor(bookId);
export const put = (s, v) => busy(() => be().put(s, v));
export const del = (s, id) => busy(() => be().del(s, id));
export const deleteBook = (id) => busy(() => be().deleteBook(id));
export const exportAll = () => busy(() => be().exportAll());
export const importAll = (data, opts) =>
  busy(async () => {
    if (!data || data.app !== 'bokloggen')
      throw new Error('Filen ser ikke ut som en Bokloggen-sikkerhetskopi.');
    return be().importAll(data, opts);
  });

/* ---------- GitHub-tilkobling ---------- */
export const localCounts = () => local.counts();

/** Kobler til GitHub. Returnerer hva som eventuelt ligger lokalt og kan flyttes. */
export function connect(repo, token, api) {
  return busy(async () => {
    await cloud.check(repo, token, api);
    cloud.setConfig({ repo, token, ...(api ? { api } : {}) });
    try {
      await cloud.init();
    } catch (e) {
      cloud.clearConfig();
      throw e;
    }
    const c = await local.counts();
    return { local: c.books + c.wishes + c.quotes ? c : null };
  });
}

/** Flytter alt som ligger på telefonen til GitHub og sletter det lokalt. */
export function moveLocalToCloud() {
  return busy(async () => {
    const data = await local.exportAll();
    await cloud.importAll(data, { keepExisting: true });
    await local.clearAll();
  });
}

export const disconnect = () => cloud.clearConfig();
