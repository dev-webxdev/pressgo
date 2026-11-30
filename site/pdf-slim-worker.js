// Worker « Garder le texte » : allège les photos d'un PDF hors du thread principal (la page reste fluide).
// Chargé seulement quand on choisit « Mon PDF est trop lourd ».
import { slimPdf } from './pdf-slim.js';

self.onmessage = async (e) => {
  const { id, file, maxBytes } = e.data;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const r = await slimPdf(bytes, { maxBytes, onProgress: (p) => self.postMessage({ id, progress: p }) });
    self.postMessage({ id, ok: true, ...r });
  } catch (err) {
    self.postMessage({ id, ok: false, code: err?.code || 'fail', error: String(err?.message || err) });
  }
};
