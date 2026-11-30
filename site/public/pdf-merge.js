// « Fusionner en un PDF » : des PDF (toutes leurs pages) et des photos (une page chacune) réunis en un seul PDF,
// dans l'ordre de la liste. Avec pdf-lib (hébergé ici), chargé seulement si on s'en sert. Rien n'est envoyé.
import { PDFDocument } from './vendor/pdf-lib.min.js';

const fail = (code) => Object.assign(new Error(code), { code });
async function open(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    if (doc.context.trailerInfo.Encrypt) throw fail('locked');
    return doc;
  } catch (e) {
    if (e?.code) throw e;
    throw fail(/encrypt/i.test(`${e?.name} ${e?.message}`) ? 'locked' : 'broken');
  }
}

/** Nombre de pages d'un PDF (erreur 'locked' s'il est protégé, 'broken' s'il est illisible). */
export async function countPages(file) {
  const n = (await open(file)).getPageCount();
  if (!n) throw fail('broken');
  return n;
}

/**
 * parts : [{ pdf: File } | { jpeg: Blob, w, h }], dans l'ordre. Une photo : page A4 (portrait ou paysage), image centrée.
 * Retourne { blob, pages }.
 */
export async function mergePdf(parts, onProgress = () => {}) {
  const out = await PDFDocument.create();
  for (let i = 0; i < parts.length; i++) {
    onProgress(i + 1, parts.length);
    const p = parts[i];
    if (p.pdf) {
      const src = await open(p.pdf);
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach((pg) => out.addPage(pg));
    } else {
      const img = await out.embedJpg(new Uint8Array(await p.jpeg.arrayBuffer()));
      const landscape = p.w > p.h, M = 24;
      const PW = landscape ? 842 : 595, PH = landscape ? 595 : 842;
      const s = Math.min((PW - 2 * M) / p.w, (PH - 2 * M) / p.h);
      const w = p.w * s, h = p.h * s;
      out.addPage([PW, PH]).drawImage(img, { x: (PW - w) / 2, y: (PH - h) / 2, width: w, height: h });
    }
  }
  const bytes = await out.save({ useObjectStreams: true });
  return { blob: new Blob([bytes], { type: 'application/pdf' }), pages: out.getPageCount() };
}
