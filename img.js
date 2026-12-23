// Bildehjelpere: nedskalering og utklipp.

async function loadSource(blobOrUrl) {
  if (blobOrUrl instanceof Blob) {
    try {
      const bmp = await createImageBitmap(blobOrUrl, { imageOrientation: 'from-image' });
      return { src: bmp, w: bmp.width, h: bmp.height };
    } catch {
      /* faller tilbake til Image */
    }
    blobOrUrl = URL.createObjectURL(blobOrUrl);
  }
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('Kunne ikke lese bildet.'));
    i.src = blobOrUrl;
  });
  return { src: img, w: img.naturalWidth, h: img.naturalHeight };
}

function draw(src, sx, sy, sw, sh, max, quality) {
  const scale = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * scale));
  c.height = Math.max(1, Math.round(sh * scale));
  c.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return { dataUrl: c.toDataURL('image/jpeg', quality), width: c.width, height: c.height };
}

/** Skalerer ned et bilde (File/Blob eller dataURL). */
export async function resizeImage(input, max = 1568, quality = 0.8) {
  const { src, w, h } = await loadSource(input);
  return draw(src, 0, 0, w, h, max, quality);
}

/**
 * Klipper ut en bokrygg. Er utsnittet bredere enn høyt (boken lå flatt), roteres det 90° med
 * klokka, slik at ryggen står oppreist og teksten leses ovenfra og ned som på norske bøker.
 */
export async function cropSpineImage(dataUrl, r, max = 320, quality = 0.72) {
  const { src, w, h } = await loadSource(dataUrl);
  const sw = r.w * w;
  const sh = r.h * h;
  const rotate = sw > sh * 1.2;
  const scale = Math.min(1, max / Math.max(sw, sh));
  const cw = Math.max(1, Math.round(sw * scale));
  const ch = Math.max(1, Math.round(sh * scale));
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  if (rotate) {
    c.width = ch;
    c.height = cw;
    ctx.translate(ch, 0);
    ctx.rotate(Math.PI / 2);
  } else {
    c.width = cw;
    c.height = ch;
  }
  ctx.drawImage(src, r.x * w, r.y * h, sw, sh, 0, 0, cw, ch);
  return { dataUrl: c.toDataURL('image/jpeg', quality), width: c.width, height: c.height };
}

/** Klipper ut et område (normaliserte koordinater 0–1) fra en dataURL. */
export async function cropImage(dataUrl, r, max = 1200, quality = 0.85) {
  const { src, w, h } = await loadSource(dataUrl);
  return draw(src, r.x * w, r.y * h, r.w * w, r.h * h, max, quality);
}
