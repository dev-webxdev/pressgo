// Cœur de conversion, partagé entre le worker (OffscreenCanvas) et le repli sur le thread principal.
// Tout se passe sur l'appareil : aucune donnée n'est envoyée.

export function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function toBlob(canvas, type, quality) {
  if (canvas.convertToBlob) return canvas.convertToBlob({ type, quality });
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('encodage impossible'))), type, quality));
}

const LOSSLESS = new Set(['image/png']);
const PROXY_PIXELS = 1.2e6; // aperçu réduit (~1,2 Mpx) pour trouver la bonne qualité rapidement

function draw(src, w, h, type, bg) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  // JPG (et PDF, qui embarque du JPG) ne gèrent pas la transparence : on peint le fond choisi.
  if (type === 'image/jpeg') { ctx.fillStyle = bg || '#ffffff'; ctx.fillRect(0, 0, w, h); }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  return c;
}
const dims = (bmp, scale) => [Math.max(1, Math.round(bmp.width * scale)), Math.max(1, Math.round(bmp.height * scale))];

/** Décode puis convertit (bitmap toujours libéré, même en cas d'erreur). Utilisé par le worker et le repli. */
export async function convertBlob(blob, opts) {
  // imageOrientation 'from-image' : les photos prises de travers sont redressées automatiquement.
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  try {
    // « Faire pivoter » : un quart de tour par clic, appliqué avant la conversion (en plus du redressement automatique)
    let src = opts.rot ? rotated(bmp, opts.rot) : bmp;
    // « Rogner » : le cadre est donné dans l'image déjà redressée et tournée (voir cropRect)
    if (opts.crop) src = cropped(src, opts.crop);
    return { ...(await convertBitmap(src, opts)), srcW: src.width, alpha: !/jpe?g/.test(blob.type) && hasAlpha(bmp) };
  } finally { bmp.close?.(); }
}

/** L'image tournée de rot degrés (90, 180 ou 270) dans le sens des aiguilles d'une montre. */
function rotated(bmp, rot) {
  const side = rot % 180 !== 0;
  const c = makeCanvas(side ? bmp.height : bmp.width, side ? bmp.width : bmp.height);
  const g = c.getContext('2d');
  g.translate(c.width / 2, c.height / 2);
  g.rotate((rot * Math.PI) / 180);
  g.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
  return c;
}

/**
 * Rectangle en pixels d'un recadrage { x, y, w, h } (fractions de 0 à 1 de l'image redressée puis tournée).
 * Partagé avec l'aperçu « Avant » de la comparaison : les deux gardent exactement la même zone.
 */
export function cropRect(W, H, c) {
  const sx = Math.min(W - 1, Math.max(0, Math.round(c.x * W))), sy = Math.min(H - 1, Math.max(0, Math.round(c.y * H)));
  const sw = Math.max(1, Math.min(W, Math.round((c.x + c.w) * W)) - sx), sh = Math.max(1, Math.min(H, Math.round((c.y + c.h) * H)) - sy);
  return [sx, sy, sw, sh];
}
/** La zone gardée de l'image (copie, l'original n'est pas touché). */
function cropped(src, c) {
  const [sx, sy, sw, sh] = cropRect(src.width, src.height, c);
  const out = makeCanvas(sw, sh);
  out.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

/** L'image a-t-elle des zones transparentes ? (vérifié sur une petite copie, 64 px au plus) */
function hasAlpha(bmp) {
  try {
    const s = Math.min(1, 64 / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
    const c = makeCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    return false;
  } catch { return false; }
}

/** Le navigateur sait-il fabriquer ce format ? (ex. AVIF) */
export async function canEncode(type) {
  try { const c = makeCanvas(1, 1); c.getContext('2d').fillRect(0, 0, 1, 1); return (await toBlob(c, type)).type === type; }
  catch { return false; }
}

/**
 * Convertit une image décodée.
 * opts: { type, quality (0-1), maxBytes (0 = aucune), maxW (0 = originale), bg }
 * Retourne { blob, w, h, type }
 */
export async function convertBitmap(bmp, opts) {
  const { type, maxBytes, bg } = opts;
  const q0 = opts.quality ?? 0.85;
  let scale = opts.maxW && bmp.width > opts.maxW ? opts.maxW / bmp.width : 1;
  let last = null;

  for (let pass = 0; pass < 5; pass++) {
    const [w, h] = dims(bmp, scale);
    const c = draw(bmp, w, h, type, bg);
    const first = await toBlob(c, type, q0);
    last = { blob: first, w, h, type: first.type };
    if (!maxBytes || first.size <= maxBytes) return last;

    if (LOSSLESS.has(type)) { scale *= Math.sqrt(maxBytes / first.size) * 0.95; continue; }

    // 1) On cherche la qualité sur un échantillon : 4 morceaux pris en pleine résolution
    //    (même finesse de détails que l'image), assemblés en une petite mosaïque.
    const r = Math.min(1, Math.sqrt(PROXY_PIXELS / (w * h)));
    let proxy = c, factor = 1;
    if (r < 1) {
      const tw = Math.max(8, Math.round((w * r) / 2)), th = Math.max(8, Math.round((h * r) / 2));
      proxy = makeCanvas(tw * 2, th * 2);
      const px = proxy.getContext('2d');
      const spots = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
      spots.forEach(([fx, fy], i) => {
        const sx = Math.min(w - tw, Math.max(0, Math.round(w * fx - tw / 2)));
        const sy = Math.min(h - th, Math.max(0, Math.round(h * fy - th / 2)));
        px.drawImage(c, sx, sy, tw, th, (i % 2) * tw, Math.floor(i / 2) * th, tw, th);
      });
      factor = (w * h) / (tw * 2 * th * 2);
    }
    const budget = maxBytes * 0.95;
    const est = async (q) => (await toBlob(proxy, type, q)).size * factor;

    const atFloor = await est(0.3);
    if (atFloor > budget) { scale *= Math.sqrt(budget / atFloor) * 0.95; continue; }
    let lo = 0.3, hi = q0;
    for (let i = 0; i < 6; i++) { const mid = (lo + hi) / 2; if ((await est(mid)) <= budget) lo = mid; else hi = mid; }

    // 2) Un seul encodage en pleine taille (rarement deux ou trois).
    for (let q = lo, k = 0; k < 3; k++, q = Math.max(0.3, q - 0.07)) {
      const b = await toBlob(c, type, q);
      last = { blob: b, w, h, type: b.type };
      if (b.size <= maxBytes) return last;
    }
    scale *= 0.9;
  }
  return last;
}
