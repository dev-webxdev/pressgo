// Comptage anonyme (GoatCounter, sans cookie), comme MediaManager. Seulement des chiffres :
//   - une visite du site ou un lancement de l'app (une fois par jour au plus) ;
//   - le nombre d'images converties et téléchargées, par choix (iPhone, alléger, PDF trop lourd, PDF, format).
// Jamais une photo, un nom de fichier, une adresse ou un identifiant. Désactivable dans la FAQ.
const GC = 'https://pressgo.goatcounter.com/count';
const OFF = 'wx-nocount';
const DAY = 'wx-count-day';
import { APP, local } from './common.js';
const get = local.get, set = local.set;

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
  // jour de la personne (heure locale) : avec l'heure UTC, une visite à minuit et demi puis à 1 h 30 (heure de Paris) comptait 2 fois
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (get(DAY) === today) return;
  set(DAY, today);
  // stockage bloqué : on ne peut pas se souvenir du jour, donc on ne compte pas (sinon chaque page ouverte compterait)
  if (get(DAY) !== today) return;
  if (!APP) return hit('/site', 'Visite du site', false);
  let v = '?';
  try { v = await window.__TAURI__.app.getVersion(); } catch { /* version inconnue */ }
  const first = !get('wx-app-installed');
  set('wx-app-installed', '1');
  hit(first ? `/installation/${v}` : `/app/${v}`, first ? 'Première ouverture de l’app' : 'Lancement de l’app', false);
}

/** Après un téléchargement réussi : combien d'images, pour quel choix. */
export function countImages(intent, n, how) {
  n = Math.min(1000, Math.max(0, Math.round(n)));
  if (!n) return;
  const where = APP ? 'app' : 'site';
  hit(`/images/${intent}/${where}/${n}`, `${n} image${n > 1 ? 's' : ''} · ${intent} · ${where}`);
  hit(`/telechargement/${how}/${where}`, `Téléchargement ${how} · ${where}`);
}
