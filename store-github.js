// Lagring i et privat GitHub-repo via Contents API.
//
// Repoet får disse filene:
//   books.json, wishes.json, quotes.json   (én post per linje, lett å lese i git-historikken)
//   images/<sitat-id>.jpg                   (bilder av sitater)
// Telefonen har ingen kopi: alt hentes ved oppstart og ligger bare i minnet mens appen er åpen.
const CFG_KEY = 'gh';
const NAMES = ['books', 'wishes', 'quotes'];
const FILE = { books: 'books.json', wishes: 'wishes.json', quotes: 'quotes.json' };
const LABEL = { books: 'bøker', wishes: 'ønsker', quotes: 'sitater' };

let state = {}; // name -> { arr, sha }
const imgUrls = new Map(); // sitat-id -> src for <img>
let chain = Promise.resolve(); // alle skriving mot samme repo går i kø

/* ---------- Oppsett ---------- */
export const config = () => {
  try {
    return JSON.parse(localStorage.getItem(CFG_KEY)) || null;
  } catch {
    return null;
  }
};
export const configured = () => {
  const c = config();
  return !!(c && c.repo && c.token);
};
export const setConfig = (c) => localStorage.setItem(CFG_KEY, JSON.stringify(c));
export const clearConfig = () => {
  localStorage.removeItem(CFG_KEY);
  state = {};
  imgUrls.clear();
};

/* ---------- HTTP ---------- */
function fail(message, status) {
  const e = new Error(message);
  e.status = status;
  return e;
}

