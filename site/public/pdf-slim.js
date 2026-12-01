// Alléger un PDF en gardant le texte (méthode « Garder le texte ») : le texte, les dessins et la mise en page
// ne bougent pas. Seules les photos à l'intérieur sont réduites (selon leur taille affichée sur la page)
// et réenregistrées en JPG. Tourne dans un worker (OffscreenCanvas) ou, à défaut, sur le thread principal.
// Tout se passe sur l'appareil : aucune donnée n'est envoyée.
import { PDFDocument, PDFName, PDFRawStream, PDFDict, PDFArray, PDFRef, PDFNumber, PDFStream, PDFBool, decodePDFRawStream } from './vendor/pdf-lib.min.js';
import { makeCanvas, toBlob } from './convert-core.js';

const N = (s) => PDFName.of(s);
/**
 * Erreur lisible par l'appli : code 'encrypted' (chiffré : l'appli demande à pdf.js s'il faut un mot de passe),
 * 'notpdf' (pas un PDF), 'broken' (abîmé), 'offline', 'fail'.
 */
export class PdfError extends Error { constructor(code) { super(code); this.name = 'PdfError'; this.code = code; } }

// Réglages essayés du plus beau au plus léger : [points par pouce, qualité JPG].
const LEVELS = [[200, 0.82], [150, 0.75], [150, 0.62], [120, 0.55], [100, 0.48], [85, 0.4], [72, 0.32]];
const FALLBACK_IN = 11.7; // taille d'affichage inconnue : on suppose au plus une page A4 (côté long, en pouces)
const MIN_PIXELS = 128 * 128, MIN_BYTES = 16 * 1024; // les petites images (logos, icônes) ne valent pas la peine

/**
 * bytes : Uint8Array du PDF. maxBytes : poids visé. onProgress({ step, k, n, pass }).
 * Retourne { blob, pages, images (photos allégées), reached (poids visé atteint) }.
 */
export async function slimPdf(bytes, { maxBytes, onProgress = () => {} }) {
  if (!hasHeader(bytes)) throw new PdfError('notpdf');
  let doc, pages;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
    pages = doc.getPages();
  } catch (e) {
    throw new PdfError(/encrypt/i.test(`${e?.name} ${e?.message}`) ? 'encrypted' : 'broken');
  }
  const ctx = doc.context;
  // chiffré (mot de passe à l'ouverture, ou seulement verrou contre les modifications) : pdf-lib ne sait pas le modifier
  if (ctx.trailerInfo.Encrypt) throw new PdfError('encrypted');
  if (!pages.length) throw new PdfError('broken');

  cleanUp(doc, pages);
  const shown = displayedSizes(ctx, pages, onProgress);
  const imgs = findImages(ctx, shown);

  const save = () => doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
  const done = (out, used, reached) => ({ blob: new Blob([out], { type: 'application/pdf' }), pages: pages.length, images: used, reached });
  if (!imgs.length) { onProgress({ step: 'save' }); const out = await save(); return done(out, 0, out.length <= maxBytes); }

  let pass = 0;
  const attempt = async (li) => {
    pass++;
    const [dpi, q] = LEVELS[li];
    let used = 0;
    for (let i = 0; i < imgs.length; i++) {
      onProgress({ step: 'img', k: i + 1, n: imgs.length, pass });
      if (await recompress(ctx, imgs[i], dpi, q)) used++;
    }
    onProgress({ step: 'save', pass });
    return { out: await save(), used };
  };

  try {
    // Le plus beau réglage d'abord ; s'il passe, c'est gagné.
    const first = await attempt(0);
    if (first.out.length <= maxBytes) return done(first.out, first.used, true);
    const last = LEVELS.length - 1;
    const low = await attempt(last);
    // Même le réglage le plus fort ne suffit pas : on rend le plus léger obtenu, et on le dira.
    if (low.out.length > maxBytes) return done(low.out, low.used, false);
    // Sinon, recherche du meilleur réglage qui passe (dichotomie).
    let lo = 0, hi = last, best = low;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      const r = await attempt(mid);
      if (r.out.length <= maxBytes) { hi = mid; best = r; } else lo = mid;
    }
    return done(best.out, best.used, true);
  } finally {
    for (const im of imgs) { im.base?.close?.(); im.base = null; }
  }
}

function hasHeader(b) {
  const head = new TextDecoder('latin1').decode(b.subarray(0, 1024));
  return head.includes('%PDF-');
}

