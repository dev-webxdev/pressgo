// Comptage anonyme (GoatCounter, sans cookie), comme MediaManager. Seulement des chiffres :
//   - une visite du site ou un lancement de l'app (une fois par jour au plus) ;
//   - le nombre d'images converties et téléchargées, par choix (iPhone, alléger, PDF, format).
// Jamais une photo, un nom de fichier, une adresse ou un identifiant. Désactivable dans la FAQ.
const GC = 'https://pressgo.goatcounter.com/count';
const OFF = 'wx-nocount';
const DAY = 'wx-count-day';
const APP = '__TAURI_INTERNALS__' in window;

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* stockage bloqué */ } };

export const isOff = () => get(OFF) === '1';
export function setOff(off) { set(OFF, off ? '1' : null); }

function hit(path, title, event = true) {
  if (isOff() || navigator.doNotTrack === '1') return;
  const q = new URLSearchParams({ p: path, t: title, e: String(event), b: '0', rnd: Math.random().toString(36).slice(2) });
  const img = new Image();
  img.referrerPolicy = 'no-referrer';
  img.src = `${GC}?${q}`;
}

/** Au chargement : « visite du site » ou « lancement de l'app », une fois par jour au plus. */
export async function countOpen() {
  const today = new Date().toISOString().slice(0, 10);
  if (get(DAY) === today) return;
  set(DAY, today);
  if (!APP) return hit('/site', 'Visite du site', false);
  let v = '?';
  try { v = await window.__TAURI__.app.getVersion(); } catch { /* version inconnue */ }
  const first = !get('wx-app-installed');
  set('wx-app-installed', '1');
  hit(first ? `/installation/${v}` : `/app/${v}`, first ? 'Première ouverture de l’app' : 'Lancement de l’app', false);
}

/** Après un téléchargement réussi : combien d'images, pour quel choix. */
export function countImages(intent, n, how) {
  if (!n) return;
  const where = APP ? 'app' : 'site';
  hit(`/images/${intent}/${where}/${n}`, `${n} image${n > 1 ? 's' : ''} · ${intent} · ${where}`);
  hit(`/telechargement/${how}/${where}`, `Téléchargement ${how} · ${where}`);
}
