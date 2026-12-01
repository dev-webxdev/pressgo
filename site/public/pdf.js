// Générateur PDF minimal (sans bibliothèque) : une page A4 par image JPG, image centrée.
// Avec pageW / pageH (en points) : la page prend cette taille et l'image la remplit (« Compression maximale »).
// buildRectoPdf : deux photos (recto, verso) l'une au-dessus de l'autre sur une seule page A4.

const enc = new TextEncoder();
const A4 = [595.28, 841.89]; // en points (1 pt = 1/72 de pouce)
const MM = 72 / 25.4;

/** pages: [{ jpeg: Blob, w, h, pageW?, pageH? }] -> Blob PDF */
export async function buildPdf(pages) {
  return writePdf(pages.map(({ jpeg, w, h, pageW, pageH }) => {
    if (pageW && pageH) {
      const PW = +pageW.toFixed(2), PH = +pageH.toFixed(2);
      return { W: PW, H: PH, imgs: [{ jpeg, w, h, x: 0, y: 0, dw: PW, dh: PH }] };
    }
    const landscape = w > h, M = 24;
    const PW = landscape ? 842 : 595, PH = landscape ? 595 : 842;
    const s = Math.min((PW - 2 * M) / w, (PH - 2 * M) / h);
    const dw = w * s, dh = h * s;
    return { W: PW, H: PH, imgs: [{ jpeg, w, h, x: (PW - dw) / 2, y: (PH - dh) / 2, dw, dh }] };
  }));
}

/**
 * « Recto/verso sur une page » : une page A4 portrait, le recto en haut, le verso en bas, centrés, avec des marges.
 * Une carte (photo plus large que haute) est imprimée à 130 mm de large environ (taille réelle : 85,6 mm, on agrandit un peu
 * pour la lisibilité) ; une page entière photographiée tient dans sa moitié de page. Les proportions sont toujours gardées.
 * imgs: [{ jpeg, w, h }, { jpeg, w, h }] -> Blob PDF
 */
export async function buildRectoPdf(imgs) {
  const [W, H] = A4, M = 15 * MM, GAP = 10 * MM;
  const boxW = W - 2 * M, boxH = (H - 2 * M - GAP) / 2; // la place de chaque photo
  const placed = imgs.map(({ jpeg, w, h }, k) => {
    const s = Math.min(130 * MM / w, boxW / w, boxH / h);
    const dw = w * s, dh = h * s;
    const top = M + k * (boxH + GAP); // haut de sa moitié de page (depuis le haut)
    return { jpeg, w, h, dw, dh, x: (W - dw) / 2, y: H - top - (boxH + dh) / 2 };
  });
  return writePdf([{ W, H, imgs: placed }]);
}

/** pages: [{ W, H, imgs: [{ jpeg, w, h, x, y, dw, dh }] }] (positions en points, origine en bas à gauche) -> Blob PDF */
async function writePdf(pages) {
  const parts = [];
  let size = 0;
  const offsets = [];
  const push = (chunk) => { const u = typeof chunk === 'string' ? enc.encode(chunk) : chunk; parts.push(u); size += u.length; };
  const f = (n) => (+n).toFixed(2);

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  // Objets : 1 catalogue, 2 arbre des pages, puis pour chaque page : la page, son contenu, puis une image par photo.
  let next = 3;
  const plan = pages.map((p) => ({ ...p, page: next++, cnt: next++, ids: p.imgs.map(() => next++) }));
  const total = next - 1;

  const obj = (id, body) => { offsets[id] = size; push(`${id} 0 obj\n`); body(); push('\nendobj\n'); };

  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push(`<< /Type /Pages /Count ${plan.length} /Kids [${plan.map((p) => `${p.page} 0 R`).join(' ')}] >>`));

  for (const p of plan) {
    const xo = p.imgs.map((_, k) => `/Im${k} ${p.ids[k]} 0 R`).join(' ');
    const content = p.imgs.map((im, k) => `q ${f(im.dw)} 0 0 ${f(im.dh)} ${f(im.x)} ${f(im.y)} cm /Im${k} Do Q`).join('\n');
    obj(p.page, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(p.W)} ${f(p.H)}] /Resources << /XObject << ${xo} >> >> /Contents ${p.cnt} 0 R >>`));
    obj(p.cnt, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    for (let k = 0; k < p.imgs.length; k++) {
      const im = p.imgs[k];
      const bytes = new Uint8Array(await im.jpeg.arrayBuffer());
      obj(p.ids[k], () => {
        push(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`);
        push(bytes);
        push('\nendstream');
      });
    }
  }

  const xref = size;
  let x = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= total; id++) x += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  push(x);
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
