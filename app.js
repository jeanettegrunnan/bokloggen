import * as db from './db.js';
import { extractBook, extractCover, transcribe, hasKey, DEFAULT_MODEL } from './ai.js';
import { resizeImage, cropImage, cropSpineImage } from './img.js';

/* ---------- Hjelpere ---------- */
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
const fmtDate = (iso) => {
  const d = new Date(iso);
  return `${d.getDate()}. ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
const fmtDateTime = (iso) => {
  const d = new Date(iso);
  return `${fmtDate(iso)} kl. ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const localDate = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const dayStart = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
/** Antall kalenderdager fra start til slutt, inkludert begge (samme dag = 1). */
const daysBetween = (a, b) => Math.max(1, Math.round((dayStart(b) - dayStart(a)) / 864e5) + 1);
const readDays = (b) => daysBetween(b.startedAt, b.finishedAt || new Date());
const perDay = (b) => (b.pages ? Math.round((b.pages / readDays(b)) * 10) / 10 : null);
const num = (n) => String(n).replace('.', ',');
const clamp = (v) => Math.min(1, Math.max(0, v));

const P = {
  home: '<path d="M12 6c-1.5-1.3-3.7-2-7-2v14c3.3 0 5.5.7 7 2 1.5-1.3 3.7-2 7-2V4c-3.3 0-5.5.7-7 2z"/><path d="M12 6v14"/>',
  shelf: '<rect x="4" y="4" width="4" height="16" rx="1"/><rect x="10" y="4" width="4" height="16" rx="1"/><path d="M16.5 6.5l3.5 13"/>',
  wish: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  chart: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
const svg = (p) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;

const TABS = [
  ['home', '#/', 'Nattbord', P.home],
  ['shelf', '#/shelf', 'Bøker lest', P.shelf],
  ['wishes', '#/wishes', 'Ønsker', P.wish],
  ['insights', '#/insights', 'Innsikt', P.chart],
];

function chrome({ title, back, tab }) {
  document.body.classList.toggle('no-tabs', !tab);
  $('#top').innerHTML = `${
    back ? `<a class="iconbtn" href="${back}" aria-label="Tilbake">${svg(P.back)}</a>` : ''
  }<h1>${esc(title)}</h1>${
    tab ? `<a class="iconbtn" href="#/settings" aria-label="Innstillinger">${svg(P.gear)}</a>` : ''
  }`;
  $('#tabs').innerHTML = TABS.map(
    ([k, href, label, p]) => `<a href="${href}" class="${k === tab ? 'on' : ''}">${svg(p)}${label}</a>`
  ).join('');
  document.title = `${title} – Bokloggen`;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), msg.length > 60 ? 6000 : 2800);
}

const dlg = $('#dlg');
dlg.addEventListener('click', (e) => {
  if (e.target === dlg) dlg.close();
});
function openDialog(html) {
  dlg.innerHTML = `<div class="dbox">${html}</div>`;
  dlg.showModal();
  return dlg;
}

const cover = (b, cls = '') =>
  b.cover
    ? `<img class="cover ${cls}" src="${b.cover}" alt="">`
    : `<div class="cover ${cls}">${esc((b.title || '?').trim().charAt(0).toUpperCase())}</div>`;

const emptyState = (title, text) =>
  `<div class="empty">${svg(P.home)}<h2>${title}</h2><p>${text}</p></div>`;

const SOURCES = ['Bibliotek', 'Kjøpt', 'Lånt', 'Gave'];

/* ---------- Router ---------- */
const routes = [
  [/^\/?$/, viewHome],
  [/^\/shelf$/, viewShelf],
  [/^\/wishes$/, viewWishes],
  [/^\/insights$/, viewInsights],
  [/^\/new(?:\/(.+))?$/, viewNew],
  [/^\/book\/(.+)$/, viewBook],
  [/^\/edit\/(.+)$/, viewEdit],
  [/^\/quote\/(.+)$/, viewQuote],
  [/^\/settings$/, viewSettings],
];

async function route() {
  const path = location.hash.slice(1) || '/';
  onResize = null;
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (m) {
      try {
        await fn(...m.slice(1));
      } catch (err) {
        console.error(err);
        chrome({ title: 'Noe gikk galt', back: '#/' });
        app.innerHTML = `<div class="notice err">${esc(err.message || err)}</div>`;
      }
      window.scrollTo(0, 0);
      return;
    }
  }
  location.hash = '#/';
}
window.addEventListener('hashchange', route);

/* ---------- Nattbord ---------- */
const readingCard = (b) => `
  <a class="card book" href="#/book/${b.id}">
    ${cover(b)}
    <div class="info">
      <div class="t">${esc(b.title)}</div>
      <div class="muted">${esc(b.author)}</div>
      <div class="muted small">Startet ${fmtDate(b.startedAt)} · dag ${readDays(b)}</div>
    </div>
  </a>`;

async function viewHome() {
  chrome({ title: 'På nattbordet', tab: 'home' });
  const books = (await db.all('books'))
    .filter((b) => !b.finishedAt && !b.abandoned)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  app.innerHTML = `${
    books.length
      ? `<div class="list">${books.map(readingCard).join('')}</div>`
      : emptyState('Nattbordet er tomt', 'Hentet du en ny bok? Trykk «Ny bok» under.')
  }<a class="fab" href="#/new">${svg(P.plus)} Ny bok</a>`;
}

/* ---------- Bøker lest: bokhylle og omslag ---------- */
let onResize = null;
window.addEventListener('resize', () => onResize && onResize());