// ---------- Ménage : infos cachées, objets inutiles, flux non compressés ----------
function cleanUp(doc, pages) {
  const ctx = doc.context;
  let title;
  try { title = doc.getTitle(); } catch { /* titre illisible */ }
  // Auteur, logiciel, dates, XMP… retirés ; seul le titre est gardé (affiché par les lecteurs PDF).
  doc.catalog.delete(N('Metadata'));
  doc.catalog.delete(N('PieceInfo'));
  for (const p of pages) { p.node.delete(N('Metadata')); p.node.delete(N('PieceInfo')); p.node.delete(N('Thumb')); }
  ctx.trailerInfo.Info = undefined;
  if (title) doc.setTitle(title);

  // Objets que plus rien n'utilise (anciennes versions, miniatures…) : retirés.
  const seen = new Set();
  const stack = [ctx.trailerInfo.Root, ctx.trailerInfo.Info];
  while (stack.length) {
    const o = stack.pop();
    if (!o) continue;
    if (o instanceof PDFRef) { if (!seen.has(o.tag)) { seen.add(o.tag); stack.push(ctx.lookup(o)); } }
    else if (o instanceof PDFDict) for (const [, v] of o.entries()) stack.push(v);
    else if (o instanceof PDFArray) for (let i = 0; i < o.size(); i++) stack.push(o.get(i));
    else if (o instanceof PDFStream) stack.push(o.dict);
  }
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!seen.has(ref.tag)) { ctx.delete(ref); continue; }
    // Flux enregistrés sans compression : compressés sans perte.
    if (obj instanceof PDFRawStream && !obj.dict.has(N('Filter')) && obj.contents.length > 256) {
      const s = ctx.flateStream(obj.contents);
      for (const [k, v] of obj.dict.entries()) if (k !== N('Length') && k !== N('DecodeParms')) s.dict.set(k, v);
      ctx.assign(ref, s);
    }
  }
}

// ---------- Taille d'affichage des images (lecture des pages) ----------
const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const ID = [1, 0, 0, 1, 0, 0];

function streamBytes(s) {
  if (s instanceof PDFRawStream) return decodePDFRawStream(s).decode();
  return s.getContents();
}
function numbers(ctx, o) {
  const a = ctx.lookup(o);
  if (!(a instanceof PDFArray)) return null;
  const out = [];
  for (let i = 0; i < a.size(); i++) { const v = ctx.lookup(a.get(i)); if (!(v instanceof PDFNumber)) return null; out.push(v.asNumber()); }
  return out;
}

/** ref.tag → [largeur, hauteur] affichées, en points (la plus grande sur toutes les pages). */
function displayedSizes(ctx, pages, onProgress) {
  const sizes = new Map();
  pages.forEach((p, i) => {
    onProgress({ step: 'scan', k: i + 1, n: pages.length });
    try {
      const c = p.node.Contents();
      const list = c instanceof PDFArray ? Array.from({ length: c.size() }, (_, k) => ctx.lookup(c.get(k))) : [c];
      const parts = list.filter((s) => s instanceof PDFStream).map(streamBytes);
      const all = new Uint8Array(parts.reduce((n, b) => n + b.length + 1, 0));
      let at = 0;
      for (const b of parts) { all.set(b, at); at += b.length; all[at++] = 10; }
      scan(ctx, all, p.node.Resources(), ID, sizes, 0);
    } catch { /* page impossible à lire : ses images prendront la taille par défaut */ }
  });
  return sizes;
}

const SPACE = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);
const word = (b, i, j) => String.fromCharCode.apply(null, b.subarray(i, j));

// Lecture minimale des instructions d'une page : on suit seulement q / Q / cm (position) et Do (image ou groupe).
function scan(ctx, b, res, base, sizes, depth) {
  const xo = res instanceof PDFDict ? ctx.lookup(res.get(N('XObject'))) : null;
  let ctm = base;
  const saved = [], ops = [];
  const L = b.length;
  let i = 0;
  while (i < L) {
    const c = b[i];
    if (SPACE.has(c)) { i++; continue; }
    if (c === 37) { while (i < L && b[i] !== 10 && b[i] !== 13) i++; continue; } // % commentaire
    if (c === 40) { // (chaîne)
      let d = 1; i++;
      while (i < L && d) { const x = b[i++]; if (x === 92) i++; else if (x === 40) d++; else if (x === 41) d--; }
      ops.push(null); continue;
    }
    if (c === 60) { if (b[i + 1] === 60) { i += 2; continue; } while (i < L && b[i] !== 62) i++; i++; ops.push(null); continue; }
    if (c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 41) { i++; continue; }
    if (c === 47) { let j = i + 1; while (j < L && !SPACE.has(b[j]) && !DELIM.has(b[j])) j++; ops.push({ name: word(b, i + 1, j) }); i = j; continue; }
    let j = i;
    while (j < L && !SPACE.has(b[j]) && !DELIM.has(b[j])) j++;
    const w = word(b, i, j);
    i = j;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) { ops.push(+w); continue; }
    if (w === 'q') { if (saved.length < 64) saved.push(ctm); }
    else if (w === 'Q') ctm = saved.pop() || base;
    else if (w === 'cm') { const m = ops.slice(-6); if (m.length === 6 && m.every((x) => typeof x === 'number')) ctm = mul(m, ctm); }
    else if (w === 'Do') { const nm = ops[ops.length - 1]; if (nm?.name && xo instanceof PDFDict) xobject(ctx, xo, nm.name, res, ctm, sizes, depth); }
    else if (w === 'BI') i = skipInlineImage(b, i);
    ops.length = 0;
  }
}

