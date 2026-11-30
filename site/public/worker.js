// Worker de conversion : décode + ré-encode hors du thread principal pour garder la page fluide.
import { convertBlob } from './convert-core.js';

self.onmessage = async (e) => {
  const { id, blob, opts } = e.data;
  try { self.postMessage({ id, ok: true, ...(await convertBlob(blob, opts)) }); }
  catch (err) { self.postMessage({ id, ok: false, error: String(err && err.message || err) }); }
};