const hash32 = (s) => {
  let h = 2166136261;
  for (const c of String(s)) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
const spineColors = new Map(); // bok-id -> { bg, fg }
const fallbackColor = (id) => ({ bg: `hsl(${hash32(id) % 360} 35% 38%)`, fg: '#fff' });
const spineH = (b) => 132 + (hash32(b.id + 'h') % 5) * 9;
const spineW = (b) =>
  b.spine && b.spineRatio
    ? Math.round(Math.min(56, Math.max(16, spineH(b) * b.spineRatio)))
    : Math.round(Math.min(46, Math.max(20, 14 + (b.pages || 220) / 10)));

/** Finner en farge fra omslaget til ryggen (gjennomsnitt, vektet mot sterke farger). */
function coverColor(b) {
  return new Promise((resolve) => {
    if (!b.cover) return resolve(null);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 12;
      c.height = 18;
      const x = c.getContext('2d');
      x.drawImage(img, 0, 0, 12, 18);
      const d = x.getImageData(0, 0, 12, 18).data;
      let r = 0, g = 0, bl = 0, ws = 0;
      for (let i = 0; i < d.length; i += 4) {
        const w = 0.15 + (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])) / 255;
        r += d[i] * w;
        g += d[i + 1] * w;
        bl += d[i + 2] * w;
        ws += w;
      }
      const lum = (0.299 * r + 0.587 * g + 0.114 * bl) / ws;
      resolve({ bg: `rgb(${Math.round(r / ws)},${Math.round(g / ws)},${Math.round(bl / ws)})`, fg: lum > 150 ? '#2a2622' : '#fff' });
    };
    img.onerror = () => resolve(null);
    img.src = b.cover;
  });
}

const spineHtml = (b) => {
  if (b.spine)
    return `<a class="spine img" href="#/book/${b.id}" data-id="${b.id}" title="${esc(b.title)}" style="width:${spineW(b)}px;height:${spineH(b)}px"><img src="${b.spine}" alt="${esc(b.title)}"></a>`;
  const c = spineColors.get(b.id) || fallbackColor(b.id);
  return `<a class="spine" href="#/book/${b.id}" data-id="${b.id}" title="${esc(b.title)}" style="width:${spineW(b)}px;height:${spineH(b)}px;background:${c.bg};color:${c.fg}"><span>${esc(b.title)}</span></a>`;
};

function packRows(books, width) {
  const rows = [[]];
  let used = 0;
  for (const b of books) {
    const w = spineW(b) + 2;
    if (used + w > width && rows[rows.length - 1].length) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push(b);
    used += w;
  }
  while (rows.length < 3) rows.push([]);
  return rows;
}

function drawShelf(books, box) {
  const rows = packRows(books, box.clientWidth - 24);
  box.innerHTML = rows.map((r) => `<div class="srow">${r.map(spineHtml).join('')}</div>`).join('');
}

const coverTile = (b) =>
  `<a class="ctile" href="#/book/${b.id}" title="${esc(b.title)}">${
    b.cover ? `<img src="${b.cover}" alt="${esc(b.title)}">` : `<span>${esc(b.title)}</span>`
  }</a>`;

async function viewShelf() {
  chrome({ title: 'Bøker lest', tab: 'shelf' });
  const books = (await db.all('books'))
    .filter((b) => b.finishedAt || b.abandoned)
    .sort((a, b) => (b.finishedAt || b.startedAt).localeCompare(a.finishedAt || a.startedAt));
  if (!books.length) {
    app.innerHTML = emptyState('Ingen bøker lest ennå', 'Bøker du er ferdig med havner her.');
    return;
  }
  app.innerHTML = `<div class="seg">
      <button type="button" data-v="shelf">Bokhylle</button>
      <button type="button" data-v="covers">Omslag</button>
    </div><div id="shelfbox"></div>`;
  const box = $('#shelfbox');
  const show = (mode) => {
    localStorage.setItem('shelfView', mode);
    app.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.v === mode));
    if (mode === 'covers') {
      onResize = null;
      box.className = 'covers';
      box.innerHTML = books.map(coverTile).join('');
      return;
    }
    box.className = 'bookcase';
    onResize = () => drawShelf(books, box);
    drawShelf(books, box);
    // ryggfarge fra omslaget, fylles inn etter hvert
    for (const b of books) {
      if (spineColors.has(b.id) || b.spine) continue;
      coverColor(b).then((c) => {
        spineColors.set(b.id, c || fallbackColor(b.id));
        box.querySelectorAll(`[data-id="${b.id}"]`).forEach((el) => {
          el.style.background = spineColors.get(b.id).bg;
          el.style.color = spineColors.get(b.id).fg;
        });
      });
    }
  };
  app.querySelectorAll('.seg button').forEach((b) => (b.onclick = () => show(b.dataset.v)));
  show(localStorage.getItem('shelfView') === 'covers' ? 'covers' : 'shelf');
}

/* ---------- Bokskjema (ny + rediger) ---------- */
function bookFormHtml(b, submit) {
  const f = (n, l, extra = '') =>
    `<label>${l}<input name="${n}" value="${esc(b[n])}" ${extra}></label>`;
  return `<form id="bf" autocomplete="off">
    ${f('title', 'Tittel', 'required')}
    ${f('author', 'Forfatter')}
    <div class="row">${f('language', 'Språk')}${f('year', 'Utgivelsesår', 'inputmode="numeric"')}</div>
    <div class="row">${f('originalTitle', 'Original tittel')}${f('originalLanguage', 'Originalspråk')}</div>
    <label>Antall sider<input name="pages" type="number" inputmode="numeric" min="1" value="${esc(b.pages)}" required></label>
    <fieldset><legend>Hvor har du fått boken?</legend>
      <div class="chips">${SOURCES.map(
        (s) =>
          `<label><input type="radio" name="source" value="${s}" ${b.source === s ? 'checked' : ''} required><span>${s}</span></label>`
      ).join('')}</div>
    </fieldset>
    <label>Startet å lese<input type="date" name="startDate" value="${b.startDate}" required></label>
    <button class="primary" type="submit">${submit}</button>
  </form>`;
}

function readBookForm(form) {
  const v = Object.fromEntries(new FormData(form));
  for (const k of Object.keys(v)) if (typeof v[k] === 'string') v[k] = v[k].trim();
  v.pages = Number(v.pages) || null;
  return v;
}

function startedAtFor(dateStr, existingIso) {
  if (existingIso && localDate(existingIso) === dateStr) return existingIso;
  if (dateStr === localDate(new Date())) return new Date().toISOString();
  return new Date(`${dateStr}T12:00:00`).toISOString();
}

/* ---------- Ny bok ---------- */
const SLOTS = [
  ['front', 'Forsiden'],
  ['back', 'Baksiden'],
  ['info', 'Utgivelsesår'],
  ['spine', 'Ryggen'],
];