async function gh(path, { method = 'GET', body, raw = false } = {}, cfg = config()) {
  let res;
  try {
    res = await fetch((cfg.api || 'https://api.github.com') + path, {
      method,
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw fail('Fikk ikke kontakt med GitHub. Sjekk nettforbindelsen.', 0);
  }
  if (res.ok) return res;
  let detail = '';
  try {
    detail = (await res.json()).message || '';
  } catch {
    /* ingen tekst */
  }
  if (res.status === 401) throw fail('GitHub avviste tokenet. Lag et nytt og koble til på nytt.', 401);
  if (res.status === 403 || res.status === 429)
    throw fail(
      `GitHub nektet tilgang. Sjekk at tokenet har «Contents: Read and write» for repoet, eller vent litt hvis du har gjort mange forespørsler. ${detail}`.trim(),
      res.status
    );
  throw fail(`GitHub-feil (${res.status}). ${detail}`.trim(), res.status);
}

const cp = (file) =>
  `/repos/${config().repo}/contents/${file.split('/').map(encodeURIComponent).join('/')}`;

const enc = new TextEncoder();
const dec = new TextDecoder();
function b64encode(str) {
  const bytes = enc.encode(str);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function b64decode(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  return dec.decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
const serialize = (arr) => '[\n' + arr.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n';

async function putFile(file, content64, sha, message) {
  const res = await gh(cp(file), {
    method: 'PUT',
    body: { message, content: content64, ...(sha ? { sha } : {}) },
  });
  return (await res.json()).content.sha;
}

async function fileSha(file) {
  try {
    return (await (await gh(cp(file))).json()).sha;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

/* ---------- Lese og skrive JSON-filene ---------- */
async function loadFile(name) {
  const path = cp(FILE[name]);
  let meta;
  try {
    meta = await (await gh(path)).json();
  } catch (e) {
    if (e.status === 404) {
      state[name] = { arr: [], sha: null };
      return;
    }
    throw e;
  }
  const text =
    meta.encoding === 'base64' && meta.content
      ? b64decode(meta.content)
      : await (await gh(path, { raw: true })).text();
  let data = [];
  try {
    data = JSON.parse(text || '[]');
  } catch {
    throw fail(`Filen ${FILE[name]} i repoet er ødelagt og kan ikke leses.`, 0);
  }
  state[name] = { arr: Array.isArray(data) ? data : [], sha: meta.sha };
}

/** Henter siste versjon, bruker endringen og lagrer. Prøver på nytt ved samtidige endringer. */
function mutate(name, fn, message) {
  const run = chain.then(async () => {
    for (let i = 0; i < 4; i++) {
      const cur = state[name] || { arr: [], sha: null };
      const next = fn(cur.arr);
      try {
        const sha = await putFile(FILE[name], b64encode(serialize(next)), cur.sha, message);
        state[name] = { arr: next, sha };
        return;
      } catch (e) {
        if (e.status !== 409 && e.status !== 422) throw e;
        await loadFile(name);
      }
    }
    throw fail('Kunne ikke lagre fordi dataene ble endret samtidig. Prøv igjen.', 409);
  });
  chain = run.catch(() => {});
  return run;
}

/* ---------- Tilkobling ---------- */
export async function check(repo, token, api) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw fail('Skriv repoet som eier/navn, for eksempel jeanette/bokloggen-data.', 0);
  const cfg = { repo, token, api };
  let info;
  try {
    info = await (await gh(`/repos/${repo}`, {}, cfg)).json();
  } catch (e) {
    if (e.status === 404)
      throw fail(`Fant ikke repoet «${repo}». Sjekk navnet, og at tokenet har tilgang til akkurat dette repoet.`, 404);
    throw e;
  }
  if (!info.private)
    throw fail('Repoet er offentlig, så alle kunne lest bokdataene dine. Bruk et privat repo.', 0);
  if (info.permissions && !info.permissions.push)
    throw fail('Tokenet mangler skrivetilgang. Gi det «Contents: Read and write» for repoet.', 0);
}

export async function init() {
  const c = config();
  await check(c.repo, c.token, c.api);
  await Promise.all(NAMES.map(loadFile));
}

/** Henter siste versjon fra GitHub. Returnerer true hvis noe er endret (f.eks. fra en annen enhet). */
export function refresh() {
  const run = chain.then(async () => {
    const before = NAMES.map((n) => state[n]?.sha ?? null);
    await Promise.all(NAMES.map(loadFile));
    return NAMES.some((n, i) => (state[n]?.sha ?? null) !== before[i]);
  });
  chain = run.catch(() => {});
  return run;
}

/* ---------- Bilder ---------- */
async function uploadImage(id, dataUrl) {
  const file = `images/${id}.jpg`;
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  try {
    await putFile(file, b64, null, 'Legg til sitatbilde');
  } catch (e) {
    if (e.status !== 409 && e.status !== 422) throw e;
    await putFile(file, b64, await fileSha(file), 'Oppdater sitatbilde');
  }
  imgUrls.set(id, dataUrl);
}

async function deleteImage(id) {
  const file = `images/${id}.jpg`;
  const sha = await fileSha(file);
  if (sha) await gh(cp(file), { method: 'DELETE', body: { message: 'Slett sitatbilde', sha } });
  imgUrls.delete(id);
}

async function getImage(id) {
  if (imgUrls.has(id)) return imgUrls.get(id);
  try {
    const res = await gh(cp(`images/${id}.jpg`), { raw: true });
    const url = URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'image/jpeg' }));
    imgUrls.set(id, url);
    return url;
  } catch {
    return null;
  }
}

async function imageDataUrl(id) {
  const known = imgUrls.get(id);
  if (known?.startsWith('data:')) return known;
  try {
    const res = await gh(cp(`images/${id}.jpg`), { raw: true });
    const blob = new Blob([await res.arrayBuffer()], { type: 'image/jpeg' });
    return await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/* ---------- Samme grensesnitt som store-local.js ---------- */
export const all = async (name) => (state[name]?.arr || []).slice();
export const get = async (name, id) => (state[name]?.arr || []).find((x) => x.id === id);

export async function quotesFor(bookId) {
  const qs = (state.quotes?.arr || []).filter((q) => q.bookId === bookId);
  return Promise.all(qs.map(async (q) => ({ ...q, image: await getImage(q.id) })));
}

export async function put(name, v) {
  if (name === 'quotes') {
    const { image, ...meta } = v;
    if (image && image.startsWith('data:')) await uploadImage(v.id, image);
    v = meta;
  }
  await mutate(
    name,
    (arr) => {
      const next = arr.slice();
      const i = next.findIndex((x) => x.id === v.id);
      if (i >= 0) next[i] = v;
      else next.push(v);
      return next;
    },
    `Lagre ${LABEL[name]}`
  );
}

export async function del(name, id) {
  await mutate(name, (arr) => arr.filter((x) => x.id !== id), `Slett fra ${LABEL[name]}`);
  if (name === 'quotes') await deleteImage(id).catch(() => {});
}

export async function deleteBook(id) {
  const ids = (state.quotes?.arr || []).filter((q) => q.bookId === id).map((q) => q.id);
  await mutate('books', (arr) => arr.filter((x) => x.id !== id), 'Slett bok');
  if (ids.length) {
    await mutate('quotes', (arr) => arr.filter((q) => q.bookId !== id), 'Slett sitater');
    for (const qid of ids) await deleteImage(qid).catch(() => {});
  }
}

export async function exportAll() {
  const quotes = [];
  for (const q of state.quotes?.arr || []) quotes.push({ ...q, image: await imageDataUrl(q.id) });
  return {
    app: 'bokloggen',
    version: 1,
    exportedAt: new Date().toISOString(),
    books: await all('books'),
    wishes: await all('wishes'),
    quotes,
  };
}

export async function importAll(data, { keepExisting = false } = {}) {
  for (const name of NAMES) {
    let incoming = data[name] || [];
    if (name === 'quotes') {
      const meta = [];
      for (const q of incoming) {
        const { image, ...rest } = q;
        const exists = state.quotes?.arr.some((x) => x.id === q.id);
        if (image && image.startsWith('data:') && !(keepExisting && exists)) await uploadImage(q.id, image);
        meta.push(rest);
      }
      incoming = meta;
    }
    if (!incoming.length) continue;
    await mutate(
      name,
      (arr) => {
        const byId = new Map(arr.map((x) => [x.id, x]));
        for (const x of incoming) if (!(keepExisting && byId.has(x.id))) byId.set(x.id, x);
        return [...byId.values()];
      },
      `Importer ${LABEL[name]}`
    );
  }
}