function xobject(ctx, xo, name, res, ctm, sizes, depth) {
  const ref = xo.get(N(name));
  const obj = ctx.lookup(ref);
  if (!(obj instanceof PDFStream)) return;
  const sub = obj.dict.get(N('Subtype'));
  if (sub === N('Image') && ref instanceof PDFRef) {
    const w = Math.hypot(ctm[0], ctm[1]), h = Math.hypot(ctm[2], ctm[3]);
    const prev = sizes.get(ref.tag) || [0, 0];
    sizes.set(ref.tag, [Math.max(prev[0], w), Math.max(prev[1], h)]);
  } else if (sub === N('Form') && depth < 4) {
    try {
      const m = numbers(ctx, obj.dict.get(N('Matrix'))) || ID;
      const r2 = ctx.lookup(obj.dict.get(N('Resources')));
      scan(ctx, streamBytes(obj), r2 instanceof PDFDict ? r2 : res, mul(m, ctm), sizes, depth + 1);
    } catch { /* groupe illisible */ }
  }
}

// Image « en ligne » (BI … ID données EI) : on saute ses données.
function skipInlineImage(b, i) {
  for (let k = i; k < b.length - 2; k++) {
    if (SPACE.has(b[k]) && b[k + 1] === 69 && b[k + 2] === 73 && (k + 3 >= b.length || SPACE.has(b[k + 3]))) return k + 3;
  }
  return b.length;
}

// ---------- Images qu'on sait alléger sans risque ----------
function components(ctx, cs) {
  cs = ctx.lookup(cs);
  if (cs === N('DeviceRGB') || cs === N('CalRGB')) return 3;
  if (cs === N('DeviceGray') || cs === N('CalGray')) return 1;
  if (cs instanceof PDFArray && cs.size() >= 2) {
    const kind = ctx.lookup(cs.get(0));
    if (kind === N('CalRGB')) return 3;
    if (kind === N('CalGray')) return 1;
    if (kind === N('ICCBased')) {
      const icc = ctx.lookup(cs.get(1));
      const n = icc instanceof PDFStream ? ctx.lookup(icc.dict.get(N('N'))) : null;
      const v = n instanceof PDFNumber ? n.asNumber() : 0;
      return v === 3 || v === 1 ? v : 0;
    }
  }
  return 0; // CMJN, couleurs indexées, Lab… : on n'y touche pas
}

function findImages(ctx, shown) {
  const list = [];
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const d = obj.dict;
    if (d.get(N('Subtype')) !== N('Image')) continue;
    const get = (k) => ctx.lookup(d.get(N(k)));
    const num = (k) => { const v = get(k); return v instanceof PDFNumber ? v.asNumber() : 0; };
    const w = num('Width'), h = num('Height');
    if (w * h < MIN_PIXELS || obj.contents.length < MIN_BYTES) continue;
    if (get('ImageMask') === PDFBool.True || get('Decode') || get('Mask') instanceof PDFArray || num('BitsPerComponent') !== 8) continue;
    let f = get('Filter');
    if (f instanceof PDFArray) f = f.size() === 1 ? ctx.lookup(f.get(0)) : null;
    let parms = get('DecodeParms');
    if (parms instanceof PDFArray) parms = parms.size() === 1 ? ctx.lookup(parms.get(0)) : null;
    const comps = components(ctx, d.get(N('ColorSpace')));
    if (!comps) continue;
    let kind = null, predictor = 1;
    if (f === N('DCTDecode') && !parms) kind = 'jpeg';
    else if (f === N('FlateDecode')) {
      if (parms instanceof PDFDict) {
        const pn = (k, def) => { const v = ctx.lookup(parms.get(N(k))); return v instanceof PDFNumber ? v.asNumber() : def; };
        predictor = pn('Predictor', 1);
        const ok = predictor === 1 || (predictor >= 10 && pn('Colors', 1) === comps && pn('BitsPerComponent', 8) === 8 && pn('Columns', 1) === w);
        if (!ok) continue;
      }
      kind = 'flate';
    }
    if (!kind) continue; // JBIG2, JPX, CCITT… : gardés tels quels
    list.push({ ref, obj, kind, w, h, comps, predictor, shown: shown.get(ref.tag) || null, base: null, failed: false });
  }
  return list;
}