/** Lar deg dra en ramme rundt ryggen på et bilde. Gir {dataUrl, ratio} eller null hvis du avbryter. */
async function cropSpine(file) {
  const img = await resizeImage(file, 1400, 0.85);
  return new Promise((resolve) => {
    let rect = null;
    let finished = false;
    const finish = (v) => {
      if (finished) return;
      finished = true;
      if (dlg.open) dlg.close();
      resolve(v);
    };
    openDialog(`<h2>Ryggen på boken</h2>
      <p class="small muted">Dra en ramme rundt ryggen.</p>
      <div class="cropbox" id="cb"><img src="${img.dataUrl}" alt="" draggable="false"></div>
      <div class="stack" style="margin-top:14px">
        <button class="primary" id="cuse" type="button" disabled>Bruk utsnittet</button>
        <button class="ghost" id="call" type="button">Bruk hele bildet</button>
        <button class="link" id="ccancel" type="button">Avbryt</button>
      </div>`);
    dlg.addEventListener('close', () => finish(null), { once: true });
    const box = $('#cb', dlg);
    const sel = document.createElement('div');
    sel.className = 'selbox';
    sel.hidden = true;
    box.appendChild(sel);
    const pos = (e) => {
      const b = box.getBoundingClientRect();
      return { x: clamp((e.clientX - b.left) / b.width), y: clamp((e.clientY - b.top) / b.height) };
    };
    const norm = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
    const paint = (r) => {
      sel.hidden = !r;
      if (r) Object.assign(sel.style, { left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.w * 100 + '%', height: r.h * 100 + '%' });
    };
    let start = null;
    box.addEventListener('pointerdown', (e) => {
      box.setPointerCapture(e.pointerId);
      start = pos(e);
      paint({ x: start.x, y: start.y, w: 0, h: 0 });
    });
    box.addEventListener('pointermove', (e) => {
      if (start) paint(norm(start, pos(e)));
    });
    const end = (e, commit) => {
      if (!start) return;
      const r = norm(start, pos(e));
      start = null;
      if (commit && r.w > 0.03 && r.h > 0.05) rect = r;
      paint(rect);
      $('#cuse', dlg).disabled = !rect;
    };
    box.addEventListener('pointerup', (e) => end(e, true));
    box.addEventListener('pointercancel', (e) => end(e, false));
    const done = async (r) => {
      const out = await cropSpineImage(img.dataUrl, r);
      finish({ dataUrl: out.dataUrl, ratio: out.width / out.height });
    };
    $('#cuse', dlg).onclick = () => done(rect);
    $('#call', dlg).onclick = () => done({ x: 0, y: 0, w: 1, h: 1 });
    $('#ccancel', dlg).onclick = () => finish(null);
  });
}

async function viewNew(wishId) {
  chrome({ title: 'Ny bok', back: '#/' });
  const wish = wishId ? await db.get('wishes', wishId) : null;
  const photos = { front: null, back: null, info: null, spine: null };
  let error = '';

  const step1 = () => {
    const any = ['front', 'back', 'info'].some((k) => photos[k]);
    app.innerHTML = `
      ${wish ? `<p class="notice">Fra ønskelisten: <b>${esc(wish.title)}</b></p>` : ''}
      <p>Ta bilde av boken, så fyller appen ut resten.</p>
      <div class="slots">${SLOTS.map(
        ([k, l], i) => `<label class="slot ${photos[k] ? 'has' : ''}">
          <input type="file" accept="image/*" capture="environment" data-k="${k}" hidden>
          ${photos[k] ? `<img src="${photos[k].dataUrl}" alt="">` : svg(P.camera)}
          <span class="cap">${i + 1}. ${l}</span></label>`
      ).join('')}</div>
      <p class="small muted">Nr. 3 er siden inne i boken som viser utgivelsesår. Ryggen er valgfri og brukes i bokhylla.</p>
      ${error ? `<div class="notice err" style="margin-bottom:12px">${error}</div>` : ''}
      <div class="stack">
        <button class="primary" id="go" ${any ? '' : 'disabled'}>Les av bildene</button>
        <button class="link" id="manual" type="button">Fyll ut selv</button>
      </div>`;
    app.querySelectorAll('input[type=file]').forEach((inp) =>
      inp.addEventListener('change', async () => {
        const file = inp.files[0];
        if (!file) return;
        error = '';
        try {
          if (inp.dataset.k === 'spine') {
            const r = await cropSpine(file);
            if (r) photos.spine = r;
          } else photos[inp.dataset.k] = await resizeImage(file);
        } catch (e) {
          error = esc(e.message);
        }
        step1();
      })
    );
    $('#go').onclick = analyse;
    $('#manual').onclick = () => form({});
  };

  const analyse = async () => {
    if (!hasKey()) {
      error = 'Du må legge inn en API-nøkkel først (tannhjulet øverst til høyre), eller trykke «Fyll ut selv». Bildene dine ligger klare til du kommer tilbake hit.';
      step1();
      return;
    }
    app.innerHTML = `<div class="center"><div class="spinner"></div><p>Leser bildene …</p><p class="muted small">Tar vanligvis noen sekunder.</p></div>`;
    try {
      const r = await extractBook({
        front: photos.front?.dataUrl,
        back: photos.back?.dataUrl,
        info: photos.info?.dataUrl,
      });
      form(r, true);
    } catch (e) {
      error = esc(e.message);
      step1();
    }
  };

  const form = async (pre, fromAi = false) => {
    let thumb = null;
    const frontSrc = photos.front || photos.back;
    if (frontSrc) thumb = (await cropImage(frontSrc.dataUrl, { x: 0, y: 0, w: 1, h: 1 }, 240, 0.7)).dataUrl;
    const b = {
      title: pre.title || wish?.title || '',
      author: pre.author || wish?.author || '',
      language: pre.language || '',
      year: pre.year || '',
      originalTitle: pre.originalTitle || '',
      originalLanguage: pre.originalLanguage || '',
      pages: '',
      source: '',
      startDate: localDate(new Date()),
    };
    app.innerHTML = `${
      fromAi ? '<p class="notice">Sjekk at det stemmer, og fyll inn antall sider og hvor du har fått boken.</p>' : ''
    }${bookFormHtml(b, 'Legg på nattbordet')}`;
    $('#bf [name=pages]').focus({ preventScroll: true });
    $('#bf').onsubmit = async (e) => {
      e.preventDefault();
      const v = readBookForm(e.target);
      const book = {
        id: db.uid(),
        title: v.title,
        author: v.author,
        language: v.language,
        year: v.year,
        originalTitle: v.originalTitle,
        originalLanguage: v.originalLanguage,
        pages: v.pages,
        source: v.source,
        startedAt: startedAtFor(v.startDate),
        finishedAt: null,
        rating: null,
        thoughts: '',
        cover: thumb,
        spine: photos.spine?.dataUrl || null,
        spineRatio: photos.spine?.ratio || null,
      };
      await db.put('books', book);
      if (wish) await db.del('wishes', wish.id);
      location.hash = `#/book/${book.id}`;
    };
  };

  step1();
}

