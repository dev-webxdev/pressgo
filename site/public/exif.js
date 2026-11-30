// Métadonnées minimales : on lit la date de prise de vue, et on la réécrit seule
// dans le JPG final (le GPS, l'appareil, etc. ne sont jamais recopiés).

const DATE_RE = /(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/;

/** Lit la date de prise de vue. Retourne "YYYY:MM:DD HH:MM:SS" ou null. */
export async function readTakenDate(file) {
  const head = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
  return readJpegDate(head) || scanAscii(head);
}

function readJpegDate(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let p = 2;
  while (p + 4 < b.length) {
    if (b[p] !== 0xff) return null;
    const marker = b[p + 1];
    const len = (b[p + 2] << 8) | b[p + 3];
    if (marker === 0xe1 && b[p + 4] === 0x45 && b[p + 5] === 0x78 && b[p + 6] === 0x69 && b[p + 7] === 0x66) {
      return readTiffDate(b, p + 10);
    }
    if (marker === 0xda) return null;
    p += 2 + len;
  }
  return null;
}

function readTiffDate(b, t) {
  const le = b[t] === 0x49;
  const u16 = (o) => (le ? b[t + o] | (b[t + o + 1] << 8) : (b[t + o] << 8) | b[t + o + 1]);
  const u32 = (o) => (le ? (b[t + o] | (b[t + o + 1] << 8) | (b[t + o + 2] << 16) | (b[t + o + 3] << 24)) >>> 0
                         : ((b[t + o] << 24) | (b[t + o + 1] << 16) | (b[t + o + 2] << 8) | b[t + o + 3]) >>> 0);
  const ascii = (o, n) => String.fromCharCode(...b.subarray(t + o, t + o + n)).replace(/\0.*$/, '');
  const scan = (ifd, want) => {
    if (t + ifd + 2 > b.length) return null;
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (u16(e) === want) return { count: u32(e + 4), value: u32(e + 8) };
    }
    return null;
  };
  const ifd0 = u32(4);
  const exifPtr = scan(ifd0, 0x8769);
  if (exifPtr) {
    const d = scan(exifPtr.value, 0x9003);
    if (d) { const s = ascii(d.value, 19); if (DATE_RE.test(s)) return s; }
  }
  const dt = scan(ifd0, 0x0132);
  if (dt) { const s = ascii(dt.value, 19); if (DATE_RE.test(s)) return s; }
  return null;
}

// Repli pour HEIC, WebP, PNG… : la date EXIF y est stockée en clair.
function scanAscii(b) {
  const txt = new TextDecoder('latin1').decode(b);
  const m = txt.match(DATE_RE);
  return m ? m[0] : null;
}

/** "2026:07:14 15:32:10" -> "2026-07-14_15h32" */
export function dateForName(exifDate, fallbackMs) {
  if (exifDate) {
    const m = exifDate.match(DATE_RE);
    if (m) return `${m[1]}-${m[2]}-${m[3]}_${m[4]}h${m[5]}`;
  }
  const d = new Date(fallbackMs || Date.now());
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}h${p(d.getMinutes())}`;
}

/** Insère un bloc EXIF ne contenant QUE la date de prise de vue dans un JPG. */
export async function withTakenDate(jpegBlob, exifDate) {
  if (!exifDate || jpegBlob.type !== 'image/jpeg') return jpegBlob;
  const src = new Uint8Array(await jpegBlob.arrayBuffer());
  if (src[0] !== 0xff || src[1] !== 0xd8) return jpegBlob;

  const tiff = new Uint8Array(64);
  const dv = new DataView(tiff.buffer);
  tiff.set([0x49, 0x49, 0x2a, 0x00]);          // "II*\0" little-endian
  dv.setUint32(4, 8, true);                     // IFD0 à l'offset 8
  dv.setUint16(8, 1, true);                     // 1 entrée
  dv.setUint16(10, 0x8769, true);               // pointeur vers l'IFD Exif
  dv.setUint16(12, 4, true); dv.setUint32(14, 1, true); dv.setUint32(18, 26, true);
  dv.setUint32(22, 0, true);                    // pas d'IFD suivant
  dv.setUint16(26, 1, true);                    // IFD Exif : 1 entrée
  dv.setUint16(28, 0x9003, true);               // DateTimeOriginal
  dv.setUint16(30, 2, true); dv.setUint32(32, 20, true); dv.setUint32(36, 44, true);
  dv.setUint32(40, 0, true);
  for (let i = 0; i < 19; i++) tiff[44 + i] = exifDate.charCodeAt(i);

  const header = [0x45, 0x78, 0x69, 0x66, 0, 0];  // "Exif\0\0"
  const segLen = 2 + header.length + tiff.length;
  const app1 = new Uint8Array(2 + segLen);
  app1.set([0xff, 0xe1, segLen >> 8, segLen & 0xff]);
  app1.set(header, 4);
  app1.set(tiff, 10);

  // On place le bloc juste après l'en-tête JFIF (APP0) s'il existe.
  let insertAt = 2;
  if (src[2] === 0xff && src[3] === 0xe0) insertAt = 4 + ((src[4] << 8) | src[5]);
  return new Blob([src.subarray(0, insertAt), app1, src.subarray(insertAt)], { type: 'image/jpeg' });
}
