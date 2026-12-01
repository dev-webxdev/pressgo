// Petits outils partagés par toutes les pages de PressGo (convertisseur, Nous écrire, Statistiques).

export const $ = (s) => document.querySelector(s);

/** Texte sûr à mettre dans du HTML (noms de fichiers, données reçues…). */
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** true dans l'app Windows (Tauri), false dans un navigateur. */
export const APP = '__TAURI_INTERNALS__' in window;

/** true sur les pages anglaises (dossier en/, <html lang="en">). Le choix FR / EN est fait par lang.js. */
export const EN = document.documentElement.lang === 'en';
/** Texte selon la langue de la page : tr('Bonjour', 'Hello'). */
export const tr = (fr, en) => (EN ? en : fr);

/** Réglages gardés sur l'appareil. Ne plante jamais (navigation privée, stockage bloqué). */
export const local = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null || v === '' ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* stockage bloqué */ } },
};

/** Libellés des choix de l'accueil (les mêmes sont dans l'espace admin du site : app/Services/Stats.php). */
export const INTENT_LABELS = { iphone: 'Photos iPhone → JPG', mail: 'Photo trop lourde', pdfsmall: 'PDF trop lourd', pdf: 'Fusionner en un PDF', other: 'Changer le format', recto: 'Recto/verso sur une page' };

const TOAST_ICO = {
  ok: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  err: '<svg viewBox="0 0 24 24"><path d="M12 9v4M12 17h.01M10.3 4.3L2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z"/></svg>',
};
let toastTimer;
/** Petit message en bas de l'écran. kind : 'ok' (vert), 'info' (violet) ou 'err' (rouge, reste plus longtemps). */
export function toast(msg, kind = 'ok') {
  const t = $('#toast');
  if (!t) return;
  t.className = 'toast ' + kind;
  t.setAttribute('role', kind === 'err' ? 'alert' : 'status');
  t.querySelector('.toast-ico').innerHTML = TOAST_ICO[kind] || TOAST_ICO.ok;
  $('#toastMsg').textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  const ms = Math.max(3500, msg.length * 60) + (kind === 'err' ? 3000 : 0);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}
// Bouton × du message (présent sur les pages qui ont un message)
document.addEventListener('click', (e) => { if (e.target.closest('#toastX')) $('#toast').hidden = true; });
// Bandeau d'annonce du site (réglé dans l'admin) : × le ferme, il ne revient pas tant que son texte ne change pas
document.addEventListener('click', (e) => {
  const x = e.target.closest('.pg-bn-x');
  if (!x) return;
  const bn = x.closest('.pg-bn');
  local.set('wx-bn-x', bn.dataset.id);
  bn.remove();
});