/* ---------- Rediger bok ---------- */
async function viewEdit(id) {
  const book = await db.get('books', id);
  if (!book) return (location.hash = '#/');
  chrome({ title: 'Rediger bok', back: `#/book/${id}` });
  app.innerHTML = `${bookFormHtml({ ...book, startDate: localDate(book.startedAt) }, 'Lagre endringer')}
    <button class="link red" id="del" type="button">Slett boken</button>`;
  $('#bf').onsubmit = async (e) => {
    e.preventDefault();
    const v = readBookForm(e.target);
    const { startDate, ...rest } = v;
    await db.put('books', { ...book, ...rest, startedAt: startedAtFor(startDate, book.startedAt) });
    location.hash = `#/book/${id}`;
  };
  $('#del').onclick = async () => {
    if (!confirm(`Slette «${book.title}» og alle sitatene fra den? Dette kan ikke angres.`)) return;
    await db.deleteBook(id);
    location.hash = '#/';
  };
}

/* ---------- Bokside ---------- */
const bbox = (rects, padding = 0) => {
  const x0 = Math.min(...rects.map((r) => r.x)) - padding;
  const y0 = Math.min(...rects.map((r) => r.y)) - padding;
  const x1 = Math.max(...rects.map((r) => r.x + r.w)) + padding;
  const y1 = Math.max(...rects.map((r) => r.y + r.h)) + padding;
  const x = clamp(x0);
  const y = clamp(y0);
  return { x, y, w: clamp(x1) - x, h: clamp(y1) - y };
};
const hlHtml = (r) =>
  `<div class="hl" style="left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%"></div>`;

function quoteCard(q) {
  const bb = bbox(q.rects, 0.03);
  return `<div class="card quote">
    <div class="qimg" style="aspect-ratio:${(bb.w * q.imgW) / (bb.h * q.imgH)}">
      <div class="qin" style="width:${100 / bb.w}%;left:${(-bb.x / bb.w) * 100}%;top:${(-bb.y / bb.h) * 100}%">
        <img src="${q.image}" alt="Markert sitat">${q.rects.map(hlHtml).join('')}
      </div>
    </div>
    ${q.text ? `<blockquote>${esc(q.text)}</blockquote>` : ''}
    ${q.comment ? `<p class="comment">${esc(q.comment)}</p>` : ''}
    <button class="link red small" data-delq="${q.id}" type="button">Slett sitat</button>
  </div>`;
}

