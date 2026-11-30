// Worker de conversion : décode + ré-encode hors du thread principal pour garder la page fluide.
import { convertBitmap } from './convert-core.js';

self.onmessage = async (e) => {
  const { id, blob, opts } = e.data;
  try {
    // imageOrientation 'from-image' : les photos prises de travers sont redressées automatiquement.
    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    const srcW = bmp.width;
    const out = await convertBitmap(bmp, opts);
    bmp.close();
    self.postMessage({ id, ok: true, ...out, srcW });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message || err) });
  }
};
