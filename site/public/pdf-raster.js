// « Compression maximale » : chaque page devient une image JPG, puis on refait un PDF (avec pdf.js de Mozilla).
// Le texte n'est plus sélectionnable, mais un scan très lourd devient tout petit.
// pdf.js lit le PDF dans son propre worker ; le dessin des pages se fait par petits morceaux : la page reste fluide.
import { buildPdf } from './pdf.js';
import { toBlob } from './convert-core.js';

const LIB = './vendor/pdfjs.min.js', WORKER = './vendor/pdfjs.worker.min.js'; // pdfjs-dist 4.10.38 (Apache-2.0), hébergé ici
// Réglages essayés du plus beau au plus léger : [points par pouce, qualité JPG].
const LEVELS = [[150, 0.8], [150, 0.68], [130, 0.6], [110, 0.52], [96, 0.45], [85, 0.38], [72, 0.3]];
const MAX_PIXELS = 16e6; // limite des navigateurs (iPhone) pour une seule image

const fail = (code) => Object.assign(new Error(code), { code });
const isPdfData = (data) => new TextDecoder('latin1').decode(data.subarray(0, 1024)).includes('%PDF-');
let lib;
function pdfjs() {
  lib ||= import(LIB).then((m) => { m.GlobalWorkerOptions.workerSrc = new URL(WORKER, import.meta.url).href; return m; })
    .catch(() => { lib = null; throw fail('offline'); });
  return lib;
}

/**
 * Ouvre un PDF avec pdf.js. Un PDF verrouillé seulement contre les modifications (sans mot de passe à l'ouverture)
 * s'ouvre normalement : on peut l'afficher, donc en faire des images. Erreurs : 'locked' (mot de passe), 'notpdf', 'broken'.
 */
async function openPdf(file) {
  const m = await pdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  if (!isPdfData(data)) throw fail('notpdf');
  try { return await m.getDocument({ data, isEvalSupported: false, verbosity: 0 }).promise; }
  catch (e) { throw fail(e?.name === 'PasswordException' ? 'locked' : 'broken'); }
}

/** Ce PDF demande-t-il un mot de passe pour s'ouvrir ? (sinon, il est seulement verrouillé contre les modifications) */
export async function needsPassword(file) {
  try { (await openPdf(file)).destroy(); return false; } catch (e) { if (e.code === 'locked') return true; throw e; }
}

/** Nombre de pages. */
export async function countPages(file) {
  const pdf = await openPdf(file);
  try { return pdf.numPages; } finally { pdf.destroy(); }
}

/** file : le PDF. Retourne { blob, pages, reached }. onProgress({ step: 'page', k, n, pass }). */
export async function rasterPdf(file, { maxBytes, onProgress = () => {} }) {
  const pdf = await openPdf(file);
  try {
    const n = pdf.numPages;
    let pass = 0;
    const attempt = async (li) => {
      pass++;
      const [dpi, q] = LEVELS[li];
      const pages = [];
      for (let i = 1; i <= n; i++) {
        onProgress({ step: 'page', k: i, n, pass });
        const page = await pdf.getPage(i);
        try {
          const size = page.getViewport({ scale: 1 }); // taille de la page en points (rotation comprise)
          const scale = Math.min(dpi / 72, Math.sqrt(MAX_PIXELS / (size.width * size.height)));
          const vp = page.getViewport({ scale });
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.floor(vp.width)); c.height = Math.max(1, Math.floor(vp.height));
          const g = c.getContext('2d');
          g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: g, viewport: vp, intent: 'print' }).promise;
          pages.push({ jpeg: await toBlob(c, 'image/jpeg', q), w: c.width, h: c.height, pageW: size.width, pageH: size.height });
          c.width = c.height = 0; // libère la mémoire tout de suite
        } finally { page.cleanup(); }
      }
      return buildPdf(pages);
    };

    const first = await attempt(0);
    if (first.size <= maxBytes) return { blob: first, pages: n, reached: true };
    const last = LEVELS.length - 1;
    const low = await attempt(last);
    // même le réglage le plus léger pèse plus que l'original : inutile de chercher plus, on garde l'original
    if (low.size >= file.size) return { blob: file, pages: n, reached: file.size <= maxBytes };
    if (low.size > maxBytes) return { blob: low, pages: n, reached: false };
    let lo = 0, hi = last, best = low;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      const b = await attempt(mid);
      if (b.size <= maxBytes) { hi = mid; best = b; } else lo = mid;
    }
    return { blob: best, pages: n, reached: true };
  } catch (e) {
    throw e?.code ? e : fail('broken');
  } finally {
    pdf.destroy();
  }
}

/**
 * « Changer le format » : chaque page devient une image (environ 150 ppp, côté long 2500 px au plus).
 * encode(canvas) fabrique l'image (format, qualité, poids choisis). Seuls les PDF à mot de passe sont refusés.
 * Retourne [{ blob, w, h, type }], une entrée par page. onProgress({ step: 'page', k, n }).
 */
export async function pdfPages(file, { encode, onProgress = () => {} }) {
  const pdf = await openPdf(file);
  try {
    const n = pdf.numPages, out = [];
    for (let i = 1; i <= n; i++) {
      onProgress({ step: 'page', k: i, n });
      const page = await pdf.getPage(i);
      try {
        const size = page.getViewport({ scale: 1 });
        const scale = Math.min(150 / 72, 2500 / Math.max(size.width, size.height), Math.sqrt(MAX_PIXELS / (size.width * size.height)));
        const vp = page.getViewport({ scale });
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.floor(vp.width)); c.height = Math.max(1, Math.floor(vp.height));
        const g = c.getContext('2d');
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: g, viewport: vp }).promise;
        out.push(await encode(c));
        c.width = c.height = 0;
      } finally { page.cleanup(); }
    }
    return out;
  } catch (e) {
    throw e?.code ? e : fail('broken');
  } finally {
    pdf.destroy();
  }
}

/** Aperçu (survol d'une ligne) : seulement la page 1, environ « width » px de large. Retourne { blob, pages }. */
export async function firstPage(file, width = 640) {
  const pdf = await openPdf(file);
  try {
    const page = await pdf.getPage(1);
    try {
      const vp = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.floor(vp.width)); c.height = Math.max(1, Math.floor(vp.height));
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: g, viewport: vp }).promise;
      return { blob: await toBlob(c, 'image/jpeg', 0.8), pages: pdf.numPages };
    } finally { page.cleanup(); }
  } finally { pdf.destroy(); }
}