async function viewBook(id) {
  const book = await db.get('books', id);
  if (!book) return (location.hash = '#/');
  const done = !!book.finishedAt;
  const stopped = !done && !!book.abandoned;
  const shelved = done || stopped;
  chrome({ title: shelved ? 'Bøker lest' : 'På nattbordet', back: shelved ? '#/shelf' : '#/' });
  const quotes = (await db.quotesFor(id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const days = readDays(book);
  const p = perDay(book);
  const translated = book.originalLanguage || book.originalTitle;
  const facts = [
    ['Språk', book.language],
    ['Utgivelsesår', book.year],
    translated ? ['Original tittel', book.originalTitle] : null,
    translated ? ['Originalspråk', book.originalLanguage] : null,
    ['Sider', book.pages],
    ['Fått', [book.source, book.sourceNote].filter(Boolean).join(' ')],
    ['Startet', fmtDate(book.startedAt)],
    done ? ['Ferdig', fmtDateTime(book.finishedAt)] : null,
  ].filter((f) => f && f[1]);

  app.innerHTML = `
    <div class="hero">${cover(book, 'big')}
      <div><h1>${esc(book.title)}</h1><p class="muted">${esc(book.author)}</p>
      ${done && book.rating ? `<div class="badge" style="width:64px;height:64px;font-size:1.5rem">${book.rating}<small style="font-size:.6rem;margin-top:8px">/10</small></div>` : ''}</div>
    </div>
    ${
      stopped
        ? `<div class="notice">Avbrutt etter ${book.pagesRead ?? '?'}${book.pages ? ` av ${book.pages}` : ''} sider.</div>
           ${book.thoughts ? `<h2>Mine tanker</h2><p class="thoughts">${esc(book.thoughts)}</p>` : ''}`
        : done
        ? `<div class="stats">
            <div class="stat"><b>${days}</b><span>${days === 1 ? 'dag' : 'dager'}</span></div>
            <div class="stat"><b>${p ? num(p) : '–'}</b><span>sider per dag</span></div>
            <div class="stat"><b>${book.pages || '–'}</b><span>sider</span></div></div>
          ${book.thoughts ? `<h2>Mine tanker</h2><p class="thoughts">${esc(book.thoughts)}</p>` : ''}`
        : `<p class="muted">Du har lest i ${days} ${days === 1 ? 'dag' : 'dager'}.</p>
           <div class="stack"><button class="primary" id="finish">Ferdig</button>
           <a class="ghost" href="#/quote/${id}">Legg til sitat</a></div>`
    }
    <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <h2>Sitater</h2>
    ${
      quotes.length
        ? `<div class="list">${quotes.map(quoteCard).join('')}</div>`
        : '<p class="muted">Ingen sitater ennå.</p>'
    }
    ${shelved ? `<div class="stack" style="margin-top:14px"><a class="ghost" href="#/quote/${id}">Legg til sitat</a></div>` : ''}
    <div class="stack" style="margin-top:18px;text-align:center">
      ${book.spine ? `<img src="${book.spine}" alt="Ryggen" style="height:110px;border-radius:3px;box-shadow:0 1px 4px rgba(0,0,0,.3)">` : ''}
      <label class="ghost" id="spinebtn">${book.spine ? 'Bytt bilde av ryggen' : 'Ta bilde av ryggen'}
        <input type="file" accept="image/*" capture="environment" hidden></label>
    </div>
    <a class="link" href="#/edit/${id}" style="display:block;text-align:center;margin-top:20px">Rediger opplysninger</a>`;
  $('#spinebtn input').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = await cropSpine(f);
    if (!r) return;
    await db.put('books', { ...book, spine: r.dataUrl, spineRatio: r.ratio });
    toast('Ryggbildet er lagret');
    viewBook(id);
  };

  if (!shelved) $('#finish').onclick = () => finishDialog(book);
  app.querySelectorAll('[data-delq]').forEach(
    (btn) =>
      (btn.onclick = async () => {
        if (!confirm('Slette dette sitatet?')) return;
        await db.del('quotes', btn.dataset.delq);
        viewBook(id);
      })
  );
}

function finishDialog(book) {
  let rating = null;
  openDialog(`<h2>Ferdig med boken!</h2>
    <div class="stack">
      <div><label>Hvilken karakter gir du? (1–10)</label>
        <div class="rating" style="margin-top:8px">${Array.from(
          { length: 10 },
          (_, i) => `<button type="button" data-n="${i + 1}">${i + 1}</button>`
        ).join('')}</div></div>
      <label>Tanker om boken<textarea id="thoughts" placeholder="Hva syntes du?"></textarea></label>
      <div class="row"><button class="ghost" id="cancel" type="button">Avbryt</button>
      <button class="primary" id="save" disabled>Lagre</button></div>
    </div>`);
  dlg.querySelectorAll('.rating button').forEach(
    (b) =>
      (b.onclick = () => {
        rating = Number(b.dataset.n);
        dlg.querySelectorAll('.rating button').forEach((x) => x.classList.toggle('on', x === b));
        $('#save', dlg).disabled = false;
      })
  );
  $('#cancel', dlg).onclick = () => dlg.close();
  $('#save', dlg).onclick = async () => {
    await db.put('books', {
      ...book,
      finishedAt: new Date().toISOString(),
      rating,
      thoughts: $('#thoughts', dlg).value.trim(),
    });
    dlg.close();
    toast('Boken er flyttet til bokhyllen 🎉');
    viewBook(book.id);
  };
}

/* ---------- Sitat ---------- */
async function viewQuote(bookId) {
  const book = await db.get('books', bookId);
  if (!book) return (location.hash = '#/');
  chrome({ title: 'Nytt sitat', back: `#/book/${bookId}` });
  let img = null;
  const rects = [];

  const pick = () => {
    app.innerHTML = `<p>Ta bilde av siden med setningen du vil ta vare på.</p>
      <label class="slot" style="aspect-ratio:auto;min-height:220px;width:100%">
        <input type="file" accept="image/*" capture="environment" hidden>
        ${svg(P.camera)}<span class="cap">Ta bilde</span></label>`;
    $('input[type=file]').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      app.innerHTML = '<div class="center"><div class="spinner"></div></div>';
      try {
        img = await resizeImage(f, 1600, 0.8);
        mark();
      } catch (err) {
        pick();
        toast(err.message);
      }
    };
  };

  const mark = () => {
    app.innerHTML = `<p>Dra fingeren over setningen for å markere den. Du kan markere flere linjer.</p>
      <div class="marker" id="mk"><img src="${img.dataUrl}" alt="" draggable="false"></div>
      <div class="row" style="margin:12px 0"><button class="ghost" id="undo" type="button">Angre</button>
        <button class="ghost" id="retake" type="button">Nytt bilde</button></div>
      <form class="stack" id="qf">
        <label>Dine tanker<textarea name="comment" placeholder="Hvorfor liker du denne?"></textarea></label>
        <button class="primary" type="submit" id="qsave" disabled>Lagre sitat</button>
      </form>`;
    const box = $('#mk');
    const refresh = () => {
      box.querySelectorAll('.hl').forEach((n) => n.remove());
      box.insertAdjacentHTML('beforeend', rects.map(hlHtml).join(''));
      $('#qsave').disabled = !rects.length;
    };
    const pos = (e) => {
      const b = box.getBoundingClientRect();
      return { x: clamp((e.clientX - b.left) / b.width), y: clamp((e.clientY - b.top) / b.height) };
    };
    const norm = (a, b) => ({
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      w: Math.abs(a.x - b.x),
      h: Math.abs(a.y - b.y),
    });
    let start = null;
    let live = null;
    const setLive = (r) => {
      Object.assign(live.style, {
        left: r.x * 100 + '%',
        top: r.y * 100 + '%',
        width: r.w * 100 + '%',
        height: r.h * 100 + '%',
      });
    };
    box.addEventListener('pointerdown', (e) => {
      box.setPointerCapture(e.pointerId);
      start = pos(e);
      live = document.createElement('div');
      live.className = 'hl';
      box.appendChild(live);
      setLive({ x: start.x, y: start.y, w: 0, h: 0 });
    });
    box.addEventListener('pointermove', (e) => {
      if (start) setLive(norm(start, pos(e)));
    });
    const end = (e, commit) => {
      if (!start) return;
      const r = norm(start, pos(e));
      start = null;
      live.remove();
      if (commit && r.w > 0.02 && r.h > 0.008) rects.push(r);
      refresh();
    };
    box.addEventListener('pointerup', (e) => end(e, true));
    box.addEventListener('pointercancel', (e) => end(e, false));
    $('#undo').onclick = () => {
      rects.pop();
      refresh();
    };
    $('#retake').onclick = () => {
      rects.length = 0;
      pick();
    };
    $('#qf').onsubmit = async (e) => {
      e.preventDefault();
      const q = {
        id: db.uid(),
        bookId,
        image: img.dataUrl,
        imgW: img.width,
        imgH: img.height,
        rects: [...rects],
        comment: new FormData(e.target).get('comment').trim(),
        text: '',
        createdAt: new Date().toISOString(),
      };
      await db.put('quotes', q);
      transcribeQuote(q);
      location.hash = `#/book/${bookId}`;
    };
  };

  pick();
}

