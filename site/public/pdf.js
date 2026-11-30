// Générateur PDF minimal (sans bibliothèque) : une page A4 par image JPG, image centrée.
// Avec pageW / pageH (en points) : la page prend cette taille et l'image la remplit (« Compression maximale »).

const enc = new TextEncoder();

/** pages: [{ jpeg: Blob, w, h, pageW?, pageH? }] -> Blob PDF */
export async function buildPdf(pages) {
  const parts = [];
  let size = 0;
  const offsets = [];
  const push = (chunk) => { const u = typeof chunk === 'string' ? enc.encode(chunk) : chunk; parts.push(u); size += u.length; };

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length;
  // Objets : 1 catalogue, 2 arbre des pages, puis 3 objets par page (page, image, contenu).
  const pageId = (i) => 3 + i * 3;
  const imgId = (i) => 4 + i * 3;
  const cntId = (i) => 5 + i * 3;
  const total = 2 + n * 3;

  const obj = (id, body) => { offsets[id] = size; push(`${id} 0 obj\n`); body(); push('\nendobj\n'); };

  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push(`<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`));

  for (let i = 0; i < n; i++) {
    const { jpeg, w, h, pageW, pageH } = pages[i];
    let PW, PH, dw, dh, dx, dy;
    if (pageW && pageH) { PW = +pageW.toFixed(2); PH = +pageH.toFixed(2); dw = PW; dh = PH; dx = dy = 0; }
    else {
      const landscape = w > h, M = 24;
      PW = landscape ? 842 : 595; PH = landscape ? 595 : 842;
      const s = Math.min((PW - 2 * M) / w, (PH - 2 * M) / h);
      dw = w * s; dh = h * s; dx = (PW - dw) / 2; dy = (PH - dh) / 2;
    }
    const bytes = new Uint8Array(await jpeg.arrayBuffer());
    const content = `q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${dx.toFixed(2)} ${dy.toFixed(2)} cm /Im${i} Do Q`;

    obj(pageId(i), () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im${i} ${imgId(i)} 0 R >> >> /Contents ${cntId(i)} 0 R >>`));
    obj(imgId(i), () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`);
      push(bytes);
      push('\nendstream');
    });
    obj(cntId(i), () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
  }

  const xref = size;
  let x = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= total; id++) x += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  push(x);
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
