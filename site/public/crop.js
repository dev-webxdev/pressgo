// « Rogner » : une fenêtre pour ne garder qu'une partie de la photo (souris, doigt ou clavier).
// Le cadre est rendu en fractions (0 à 1) de la photo telle qu'on la voit : redressée (EXIF) puis tournée.
// Rien n'est envoyé, et le fichier d'origine n'est jamais modifié : le recadrage est appliqué à la conversion.
import { tr } from './common.js';

const CARD = 85.6 / 54; // carte d'identité, carte Vitale… (format ISO, à l'horizontale)
const STEP = 0.01; // un appui sur une flèche : 1 % de la photo
const PREVIEW = 1600; // l'aperçu de la fenêtre est réduit (rapide, même pour une photo de 50 Mpx)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const FULL = { x: 0, y: 0, w: 1, h: 1 };

/** Charge une image (onload plutôt que decode() : decode() peut rester en attente quand la page est en arrière-plan). */
export function loadImg(url) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('image illisible')); im.src = url; });
}

let ui = null;
function build() {
  const d = document.createElement('dialog');
  d.className = 'crop-dlg';
  d.setAttribute('aria-labelledby', 'cropT');
  d.setAttribute('aria-describedby', 'cropHelp cropKbd');
  const hd = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((h) => `<span class="crop-hd" data-h="${h}"></span>`).join('');
  d.innerHTML = `<div class="crop-h"><h2 id="cropT">${tr('Rogner la photo', 'Crop the photo')}</h2>
    <button type="button" class="ico crop-x" data-c="cancel" aria-label="${tr('Fermer sans rogner', 'Close without cropping')}" title="${tr('Fermer', 'Close')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <p class="crop-help" id="cropHelp">${matchMedia('(pointer:coarse)').matches ? tr('Fais glisser les coins avec le doigt : seul ce qui est dans le cadre est gardé.', 'Drag the corners with your finger: only what’s inside the frame is kept.')
    : tr('Fais glisser les coins, les bords ou le cadre : seul ce qui est dans le cadre est gardé.', 'Drag the corners, the edges or the frame: only what’s inside the frame is kept.')}</p>

    <div class="crop-stage"><p class="crop-kbd" id="cropKbd">${tr('Clavier : <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> pour déplacer, <kbd>Maj</kbd> + flèches pour la taille, <kbd>Entrée</kbd> pour valider.', 'Keyboard: <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> to move, <kbd>Shift</kbd> + arrows to resize, <kbd>Enter</kbd> to confirm.')}</p><div class="crop-pic"><canvas></canvas><div class="crop-shade" aria-hidden="true"><div class="crop-hole"></div></div>
      <div class="crop-box" tabindex="0" role="group" aria-label="${tr('Cadre : la zone gardée', 'Frame: the part that is kept')}"><span class="crop-grid" aria-hidden="true"></span>${hd}</div></div></div>
    <p class="sr" aria-live="polite" id="cropLive"></p>
    <div class="crop-f"><button type="button" class="ghost" data-c="card" aria-pressed="false">${tr('Format carte', 'Card shape')}</button><button type="button" class="ghost" data-c="all">${tr('Tout garder', 'Keep everything')}</button>
      <span class="sp"></span><button type="button" class="btn l" data-c="cancel">${tr('Annuler', 'Cancel')}</button><button type="button" class="btn" data-c="ok">${tr('Valider', 'Done')}</button></div>`;
  document.body.appendChild(d);
  const q = (s) => d.querySelector(s);
  ui = { d, stage: q('.crop-stage'), pic: q('.crop-pic'), cv: q('canvas'), hole: q('.crop-hole'), box: q('.crop-box'), live: q('#cropLive'), card: q('[data-c=card]') };
  return ui;
}

/**
 * Ouvre la fenêtre. url : la photo d'origine (déjà décodée par le navigateur) ; rot : quart(s) de tour déjà demandés ;
 * crop : le cadre actuel ou null ; card : propose « Format carte » (Recto/verso).
 * Résout avec { crop } (null = toute la photo) après « Valider », ou null si on annule.
 */