/** Skriver av teksten i de markerte områdene i bakgrunnen (hvis API-nøkkel finnes). */
async function transcribeQuote(q) {
  if (!hasKey()) return;
  try {
    const sorted = [...q.rects].sort((a, b) => a.y - b.y);
    const crops = [];
    for (const r of sorted) {
      const pad = 0.006;
      const rr = { x: clamp(r.x - pad), y: clamp(r.y - pad), w: Math.min(1, r.w + 2 * pad), h: Math.min(1, r.h + 2 * pad) };
      crops.push((await cropImage(q.image, rr, 1200)).dataUrl);
    }
    const text = await transcribe(crops);
    const cur = await db.get('quotes', q.id);
    if (!cur || !text) return;
    cur.text = text;
    await db.put('quotes', cur);
    if (location.hash === `#/book/${q.bookId}`) viewBook(q.bookId);
  } catch (e) {
    console.warn('Kunne ikke skrive av sitatet', e);
  }
}

/* ---------- Ønsker å lese ---------- */
async function viewWishes() {
  chrome({ title: 'Ønsker å lese', tab: 'wishes' });
  const wishes = (await db.all('wishes')).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  app.innerHTML = `${
    wishes.length
      ? `<div class="list">${wishes
          .map(
            (w) => `<div class="card">
              <div class="t" style="font-weight:650">${esc(w.title)}</div>
              <div class="muted">${esc(w.author)}</div>
              ${w.note ? `<div class="small" style="margin-top:6px;font-style:italic">${esc(w.note)}</div>` : ''}
              <div class="row" style="margin-top:12px">
                <a class="ghost" style="min-height:44px" href="#/new/${w.id}">Start å lese</a>
                <button class="link red" data-delw="${w.id}" type="button" style="width:auto;flex:none">Fjern</button>
              </div></div>`
          )
          .join('')}</div>`
      : emptyState('Ingen ønsker ennå', 'Skriv ned bøker du vil lese, eller ta bilde av dem.')
  }<button class="fab" id="addw" type="button" style="border:0;font-family:inherit">${svg(P.plus)} Legg til</button>`;
  $('#addw').onclick = () => wishDialog();
  app.querySelectorAll('[data-delw]').forEach(
    (b) =>
      (b.onclick = async () => {
        if (!confirm('Fjerne fra ønskelisten?')) return;
        await db.del('wishes', b.dataset.delw);
        viewWishes();
      })
  );
}

function wishDialog() {
  openDialog(`<h2>Ønsker å lese</h2>
    <form class="stack" id="wf" autocomplete="off">
      <button class="ghost" id="wphoto" type="button">${svg(P.camera)} Ta bilde av boken</button>
      <input type="file" id="wfile" accept="image/*" capture="environment" hidden>
      <div id="wmsg"></div>
      <label>Tittel<input name="title" required></label>
      <label>Forfatter<input name="author"></label>
      <label>Hvor kom du over den?<input name="note" placeholder="F.eks. Tips fra kollega"></label>
      <div class="row"><button class="ghost" id="wcancel" type="button">Avbryt</button>
      <button class="primary" type="submit">Legg til</button></div>
    </form>`);
  const form = $('#wf', dlg);
  const msg = $('#wmsg', dlg);
  $('#wcancel', dlg).onclick = () => dlg.close();
  $('#wphoto', dlg).onclick = () => {
    if (!hasKey()) {
      msg.innerHTML = '<div class="notice err">Legg inn API-nøkkel i innstillinger for å lese av bilder.</div>';
      return;
    }
    $('#wfile', dlg).click();
  };
  $('#wfile', dlg).onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    msg.innerHTML = '<div class="notice">Leser bildet …</div>';
    try {
      const { dataUrl } = await resizeImage(f);
      const r = await extractCover(dataUrl);
      if (r.title) form.title.value = r.title;
      if (r.author) form.author.value = r.author;
      msg.innerHTML = r.title
        ? '<div class="notice">Sjekk at det stemmer, og skriv gjerne hvor du kom over boken.</div>'
        : '<div class="notice err">Fant ikke tittelen. Skriv den inn selv.</div>';
      form.note.focus();
    } catch (err) {
      msg.innerHTML = `<div class="notice err">${esc(err.message)}</div>`;
    }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    await db.put('wishes', {
      id: db.uid(),
      title: v.title.trim(),
      author: v.author.trim(),
      note: v.note.trim(),
      createdAt: new Date().toISOString(),
    });
    dlg.close();
    viewWishes();
  };
}

/* ---------- Innsikt ---------- */
const count = (arr, f) => {
  const m = new Map();
  for (const x of arr) {
    const k = f(x);
    if (k == null || k === '') continue;
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m].sort((a, b) => b[1] - a[1]);
};
const bars = (entries) => {
  const max = Math.max(...entries.map((e) => e[1]));
  return entries
    .map(
      ([k, v]) =>
        `<div class="brow"><span class="bl">${esc(k)}</span><span class="bt"><i style="width:${(v / max) * 100}%"></i></span><span class="bv">${v}</span></div>`
    )
    .join('');
};
const columns = (items) => {
  const max = Math.max(1, ...items.map((i) => i.v));
  return `<div class="cols">${items
    .map(
      (i) =>
        `<div class="col"><u>${i.v || ''}</u><i class="${i.v ? '' : 'zero'}" style="height:${(i.v / max) * 78}%"></i><em>${esc(i.l)}</em></div>`
    )
    .join('')}</div>`;
};

