// AI-lesing av bokbilder via Claude (Anthropic Messages API).
// API-nøkkelen ligger kun i localStorage på denne enheten.
const API_URL = 'https://api.anthropic.com/v1/messages';
export const DEFAULT_MODEL = 'claude-sonnet-5-6';

export const hasKey = () => !!localStorage.getItem('apiKey');

const imageBlock = (dataUrl) => ({
  type: 'image',
  source: { type: 'base64', media_type: 'image/jpeg', data: dataUrl.split(',')[1] },
});

async function call(content, maxTokens = 600) {
  const key = localStorage.getItem('apiKey');
  if (!key) throw new Error('Mangler API-nøkkel. Legg den inn under innstillinger.');
  const model = localStorage.getItem('model') || DEFAULT_MODEL;
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        messages: [{ role: 'user', content }],
      }),
    });
  } catch {
    throw new Error('Fikk ikke kontakt med AI-tjenesten. Sjekk nettforbindelsen.');
  }
  if (!res.ok) {
    let msg = '';
    try {
      msg = (await res.json()).error?.message || '';
    } catch {
      /* ignorer */
    }
    if (res.status === 401) throw new Error('API-nøkkelen ble avvist. Sjekk at den er riktig.');
    throw new Error(`AI-feil (${res.status}). ${msg}`.trim());
  }
  const data = await res.json();
  return data.content
    .filter((c) => c.type === 'text')
    .map((c) => c.text)
    .join('');
}

function parseJson(text) {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('Kunne ikke tolke svaret fra AI.');
  return JSON.parse(text.slice(a, b + 1));
}

const str = (v) => (v == null ? '' : String(v).trim());

const BOOK_RULES = `Svar KUN med ett JSON-objekt, uten forklaring, med disse nøklene:
{"title": string|null, "author": string|null, "language": string|null, "originalTitle": string|null, "originalLanguage": string|null, "year": number|null}

Regler:
- Bruk null for alt du ikke finner. Ikke gjett.
- author: forfatterens fulle navn (ikke oversetter eller illustratør). Flere forfattere skilles med komma.
- language: språket denne utgaven er skrevet på, på norsk med stor forbokstav (f.eks. "Norsk", "Engelsk", "Svensk").
- originalTitle og originalLanguage: kun hvis boken er oversatt. Kolofonsiden har ofte "Originaltittel: ..." eller "Oversatt fra ...". Hvis boken ikke er oversatt: null.
- year: utgivelsesår for denne utgaven (fra kolofon/opphavsrettsside). Hvis bare første utgave er oppgitt, bruk det året.
- title: bokens tittel uten undertittel hvis undertittel står separat.`;

/** Leser tittel, forfatter m.m. fra opptil tre bilder. */
export async function extractBook({ front, back, info }) {
  const content = [];
  const add = (label, d) => {
    if (!d) return;
    content.push({ type: 'text', text: label });
    content.push(imageBlock(d));
  };
  add('Bilde 1: forsiden av boken.', front);
  add('Bilde 2: baksiden av boken.', back);
  add('Bilde 3: kolofon-/tittelsiden inne i boken (utgivelsesinformasjon).', info);
  content.push({
    type: 'text',
    text: `Dette er bilder av en bok. Les av bokinformasjonen.\n\n${BOOK_RULES}`,
  });
  const r = parseJson(await call(content));
  const year = String(r.year ?? '').match(/\d{4}/);
  return {
    title: str(r.title),
    author: str(r.author),
    language: str(r.language),
    originalTitle: str(r.originalTitle),
    originalLanguage: str(r.originalLanguage),
    year: year ? year[0] : '',
  };
}

/** Leser kun tittel og forfatter fra ett bilde (til ønskelisten). */
export async function extractCover(dataUrl) {
  const r = parseJson(
    await call(
      [
        imageBlock(dataUrl),
        {
          type: 'text',
          text: `Dette er et bilde av en bok. Les av tittel og forfatter.\nSvar KUN med JSON: {"title": string|null, "author": string|null}. Bruk null hvis du ikke finner det. Ikke gjett.`,
        },
      ],
      300
    )
  );
  return { title: str(r.title), author: str(r.author) };
}

/** Skriver av teksten i et utklipp fra en boksside. */
export async function transcribe(dataUrls) {
  const urls = Array.isArray(dataUrls) ? dataUrls : [dataUrls];
  const t = await call(
    [
      ...urls.map(imageBlock),
      {
        type: 'text',
        text: `${
          urls.length > 1 ? 'Bildene er utklipp av linjer fra samme sitat, i leserekkefølge. ' : ''
        }Skriv av teksten ordrett, på originalspråket. Svar kun med selve teksten, uten kommentarer eller anførselstegn. Slå sammen linjebrudd til sammenhengende setninger.`,
      },
    ],
    500
  );
  return t.trim();
}