export async function openCrop({ url, rot = 0, crop = null, card = false }) {
  const u = ui || build();
  const { d, stage, pic, cv, hole, box, live } = u;
  // photo telle qu'on la voit : <img> applique l'orientation EXIF (pas de fetch() : la CSP l'interdit sur blob:)
  const im = await loadImg(url);
  const side = rot % 180 !== 0, W = side ? im.naturalHeight : im.naturalWidth, H = side ? im.naturalWidth : im.naturalHeight;
  const s = Math.min(1, PREVIEW / Math.max(W, H));
  cv.width = Math.max(1, Math.round(W * s)); cv.height = Math.max(1, Math.round(H * s));
  const g = cv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingQuality = 'high';
  g.translate(cv.width / 2, cv.height / 2); g.rotate((rot * Math.PI) / 180);
  g.drawImage(im, (-im.naturalWidth * s) / 2, (-im.naturalHeight * s) / 2, im.naturalWidth * s, im.naturalHeight * s);
  const k = W / (CARD * H); // « Format carte » : hauteur = largeur × k (en fractions de la photo)
  let r = { ...(crop || FULL) }, lock = false, drag = null, done = () => {};

  const minW = () => Math.max(0.03, 28 / (pic.clientWidth || 300)), minH = () => Math.max(0.03, 28 / (pic.clientHeight || 300));
  function paint() {
    for (const el of [hole, box]) Object.assign(el.style, { left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });
    box.classList.toggle('lock', lock);
    u.card.setAttribute('aria-pressed', String(lock));
  }
  const say = () => { live.textContent = tr(`Zone gardée : ${Math.round(r.w * 100)} % de la largeur, ${Math.round(r.h * 100)} % de la hauteur.`, `Kept: ${Math.round(r.w * 100)}% of the width, ${Math.round(r.h * 100)}% of the height.`); };
  // la photo occupe toute la place disponible, sans être déformée
  function fit() {
    const cs = getComputedStyle(stage), aw = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), ah = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const z = Math.min(aw / W, ah / H);
    pic.style.width = `${Math.max(40, Math.floor(W * z))}px`; pic.style.height = `${Math.max(40, Math.floor(H * z))}px`;
  }
  /** « Format carte » : le plus grand cadre au format carte qui tient dans le cadre actuel, au même centre. */
  function cardFit() {
    let w = r.w, h = w * k;
    if (h > r.h) { h = r.h; w = h / k; }
    r = { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
  }
  function resize(h, s0, dx, dy) {
    if (lock && h.length === 2) {
      // coin, proportions gardées : le coin opposé reste en place
      const ax = h.includes('w') ? s0.x + s0.w : s0.x, ay = h.includes('n') ? s0.y + s0.h : s0.y;
      // on suit le sens où le doigt (ou la souris) a le plus bougé
      const wx = h.includes('e') ? s0.w + dx : s0.w - dx, wy = (h.includes('s') ? s0.h + dy : s0.h - dy) / k;
      let w = Math.abs(wx - s0.w) >= Math.abs(wy - s0.w) ? wx : wy;
      w = Math.min(w, h.includes('e') ? 1 - ax : ax, (h.includes('s') ? 1 - ay : ay) / k);
      w = Math.max(w, minW(), minH() / k);
      const hh = w * k;
      r = { x: h.includes('e') ? ax : ax - w, y: h.includes('s') ? ay : ay - hh, w, h: hh };
      return;
    }
    let l = s0.x, t = s0.y, rr = s0.x + s0.w, b = s0.y + s0.h;
    if (h.includes('w')) l = clamp(l + dx, 0, rr - minW());
    if (h.includes('e')) rr = clamp(rr + dx, l + minW(), 1);
    if (h.includes('n')) t = clamp(t + dy, 0, b - minH());
    if (h.includes('s')) b = clamp(b + dy, t + minH(), 1);
    r = { x: l, y: t, w: rr - l, h: b - t };
  }

  box.onpointerdown = (e) => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    box.focus({ preventScroll: true });
    const hd = e.target.closest('.crop-hd');
    drag = { id: e.pointerId, h: hd ? hd.dataset.h : null, x: e.clientX, y: e.clientY, s0: { ...r }, pw: pic.clientWidth, ph: pic.clientHeight };
    box.classList.add('drag');
    try { box.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
  };
  box.onpointermove = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = (e.clientX - drag.x) / drag.pw, dy = (e.clientY - drag.y) / drag.ph;
    if (drag.h) resize(drag.h, drag.s0, dx, dy);
    else r = { ...drag.s0, x: clamp(drag.s0.x + dx, 0, 1 - drag.s0.w), y: clamp(drag.s0.y + dy, 0, 1 - drag.s0.h) };
    paint();
  };
  box.onpointerup = box.onpointercancel = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null; box.classList.remove('drag'); say();
  };
  box.onkeydown = (e) => {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.key === 'Enter') { e.preventDefault(); done('ok'); return; }
    if (!dir) return;
    e.preventDefault();
    const [ix, iy] = dir;
    if (e.shiftKey) {
      // Maj + flèche : → et ↓ agrandissent, ← et ↑ rétrécissent (le coin en haut à gauche ne bouge pas)
      const s0 = { ...r };
      if (lock) { const dd = (ix || iy) * STEP; resize('se', s0, dd, dd * k); }
      else resize(ix ? 'e' : 's', s0, ix * STEP, iy * STEP);
    } else r = { ...r, x: clamp(r.x + ix * STEP, 0, 1 - r.w), y: clamp(r.y + iy * STEP, 0, 1 - r.h) };
    paint(); say();
  };

  return new Promise((resolve) => {
    let closed = false;
    const prevOverflow = document.documentElement.style.overflow;
    done = (how) => {
      if (closed) return;
      closed = true;
      removeEventListener('resize', fit);
      d.onclick = d.oncancel = null;
      document.documentElement.style.overflow = prevOverflow;
      if (d.open) d.close();
      if (how !== 'ok') return resolve(null);
      // presque toute la photo : pas de recadrage
      const full = r.x < 0.002 && r.y < 0.002 && r.w > 0.996 && r.h > 0.996;
      const n = (v) => Math.round(v * 1e5) / 1e5;
      resolve({ crop: full ? null : { x: n(r.x), y: n(r.y), w: n(Math.min(r.w, 1 - r.x)), h: n(Math.min(r.h, 1 - r.y)) } });
    };
    d.onclick = (e) => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      const c = b.dataset.c;
      if (c === 'ok' || c === 'cancel') return done(c);
      if (c === 'all') { r = { ...FULL }; lock = false; }
      if (c === 'card') { lock = !lock; if (lock) cardFit(); }
      paint(); say();
    };
    d.oncancel = (e) => { e.preventDefault(); done('cancel'); }; // Échap
    u.card.hidden = !card;
    document.documentElement.style.overflow = 'hidden';
    d.showModal();
    fit(); paint(); live.textContent = '';
    addEventListener('resize', fit);
    box.focus({ preventScroll: true });
  });
}