async function viewInsights() {
  chrome({ title: 'Innsikt', tab: 'insights' });
  const books = (await db.all('books')).filter((b) => b.finishedAt);
  const quotes = await db.all('quotes');
  const wishes = await db.all('wishes');
  if (!books.length) {
    app.innerHTML = emptyState('Ingen innsikt ennå', 'Når du har fullført din første bok, dukker statistikken opp her.');
    return;
  }
  const now = new Date();
  const thisYear = books.filter((b) => new Date(b.finishedAt).getFullYear() === now.getFullYear());
  const withPages = books.filter((b) => b.pages);
  const totalPages = withPages.reduce((s, b) => s + b.pages, 0);
  const totalDays = withPages.reduce((s, b) => s + readDays(b), 0);
  const avgDays = books.reduce((s, b) => s + readDays(b), 0) / books.length;
  const rated = books.filter((b) => b.rating);
  const avgRating = rated.length ? rated.reduce((s, b) => s + b.rating, 0) / rated.length : null;

  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({
      l: MONTHS[d.getMonth()].slice(0, 3),
      v: books.filter((b) => {
        const f = new Date(b.finishedAt);
        return f.getFullYear() === d.getFullYear() && f.getMonth() === d.getMonth();
      }).length,
    });
  }
  const ratings = Array.from({ length: 10 }, (_, i) => ({
    l: String(i + 1),
    v: rated.filter((b) => b.rating === i + 1).length,
  }));
  const isTranslated = (b) =>
    b.originalLanguage && b.originalLanguage.toLowerCase() !== (b.language || '').toLowerCase();
  const translated = books.filter(isTranslated);
  const authors = count(books, (b) => b.author)
    .filter(([, n]) => n > 1)
    .slice(0, 5);
  const top = [...rated].sort((a, b) => b.rating - a.rating || b.finishedAt.localeCompare(a.finishedAt)).slice(0, 3);
  const fastest = [...withPages].sort((a, b) => perDay(b) - perDay(a))[0];
  const longest = [...withPages].sort((a, b) => b.pages - a.pages)[0];
  const link = (b) => `<a href="#/book/${b.id}">${esc(b.title)}</a>`;

  const section = (title, body) => `<h2>${title}</h2><div class="card">${body}</div>`;
  app.innerHTML = `
    <div class="tiles">
      <div class="tile"><b>${books.length}</b><span>bøker lest</span></div>
      <div class="tile"><b>${thisYear.length}</b><span>i ${now.getFullYear()}</span></div>
      <div class="tile"><b>${totalPages.toLocaleString('nb-NO')}</b><span>sider totalt</span></div>
      <div class="tile"><b>${totalDays ? num(Math.round((totalPages / totalDays) * 10) / 10) : '–'}</b><span>sider per dag i snitt</span></div>
      <div class="tile"><b>${num(Math.round(avgDays * 10) / 10)}</b><span>dager per bok i snitt</span></div>
      <div class="tile"><b>${avgRating ? num(Math.round(avgRating * 10) / 10) : '–'}</b><span>snittkarakter</span></div>
    </div>
    ${section('Bøker per måned', columns(months))}
    ${rated.length ? section('Karakterer', columns(ratings)) : ''}
    ${section('Hvor kommer bøkene fra?', bars(count(books, (b) => b.source)) || '<p class="muted">Ingen data</p>')}
    ${section('Språk', bars(count(books, (b) => b.language)) || '<p class="muted">Ingen data</p>')}
    ${section(
      'Oversatte bøker',
      `<p>${translated.length} av ${books.length} bøker er oversatt.</p>${
        translated.length ? bars(count(translated, (b) => b.originalLanguage)) : ''
      }`
    )}
    ${authors.length ? section('Forfattere du har lest mest', bars(authors)) : ''}
    ${section(
      'Rekorder',
      [
        top.length ? `<div class="rec"><span>Høyest vurdert</span><span>${top.map(link).join('<br>')}</span></div>` : '',
        fastest ? `<div class="rec"><span>Raskest lest</span><span>${link(fastest)}<br><span class="muted small">${num(perDay(fastest))} sider/dag</span></span></div>` : '',
        longest ? `<div class="rec"><span>Tykkeste bok</span><span>${link(longest)}<br><span class="muted small">${longest.pages} sider</span></span></div>` : '',
      ].join('')
    )}
    <p class="muted small" style="margin-top:18px">${quotes.length} sitater samlet · ${wishes.length} bøker på ønskelisten</p>`;
}