// Taille cible en pixels pour une résolution donnée (jamais agrandie).
function targetSize(im, dpi) {
  let s = im.shown && im.shown[0] > 0 && im.shown[1] > 0
    ? Math.max((im.shown[0] * dpi) / 72 / im.w, (im.shown[1] * dpi) / 72 / im.h)
    : (FALLBACK_IN * dpi) / Math.max(im.w, im.h);
  s = Math.min(1, Math.max(s, 64 / Math.max(im.w, im.h)));
  return [Math.max(1, Math.round(im.w * s)), Math.max(1, Math.round(im.h * s))];
}

// Décode l'image d'origine une seule fois, déjà réduite à la plus grande taille utile.
async function baseOf(im) {
  if (im.base || im.failed) return im.base;
  try {
    let src;
    if (im.kind === 'jpeg') {
      src = await createImageBitmap(new Blob([im.obj.contents], { type: 'image/jpeg' }), { imageOrientation: 'none' });
      if (src.width !== im.w || src.height !== im.h) { src.close?.(); throw new Error('taille inattendue'); }
    } else {
      let raw = decodePDFRawStream(im.obj).decode();
      if (im.predictor >= 10) raw = unpredict(raw, im.w * im.comps, im.comps, im.h);
      if (raw.length < im.w * im.h * im.comps) throw new Error('données incomplètes');
      const px = new Uint8ClampedArray(im.w * im.h * 4);
      for (let p = 0, s = 0; p < px.length; p += 4, s += im.comps) {
        px[p] = raw[s]; px[p + 1] = raw[s + (im.comps === 3 ? 1 : 0)]; px[p + 2] = raw[s + (im.comps === 3 ? 2 : 0)]; px[p + 3] = 255;
      }
      const c = makeCanvas(im.w, im.h);
      c.getContext('2d').putImageData(new ImageData(px, im.w, im.h), 0, 0);
      src = c;
    }
    const [w, h] = targetSize(im, LEVELS[0][0]);
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, w, h);
    src.close?.();
    im.base = await createImageBitmap(c);
  } catch { im.failed = true; im.base = null; }
  return im.base;
}

// Prédicteur PNG (souvent utilisé avec FlateDecode) : on remet les octets d'origine.
function unpredict(data, rowBytes, bpp, rows) {
  const out = new Uint8Array(rowBytes * rows);
  let prev = new Uint8Array(rowBytes);
  for (let r = 0, at = 0; r < rows && at < data.length; r++) {
    const type = data[at++];
    const row = out.subarray(r * rowBytes, (r + 1) * rowBytes);
    for (let x = 0; x < rowBytes; x++) {
      const raw = data[at + x] || 0, a = x >= bpp ? row[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let v;
      if (type === 1) v = raw + a;
      else if (type === 2) v = raw + b;
      else if (type === 3) v = raw + ((a + b) >> 1);
      else if (type === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = raw + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
      else v = raw;
      row[x] = v & 255;
    }
    at += rowBytes;
    prev = row;
  }
  return out;
}

const KEEP = ['SMask', 'Mask', 'OC', 'StructParent', 'Intent', 'Interpolate', 'Name', 'ID'];
/** Réduit + réencode une image ; ne la remplace que si elle devient plus légère. */
async function recompress(ctx, im, dpi, q) {
  ctx.assign(im.ref, im.obj); // on repart toujours de l'original
  const base = await baseOf(im);
  if (!base) return false;
  const [w, h] = targetSize(im, dpi).map((v, k) => Math.min(v, k ? base.height : base.width));
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(base, 0, 0, w, h);
  const jpg = new Uint8Array(await (await toBlob(c, 'image/jpeg', q)).arrayBuffer());
  if (jpg.length >= im.obj.contents.length) return false;
  const dict = ctx.obj({ Type: 'XObject', Subtype: 'Image', Width: w, Height: h, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
  for (const k of KEEP) { const v = im.obj.dict.get(N(k)); if (v !== undefined) dict.set(N(k), v); }
  ctx.assign(im.ref, PDFRawStream.of(dict, jpg));
  return true;
}
