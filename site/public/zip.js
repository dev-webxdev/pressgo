// ZIP minimal sans compression (« store ») : les images sont déjà compressées,
// donc recompresser ne ferait que consommer du processeur pour rien.
// Le résultat est un Blob assemblé par morceaux : le navigateur peut le garder sur disque.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosTime(d) {
  // le format ZIP ne connaît que 1980-2107 : une date absente ou absurde devient « maintenant »
  if (!(d instanceof Date) || isNaN(d) || d.getFullYear() < 1980 || d.getFullYear() > 2107) d = new Date();
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/** entries: [{ name: "Dossier/photo.jpg", blob: Blob, date?: Date }] -> Blob zip */
export async function buildZip(entries, onProgress) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;

  for (let i = 0; i < entries.length; i++) {
    const { name, blob } = entries[i];
    const data = new Uint8Array(await blob.arrayBuffer());
    const crc = crc32(data);
    const fname = enc.encode(name);
    const { time, date } = dosTime(entries[i].date || new Date());

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);      // noms en UTF-8 (accents OK)
    local.setUint16(8, 0, true);           // store
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, fname.length, true);
    local.setUint16(28, 0, true);
    // On garde le Blob (pas la copie en mémoire) : le navigateur peut le laisser sur disque.
    parts.push(local.buffer, fname, blob);

    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, 0, true);
    cd.setUint16(12, time, true);
    cd.setUint16(14, date, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, fname.length, true);
    cd.setUint32(42, offset, true);
    central.push(cd.buffer, fname);

    offset += 30 + fname.length + data.length;
    if (onProgress) onProgress(i + 1, entries.length);
    // Laisse respirer l'interface entre deux fichiers.
    await new Promise((r) => setTimeout(r, 0));
  }

  const cdSize = central.reduce((s, p) => s + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}