/* ---------- Innstillinger ---------- */
function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function exportCsv() {
  const books = (await db.all('books')).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const head = ['Tittel', 'Forfatter', 'Språk', 'Original tittel', 'Originalspråk', 'Utgivelsesår', 'Sider', 'Fått', 'Startet', 'Ferdig', 'Dager', 'Sider per dag', 'Karakter', 'Tanker'];
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = books.map((b) =>
    [
      b.title, b.author, b.language, b.originalTitle, b.originalLanguage, b.year, b.pages, [b.source, b.sourceNote].filter(Boolean).join(' '),
      localDate(b.startedAt), b.finishedAt ? localDate(b.finishedAt) : '',
      b.finishedAt ? readDays(b) : '', b.finishedAt ? num(perDay(b) ?? '') : '',
      b.rating ?? '', b.thoughts,
    ].map(cell).join(';')
  );
  download('bokloggen.csv', new Blob(['\ufeff' + [head.map(cell).join(';'), ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
}

async function viewSettings() {
  chrome({ title: 'Innstillinger', back: '#/' });
  const model = localStorage.getItem('model') || DEFAULT_MODEL;
  const cloud = db.mode() === 'github';
  const cfg = db.cloudConfig();
  const lc = cloud ? await db.localCounts() : null;
  const stillLocal = lc && lc.books + lc.wishes + lc.quotes > 0;
  const lagring = cloud
    ? `<h2>Lagring</h2>
      <div class="notice">Dataene dine lagres i det private GitHub-repoet <b>${esc(cfg.repo)}</b>. Telefonen har ingen kopi av bøkene dine.</div>
      <div class="stack" style="margin-top:12px">
        ${
          stillLocal
            ? `<div class="notice err">Det ligger fortsatt ${describeCounts(lc)} på telefonen.</div>
               <button class="ghost" id="mv" type="button">Flytt til GitHub og slett fra telefonen</button>`
            : ''
        }
        <button class="link red" id="gdis" type="button">Koble fra GitHub</button>
      </div>`
    : `<h2>Lagring</h2>
      <p class="small muted">Nå lagres alt på denne telefonen. Du kan i stedet lagre i et privat GitHub-repo, så ligger bøkene dine utenfor telefonen.</p>
      <form class="stack" id="ghf" autocomplete="off">
        <label>Repo (eier/navn)<input name="repo" placeholder="brukernavn/bokloggen-data" autocapitalize="off" autocorrect="off" spellcheck="false" required></label>
        <label>Token<input type="password" name="token" placeholder="github_pat_…" autocapitalize="off" autocorrect="off" spellcheck="false" required></label>
        <div id="ghmsg"></div>
        <button class="primary" type="submit">Koble til GitHub</button>
        <details class="small muted"><summary>Slik gjør du det</summary>
          <ol>
            <li>Opprett et <b>privat</b> repo på GitHub, med README.</li>
            <li>GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token.</li>
            <li>Repository access: Only select repositories → velg repoet ditt.</li>
            <li>Permissions → Repository permissions → <b>Contents: Read and write</b>.</li>
            <li>Velg lengst mulig utløpsdato, og lim inn repo og token her.</li>
          </ol>
        </details>
      </form>`;
  app.innerHTML = `
    <h2 style="margin-top:0">AI-lesing av bilder</h2>
    <form class="stack" id="kf" autocomplete="off">
      <p class="small muted">For å lese bøkene trenger appen en API-nøkkel fra Anthropic (egen konto i Anthropic Console, ikke samme som en Claude-chat-konto). Nøkkelen lagres bare på denne telefonen. Bildene sendes til Anthropic når de leses.</p>
      <label>API-nøkkel<input type="password" name="key" placeholder="${hasKey() ? '•••••••• (lagret – skriv for å bytte)' : 'sk-ant-…'}" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
      <label>Modell<select name="model">
        <option value="claude-sonnet-5-6" ${model === 'claude-sonnet-5-6' ? 'selected' : ''}>Claude Sonnet 5.6 (anbefalt)</option>
        <option value="claude-haiku-5-5" ${model === 'claude-haiku-5-5' ? 'selected' : ''}>Claude Haiku 5.5 (rimeligere)</option>
      </select></label>
      <button class="primary" type="submit">Lagre</button>
      ${hasKey() ? '<button class="link red" id="rmkey" type="button">Fjern lagret nøkkel</button>' : ''}
    </form>
    ${lagring}
    <h2>Dine data</h2>
    <p class="small muted">${
      cloud
        ? 'Last ned en kopi av alt som ligger i GitHub, eller legg inn en kopi (f.eks. fra Excel-importen).'
        : 'Alt ligger lagret på denne telefonen. Ta sikkerhetskopi av og til, spesielt før du bytter telefon.'
    }</p>
    <div class="stack">
      <button class="ghost" id="bk" type="button">Last ned sikkerhetskopi</button>
      <button class="ghost" id="rs" type="button">Gjenopprett fra fil</button>
      <input type="file" id="rsf" accept="application/json,.json" hidden>
      <button class="ghost" id="csv" type="button">Eksporter til Excel (CSV)</button>
    </div>`;
  $('#kf').onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    const key = f.key.value.trim();
    if (key) localStorage.setItem('apiKey', key);
    localStorage.setItem('model', f.model.value);
    toast('Lagret');
    viewSettings();
  };
  const rm = $('#rmkey');
  if (rm)
    rm.onclick = () => {
      localStorage.removeItem('apiKey');
      toast('Nøkkelen er fjernet');
      viewSettings();
    };
  $('#bk').onclick = async () => {
    const d = new Date();
    download(`bokloggen-${localDate(d)}.json`, new Blob([JSON.stringify(await db.exportAll())], { type: 'application/json' }));
  };
  $('#rs').onclick = () => $('#rsf').click();
  $('#rsf').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      await db.importAll(JSON.parse(await f.text()));
      toast('Sikkerhetskopien er lagt inn');
    } catch (err) {
      toast(err.message || 'Kunne ikke lese filen');
    }
  };
  $('#csv').onclick = exportCsv;

  const ghf = $('#ghf');
  if (ghf)
    ghf.onsubmit = async (e) => {
      e.preventDefault();
      const msg = $('#ghmsg');
      msg.innerHTML = '';
      try {
        const r = await db.connect(ghf.repo.value.trim(), ghf.token.value.trim());
        if (
          r.local &&
          confirm(`Det ligger ${describeCounts(r.local)} på telefonen. Flytte dem til GitHub og slette dem fra telefonen?`)
        )
          await db.moveLocalToCloud();
        toast('Koblet til GitHub');
        viewSettings();
      } catch (err) {
        msg.innerHTML = `<div class="notice err">${esc(err.message)}</div>`;
      }
    };
  const mv = $('#mv');
  if (mv)
    mv.onclick = async () => {
      if (!confirm('Flytte dataene fra telefonen til GitHub og slette dem fra telefonen?')) return;
      await db.moveLocalToCloud();
      toast('Flyttet til GitHub');
      viewSettings();
    };
  const gdis = $('#gdis');
  if (gdis)
    gdis.onclick = () => {
      if (!confirm('Koble fra GitHub? Dataene blir liggende i repoet, men appen viser ikke bøkene før du kobler til igjen.')) return;
      db.disconnect();
      toast('Koblet fra GitHub');
      viewSettings();
    };
}

/* ---------- Start ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.();

const describeCounts = (c) => `${c.books} bøker, ${c.wishes} ønsker og ${c.quotes} sitater`;

// Vis «Lagrer …» hvis en lagring tar mer enn et øyeblikk (blokkerer også dobbelttrykk).
let busyTimer;
db.onBusy((on) => {
  clearTimeout(busyTimer);
  if (on) busyTimer = setTimeout(() => ($('#busy').hidden = false), 200);
  else $('#busy').hidden = true;
});

window.addEventListener('unhandledrejection', (e) => {
  console.error(e.reason);
  toast(e.reason?.message || 'Noe gikk galt');
});

// Når du kommer tilbake til appen: hent endringer gjort fra en annen enhet.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || db.mode() !== 'github') return;
  try {
    if (!(await db.refresh())) return;
    if (!dlg.open && /^#\/($|shelf|wishes|insights|book\/)/.test(location.hash)) route();
  } catch {
    /* ingen nett akkurat nå */
  }
});

async function start() {
  app.innerHTML = '<div class="center"><div class="spinner"></div><p>Henter bøkene dine …</p></div>';
  try {
    await db.init();
  } catch (e) {
    chrome({ title: 'Bokloggen' });
    app.innerHTML = `<div class="notice err">${esc(e.message)}</div>
      <div class="stack" style="margin-top:14px">
        <button class="primary" id="retry" type="button">Prøv igjen</button>
        <button class="link red" id="gdis2" type="button">Koble fra GitHub</button>
      </div>`;
    $('#retry').onclick = start;
    $('#gdis2').onclick = () => {
      if (!confirm('Koble fra GitHub? Dataene blir liggende i repoet.')) return;
      db.disconnect();
      start();
    };
    return;
  }
  route();
}
start();
