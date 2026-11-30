// PressGo (webXdev). 100 % sur l'appareil : le serveur ne sert que des fichiers statiques.
// Le même code tourne dans l'app Windows (Tauri) : APP = true, les fichiers vont alors directement dans « Téléchargements ».
import { buildZip } from './zip.js';
import { buildPdf } from './pdf.js';
import { readTakenDate, dateForName, withTakenDate } from './exif.js';
import { convertBlob, canEncode } from './convert-core.js';
import * as store from './store.js';
import * as stats from './stats.js';
import { $, esc, APP, toast } from './common.js';
// Photos gardées sur l'appareil (voir « Ne pas perdre ses photos » plus bas).
const stored = new Set();
let pendingSaved = null; // photos d'une ancienne séance, en attente de « Oui » / « Non » sur la bannière
let persistOK = false, unsaved = false, syncTimer, syncChain = Promise.resolve();

const MB = 1024 * 1024;
const HEIC_LIB = './heic2any.min.js'; // heic2any 0.0.4 (MIT), hébergé avec le site : marche hors ligne

const INTENTS = [
  { id: 'iphone', from: 'iPhone', to: 'JPG', label: 'Mes photos iPhone ne s’ouvrent pas', hint: 'On les transforme pour qu’elles s’ouvrent sur tous les ordis.', title: 'Rendre tes photos iPhone lisibles partout',
    how: ['Ajoute tes photos d’iPhone', 'On les transforme en JPG, le format que tout le monde sait ouvrir', 'Télécharge-les : elles s’ouvrent partout'], type: 'image/jpeg', q: 0.9, maxW: 0, size: 0 },
  { id: 'mail', from: '8 Mo', to: '1 Mo', label: 'Ma photo est trop lourde', hint: 'Pour un mail, ou un site qui refuse ta photo (CAF, Ameli…).', title: 'Alléger tes photos', sizeRow: true,
    how: ['Ajoute tes photos', 'On les allège sans les abîmer', 'Télécharge-les et envoie-les'], type: 'image/jpeg', q: 0.82, maxW: 2560, size: 1 },
  { id: 'pdfsmall', from: 'PDF', to: '2 Mo', label: 'Mon PDF est trop lourd', hint: 'Pour un site ou un mail qui refuse ton PDF (dossier, démarche en ligne…).', title: 'Alléger tes PDF', sizeRow: true, pdfIn: true,
    how: ['Ajoute tes PDF', 'On allège les photos à l’intérieur, le texte reste intact', 'Télécharge-les et envoie-les'], type: 'application/pdf', size: 2 },
  { id: 'pdf', from: '3 photos', to: 'PDF', label: 'Je veux un seul PDF', hint: 'Pour envoyer des papiers scannés en un seul fichier.', title: 'Réunir tes photos dans un PDF',
    how: ['Ajoute tes photos ou tes scans', 'Range-les dans le bon ordre avec les flèches', 'Télécharge ton PDF'], type: 'application/pdf', q: 0.85, maxW: 2000, size: 1 },
  { id: 'other', from: 'PNG', to: 'JPG', label: 'Changer le format', hint: 'JPG, PNG, WebP… si tu sais déjà ce qu’il te faut.', title: 'Changer le format de tes images', sizeRow: true, manual: true,
    how: ['Choisis le format juste en dessous', 'Ajoute tes images', 'Télécharge-les'], type: 'image/jpeg', q: 0.85, maxW: 0, size: 0 },
];
const isTouch = matchMedia('(hover:none) and (pointer:coarse)').matches;
const SIZES = [{ v: 0.5, label: '500 Ko' }, { v: 1, label: '1 Mo' }, { v: 2, label: '2 Mo' }, { v: 5, label: '5 Mo' }, { v: 0, label: 'Pas de limite' }];
const PDF_SIZES = [{ v: 1, label: '1 Mo' }, { v: 2, label: '2 Mo' }, { v: 5, label: '5 Mo' }, { v: 10, label: '10 Mo' }];
const METHODS = [
  { id: 'text', label: 'Garder le texte', hint: 'Le texte reste sélectionnable : seules les photos à l’intérieur sont allégées. Le bon choix la plupart du temps.' },
  { id: 'max', label: 'Compression maximale', hint: 'Attention : chaque page devient une image. Le texte ne pourra plus être sélectionné ni copié. Idéal pour des scans très lourds.' },
];
const PRESETS = [
  { id: 'keep', label: 'Garder leur nom actuel' },
  { id: 'date', label: 'La date où la photo a été prise' },
  { id: 'num', label: 'Un nom à moi, suivi d’un numéro' },
];
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'application/pdf': 'pdf' };
const LABEL = { 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/webp': 'WebP', 'image/avif': 'AVIF', 'image/heic': 'HEIC', 'image/heif': 'HEIF', 'image/gif': 'GIF', 'image/bmp': 'BMP', 'image/tiff': 'TIFF' };

// ---------- Réglages mémorisés (sur l'appareil, sans compte) ----------
const DEFAULTS = { intent: 'mail', size: 1, manual: false, fmt: 'image/jpeg', quality: 85, maxw: 0, preset: 'keep', album: '', keepDirs: true, keepDate: true, bg: '#ffffff', pdfMethod: 'text' };
const S = { ...DEFAULTS, ...loadSettings() };
if (!INTENTS.some((i) => i.id === S.intent)) S.intent = 'mail';
S.manual = S.intent === 'other';
if (!PRESETS.some((p) => p.id === S.preset)) S.preset = 'keep';
if (!METHODS.some((m) => m.id === S.pdfMethod)) S.pdfMethod = 'text';
if (S.intent === 'pdfsmall' && !PDF_SIZES.some((s) => s.v === S.size)) S.size = 2;
function loadSettings() { try { return JSON.parse(localStorage.getItem('wx-convert') || '{}'); } catch { return {}; } }
function saveSettings() { try { localStorage.setItem('wx-convert', JSON.stringify(S)); } catch { /* navigation privée */ } }

// ---------- Utilitaires ----------
const fmtSize = (b) => (b >= MB ? (b / MB).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(b / 1024)) + ' Ko');
const isHeic = (f) => /image\/hei[cf]/.test(f.type) || /\.(heic|heif)$/i.test(f.name);
const srcLabel = (f) => LABEL[f.type] || (isHeic(f) ? 'HEIC' : (f.name.split('.').pop() || '?').toUpperCase());
const stem = (n) => n.replace(/\.[^.]+$/, '');
const slug = (s) => (s || 'images').trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_') || 'images';
const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isImage = (f) => f.type.startsWith('image/') || isHeic(f);
// Choix « Mon PDF est trop lourd » : la liste ne traite que les PDF ; les autres choix, seulement les images.
const pdfMode = () => S.intent === 'pdfsmall';
const fits = (it) => it.pdf === pdfMode();
function currentOpts() {
  if (pdfMode()) return { pdfIn: true, method: S.pdfMethod, maxBytes: S.size * MB, type: null, out: null };
  if (S.manual) {
    const t = S.fmt;
    return { type: t === 'application/pdf' ? 'image/jpeg' : t, out: t, quality: S.quality / 100, maxW: +S.maxw, maxBytes: S.size * MB, bg: S.bg };
  }
  const it = INTENTS.find((i) => i.id === S.intent) || INTENTS[1];
  return { type: it.type === 'application/pdf' ? 'image/jpeg' : it.type, out: it.type, quality: it.q, maxW: it.maxW, maxBytes: S.size * MB, bg: S.bg };
}

// ---------- Pool de workers (2 à 4 selon le processeur) ----------
const POOL = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
const workers = [];
let useWorkers = typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined';
if (useWorkers) {
  try { for (let i = 0; i < POOL; i++) workers.push(makeWorker()); } catch { useWorkers = false; }
}
const pending = new Map();
let msgId = 0, rr = 0;
function makeWorker() {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  w.onmessage = (e) => { const p = pending.get(e.data.id); if (p) { pending.delete(e.data.id); e.data.ok ? p.res(e.data) : p.rej(new Error(e.data.error)); } };
  // Si les workers ne peuvent pas démarrer (vieux navigateur, environnement restreint),
  // on refait les conversions en attente sur le thread principal.
  w.onerror = (e) => {
    e.preventDefault?.();
    useWorkers = false;
    for (const [id, p] of pending) { pending.delete(id); mainThread(p.blob, p.opts).then(p.res, p.rej); }
  };
  return w;
}
const mainThread = convertBlob;
async function runConvert(blob, opts) {
  if (useWorkers && workers.length) {
    const id = ++msgId;
    const w = workers[rr++ % workers.length];
    return new Promise((res, rej) => { pending.set(id, { res, rej, blob, opts }); w.postMessage({ id, blob, opts }); });
  }
  return mainThread(blob, opts);
}

// ---------- PDF trop lourd (bibliothèques chargées seulement si on s'en sert) ----------
const pdfFail = (code) => Object.assign(new Error(code), { code });
const PDF_ERRORS = {
  locked: 'Ce PDF est protégé (mot de passe ou verrou) : on ne peut pas le modifier. Ouvre-le, enregistre une copie sans protection, puis réessaie.',
  broken: 'Ce PDF est abîmé ou incomplet : on n’arrive pas à le lire. Essaie de l’enregistrer à nouveau depuis le logiciel qui l’a créé.',
  offline: 'Pour alléger les PDF, la page a besoin d’internet la toute première fois. Reconnecte-toi puis réessaie.',
  fail: 'Ce PDF n’a pas pu être allégé (il est peut-être trop gros pour cet appareil). Essaie l’autre méthode, ou dis-le-nous.',
};
let slimWorker = null, slimId = 0;
const slimPending = new Map();
function slimInWorker(file, maxBytes, onProgress) {
  if (!slimWorker) {
    const w = new Worker(new URL('./pdf-slim-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const d = e.data, p = slimPending.get(d.id);
      if (!p) return;
      if (d.progress) { p.onProgress(d.progress); return; }
      slimPending.delete(d.id);
      d.ok ? p.res(d) : p.rej(pdfFail(d.code));
    };
    // Worker impossible à charger (hors ligne la première fois) ou arrêté (mémoire) : on prévient, sans planter.
    w.onerror = (e) => {
      e.preventDefault?.();
      w.terminate(); slimWorker = null;
      for (const [id, p] of slimPending) { slimPending.delete(id); p.rej(pdfFail(navigator.onLine === false ? 'offline' : 'fail')); }
    };
    slimWorker = w;
  }
  const id = ++slimId;
  return new Promise((res, rej) => { slimPending.set(id, { res, rej, onProgress }); slimWorker.postMessage({ id, file, maxBytes }); });
}
async function shrinkPdf(file, o, onProgress) {
  const load = (path) => import(path).catch(() => { throw pdfFail('offline'); });
  if (o.method === 'max') return (await load('./pdf-raster.js')).rasterPdf(file, { maxBytes: o.maxBytes, onProgress });
  if (useWorkers) return slimInWorker(file, o.maxBytes, onProgress);
  return (await load('./pdf-slim.js')).slimPdf(new Uint8Array(await file.arrayBuffer()), { maxBytes: o.maxBytes, onProgress });
}
const progressText = (p) => (p.step === 'scan' ? `Lecture… page ${p.k} sur ${p.n}`
  : p.step === 'img' ? `Photo ${p.k} sur ${p.n}` : p.step === 'page' ? `Page ${p.k} sur ${p.n}` : 'Finalisation…')
  + (p.pass > 1 && p.step !== 'scan' ? ` · essai ${p.pass}` : '');

// HEIC : d'abord le décodeur natif (Safari), sinon un décodeur chargé seulement si besoin.
let heicLib, nativeHeic; // nativeHeic : undefined = pas encore testé
function loadHeicLib() {
  heicLib ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = HEIC_LIB; s.onload = () => res(window.heic2any); s.onerror = () => { heicLib = null; s.remove(); rej(new Error('Décodeur HEIC indisponible')); }; document.head.appendChild(s); });
  return heicLib;
}
async function decodedSource(item) {
  if (!isHeic(item.file)) return item.file;
  if (item.decoded) return item.decoded;
  if (nativeHeic !== false) {
    if (nativeHeic) { item.decoded = item.file; return item.file; }
    try { const b = await createImageBitmap(item.file); b.close?.(); nativeHeic = true; item.decoded = item.file; return item.file; } catch { nativeHeic = false; /* pas de HEIC natif (Chrome, Edge…) */ }
  }
  const heic2any = await loadHeicLib();
  const png = await heic2any({ blob: item.file, toType: 'image/png' });
  item.decoded = Array.isArray(png) ? png[0] : png;
  return item.decoded;
}

// ---------- File d'attente ----------
const items = [];
// Image retirée : sa conversion en cours est ignorée et ses aperçus sont libérés.
function forget(it) { it.gen = -1; [it.beforeUrl, it.afterUrl].forEach((u) => u && URL.revokeObjectURL(u)); }
let seq = 0, gen = 0;
const queue = [];
let running = 0;
function pump() {
  // Un PDF à la fois : c'est lourd en mémoire, et le worker PDF est unique.
  while (running < (pdfMode() ? 1 : POOL) && queue.length) {
    const it = queue.shift();
    running++;
    processItem(it).finally(() => { running--; pump(); });
  }
}
async function processPdf(it) {
  const myGen = it.gen, o = currentOpts();
  let raf = 0;
  const onProgress = (p) => {
    if (myGen !== it.gen) return;
    it.progress = progressText(p);
    raf ||= requestAnimationFrame(() => { raf = 0; const el = document.querySelector(`#f${it.id} .prog`); if (el) el.textContent = it.progress; });
  };
  try {
    const r = await shrinkPdf(it.file, o, onProgress);
    if (myGen !== it.gen) return;
    // Pas plus léger (ou à peine, moins de 1 %) : on garde le fichier d'origine (« déjà optimisé »).
    const same = r.blob.size > it.file.size * 0.99;
    it.out = { blob: same ? it.file : r.blob, type: 'application/pdf', pages: r.pages, images: r.images, same, method: o.method, target: o.maxBytes,
      reached: (same ? it.file.size : r.blob.size) <= o.maxBytes };
    it.status = 'done';
  } catch (err) {
    if (myGen !== it.gen) return;
    it.status = 'err';
    it.error = PDF_ERRORS[err.code] || PDF_ERRORS.fail;
  }
  it.progress = '';
  renderItem(it); refreshTotals();
}
async function processItem(it) {
  const myGen = it.gen;
  it.status = 'run'; renderItem(it);
  if (it.pdf) return processPdf(it);
  try {
    const src = await decodedSource(it);
    if (myGen !== it.gen) return;
    if (!it.beforeUrl) it.beforeUrl = URL.createObjectURL(src);
    const out = await runConvert(src, currentOpts());
    if (myGen !== it.gen) return; // réglages changés entre-temps
    if (it.afterUrl) URL.revokeObjectURL(it.afterUrl);
    it.out = out; it.afterUrl = URL.createObjectURL(out.blob); it.status = 'done';
  } catch (err) {
    if (myGen !== it.gen) return;
    it.status = 'err';
    it.error = /HEIC/.test(err.message || '')
      ? 'Pour lire les photos iPhone, la page a besoin d’internet la toute première fois. Reconnecte-toi puis réessaie.'
      : 'Ce fichier n’est pas une image que ton navigateur sait lire (RAW, PSD, fichier abîmé…). Essaie avec une photo JPG, PNG ou HEIC.';
  }
  renderItem(it); refreshTotals();
  if (selected === it) showCompare(it);
}

// Une même photo = même nom, même poids, même date de modification (peu importe le dossier).
const fileKey = (f) => `${f.name.toLowerCase()}|${f.size}|${f.lastModified}`;

async function addFiles(list, opts = {}) {
  // Des PDF déposés (sans image) alors qu'un autre choix est actif : on passe tout seul sur « Mon PDF est trop lourd ».
  let switched = false;
  if (!opts.restored && !pdfMode() && list.some((x) => isPdf(x.file)) && !list.some((x) => isImage(x.file))) {
    const it = INTENTS.find((i) => i.id === 'pdfsmall');
    S.intent = it.id; S.size = it.size; S.manual = false; switched = true; changed();
  }
  const accepted = [];
  let images = 0, dupes = 0;
  const known = new Set(items.map((i) => fileKey(i.file)));
  for (const { file, dir } of list) {
    const pdf = isPdf(file);
    if (!(pdf || isImage(file))) continue;
    images++;
    const key = fileKey(file);
    if (known.has(key)) { dupes++; continue; } // déjà dans la liste (ou en double dans ce qu'on vient de déposer)
    known.add(key);
    const it = { id: ++seq, file, dir: dir || '', status: 'wait', gen: gen, taken: null, pdf };
    if (!fits(it)) it.status = 'off';
    items.push(it); accepted.push(it);
    if (!pdf) readTakenDate(file).then((d) => { it.taken = d; }).catch(() => {});
  }
  if (!images) { toast(pdfMode() ? 'Aucun PDF trouvé. Choisis des fichiers .pdf.' : 'Aucune image trouvée. Essaie avec des photos (JPG, PNG, HEIC…).', 'err'); return; }
  if (!accepted.length) {
    toast(dupes > 1 ? `Ces ${dupes} fichiers sont déjà dans la liste. Rien de nouveau à ajouter.` : 'Ce fichier est déjà dans la liste.', 'info');
    return;
  }
  unsaved = true;
  renderList();
  queue.push(...accepted.filter(fits)); pump();
  if (!opts.restored && pdfMode()) {
    const n = accepted.filter(fits).length, off = accepted.length - n;
    let msg = n ? `${n} PDF ajouté${n > 1 ? 's' : ''}` : 'Aucun PDF ajouté';
    if (dupes) msg += `. ${dupes} étai${dupes > 1 ? 'ent' : 't'} déjà dans la liste, on ne les remet pas`;
    if (switched) msg += '. On est passé sur « Mon PDF est trop lourd »';
    if (off) msg += `. ${off > 1 ? `${off} images` : '1 image'} mise${off > 1 ? 's' : ''} de côté : choisis « Ma photo est trop lourde » pour ${off > 1 ? 'elles' : 'elle'}`;
    toast(msg + '.', switched || off ? 'info' : 'ok');
    return;
  }
  if (opts.restored) {
    const n = accepted.length, what = savedNoun(accepted.map((i) => i.file), n);
    toast(n > 1 ? `On a retrouvé tes ${n} ${what} d’avant. Tu peux reprendre où tu en étais.` : `On a retrouvé ${what === 'PDF' ? 'ton PDF' : 'ta photo'} d’avant. Tu peux reprendre où tu en étais.`, 'info');
    if (!selected) select(accepted[0]);
    return;
  }
  const imgs = accepted.filter(fits);
  const added = imgs.length > 1 ? `${imgs.length} nouvelles images ajoutées` : '1 nouvelle image ajoutée';
  let msg = dupes ? `${added}. ${dupes} étai${dupes > 1 ? 'ent' : 't'} déjà dans la liste, on ne les remet pas.` : added.replace(' nouvelles', '').replace(' nouvelle', '');
  // Mode iPhone mais photos déjà lisibles partout : on les convertit quand même, et on le dit.
  const notHeic = S.intent === 'iphone' ? imgs.filter((i) => !isHeic(i.file)).length : 0;
  if (notHeic && notHeic === imgs.length) msg += notHeic > 1 ? '. Ce ne sont pas des photos iPhone : elles s’ouvraient déjà partout, on les a juste passées en JPG.' : '. Ce n’est pas une photo iPhone : elle s’ouvrait déjà partout, on l’a juste passée en JPG.';
  else if (notHeic) msg += notHeic > 1 ? `. ${notHeic} n’étaient pas des photos iPhone : passées en JPG quand même.` : '. 1 n’était pas une photo iPhone : passée en JPG quand même.';
  const offPdf = accepted.filter((i) => !fits(i)).length;
  if (offPdf) msg = msg.replace(/\.$/, '') + `. ${offPdf} PDF mis de côté : choisis « Mon PDF est trop lourd » pour ${offPdf > 1 ? 'eux' : 'lui'}.`;
  toast(msg, notHeic || offPdf ? 'info' : 'ok');
  if (!selected) select(accepted.find(fits));
}

function reconvertAll() {
  gen++;
  queue.length = 0;
  for (const it of items) { it.gen = gen; it.progress = ''; if (fits(it)) { it.status = 'wait'; queue.push(it); } else it.status = 'off'; }
  // L'image comparée n'est pas concernée par ce choix (ex. PDF trop lourd) : on cache la comparaison.
  if (selected && !fits(selected)) { selected = null; $('#compare').hidden = true; }
  renderList(); pump();
}

// ---------- Rendu ----------
function renderIntents() {
  $('#intents').innerHTML = INTENTS.map((i) => `<button type="button" class="task t-${i.id}" role="radio" aria-checked="${S.intent === i.id}" data-intent="${i.id}"><span class="task-art" aria-hidden="true"><span>${esc(i.from)}</span><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg><span>${esc(i.to)}</span></span><span class="task-txt"><b>${esc(i.label)}</b><small>${esc(i.hint)}</small></span></button>`).join('');
  const cur = INTENTS.find((i) => i.id === S.intent);
  $('#tool').className = 'card tool t-' + cur.id;
  $('#taskTitle').textContent = cur.title;
  const pdfIn = !!cur.pdfIn;
  const how = pdfIn && S.pdfMethod === 'max' ? [cur.how[0], 'Chaque page devient une image très légère', cur.how[2]] : cur.how;
  $('#taskHow').innerHTML = how.map((h) => `<li>${esc(h)}</li>`).join('');
  $('#sizeRow').hidden = !cur.sizeRow;
  // Mode iPhone sur ordinateur : la fenêtre « Ouvrir » montre d'abord les photos iPhone (HEIC).
  // On peut toujours choisir « Tous les fichiers » en bas de la fenêtre. Sur téléphone, on ne filtre pas :
  // le sélecteur de l'iPhone convertit déjà ses photos, et un filtre strict griserait la galerie.
  const heicOnly = cur.id === 'iphone' && !isTouch;
  $('#pick').accept = pdfIn ? '.pdf,application/pdf' : heicOnly ? '.heic,.heif,image/heic,image/heif' : 'image/*,.heic,.heif';
  $('#drop .desk strong').textContent = pdfIn ? 'Choisir mes PDF' : heicOnly ? 'Choisir mes photos iPhone' : 'Choisir mes photos';
  $('#drop .touch strong').textContent = pdfIn ? 'Choisir mes PDF' : 'Choisir mes photos';
  $('#drop .desk span').textContent = heicOnly ? 'La fenêtre montre seulement les photos d’iPhone (HEIC). Tu peux aussi les glisser ici.' : 'ou glisse-les ici (un dossier entier marche aussi)';
  $('#gpsNote').textContent = pdfIn ? 'Les infos cachées (auteur, logiciel utilisé…) sont effacées automatiquement' : 'Le lieu où la photo a été prise est effacé automatiquement';
  $('#proofTitle').textContent = pdfIn ? 'Fichiers envoyés sur internet : 0' : 'Images envoyées sur internet : 0';
  const sizes = pdfIn ? PDF_SIZES : SIZES;
  $('#sizes').innerHTML = sizes.map((s) => `<button type="button" class="chip" role="radio" aria-checked="${S.size === s.v}" data-size="${s.v}">${s.label}</button>`).join('');
  $('#sizeHint').textContent = pdfIn ? 'Un site refuse ton PDF parce qu’il est « trop lourd » ? Choisis la limite qu’il indique.' : 'Un site refuse ta photo parce qu’elle est « trop lourde » ? Prends 1 Mo ou 500 Ko.';
  $('#pdfMethod').hidden = !pdfIn;
  $('#methods').innerHTML = METHODS.map((m) => `<button type="button" class="chip" role="radio" aria-checked="${S.pdfMethod === m.id}" data-method="${m.id}">${esc(m.label)}</button>`).join('');
  const meth = METHODS.find((m) => m.id === S.pdfMethod);
  $('#methodHint').textContent = meth.hint;
  $('#methodHint').classList.toggle('warn', meth.id === 'max');
  $('#manual').hidden = !S.manual;
  $('#fmt').value = S.fmt; $('#quality').value = S.quality; $('#qOut').textContent = S.quality + ' %'; $('#maxw').value = String(S.maxw);
  $('#sizeNow').innerHTML = S.size
    ? `Chaque ${pdfIn ? 'PDF' : 'photo'} fera <strong>moins de ${esc(sizes.find((s) => s.v === S.size)?.label || S.size + ' Mo')}</strong>`
    : 'Poids des photos : <strong>pas de limite</strong>';
  // PNG ne perd rien : le curseur de qualité n'y sert à rien.
  $('#qualWrap').hidden = S.fmt === 'image/png';
  refreshBg();
  $('#bg').value = S.bg;
}
// Le choix de couleur de fond n'apparaît que s'il sert à quelque chose (image transparente → JPG).
function refreshBg() {
  const hasAlpha = items.some((i) => fits(i) && /png|webp|gif|avif/.test(i.file.type));
  $('#bgWrap').hidden = !(hasAlpha && currentOpts().type === 'image/jpeg');
}

function renderList() { $('#files').innerHTML = items.map(itemHtml).join(''); refreshTotals(); persist(); }
function renderItem(it) { const li = document.getElementById('f' + it.id); if (li) li.outerHTML = itemHtml(it); else renderList(); }
// Ligne d'un PDF (choix « Mon PDF est trop lourd »).
function pdfItemHtml(it) {
  let right = '', sub = `PDF ${fmtSize(it.file.size)}`, why = '';
  if (it.status === 'done') {
    const o = it.out, gain = Math.round((1 - o.blob.size / it.file.size) * 100);
    sub = `PDF ${fmtSize(it.file.size)} → ${fmtSize(o.blob.size)} · ${o.pages} page${o.pages > 1 ? 's' : ''}`;
    right = `<span class="badge${o.same ? ' wait' : ''}">${o.same ? 'Déjà optimisé' : gain + ' % plus léger'}</span>
      <button type="button" class="ibtn v" data-one="${it.id}" aria-label="Télécharger ${esc(it.file.name)}">Télécharger</button>`;
    const notes = [];
    if (o.same) notes.push('Déjà optimisé : on n’a pas réussi à le rendre plus léger, on garde ton fichier tel quel.');
    else if (o.method === 'text' && !o.images) notes.push('Aucune photo qu’on sait alléger dans ce PDF : on a seulement fait le ménage (infos cachées, éléments inutiles).');
    if (!o.reached) notes.push(`Impossible de descendre sous ${String(o.target / MB).replace('.', ',')} Mo${o.same ? '' : ' sans le rendre illisible : voici la version la plus légère possible'}.${o.method === 'text' ? ' Essaie « Compression maximale ».' : ''}`);
    if (o.method === 'max' && !o.same) notes.push('Le texte n’est plus sélectionnable : chaque page est devenue une image.');
    why = notes.join(' ');
  } else if (it.status === 'run') right = `<span class="prog">${esc(it.progress || 'Ouverture…')}</span><span class="bar" role="progressbar" aria-label="Compression en cours"><i></i></span>`;
  else if (it.status === 'err') { right = `<span class="badge err">Pas possible</span><button type="button" class="ibtn" data-retry="${it.id}">Réessayer</button>`; why = it.error; }
  else if (it.status === 'off') { right = '<span class="badge wait">Pas pour ce choix</span>'; why = 'C’est un PDF : choisis « Mon PDF est trop lourd » pour l’alléger.'; }
  else right = '<span class="badge wait">En attente</span>';
  return `<li class="file" id="f${it.id}"><span class="thumb pdf-thumb" aria-hidden="true">PDF</span>
    <div class="meta"><b>${esc((it.dir ? it.dir + '/' : '') + it.file.name)}</b><span>${esc(sub)}</span></div><div class="acts">${right}</div>
    <button type="button" class="ibtn del" data-del="${it.id}" aria-label="Retirer ${esc(it.file.name)}">×</button>${why ? `<p class="why${it.status === 'err' ? ' bad' : ''}">${esc(why)}</p>` : ''}</li>`;
}
function itemHtml(it) {
  if (it.pdf) return pdfItemHtml(it);
  const o = currentOpts();
  const from = `${srcLabel(it.file)} ${fmtSize(it.file.size)}`;
  const pdf = o.out === 'application/pdf';
  let right = '', sub = from, why = '';
  if (it.status === 'done') {
    const gain = Math.round((1 - it.out.blob.size / it.file.size) * 100);
    sub = `${from} → ${LABEL[it.out.type] || ''} ${fmtSize(it.out.blob.size)} · ${it.out.w}×${it.out.h} px`;
    right = `<span class="badge${gain > 0 ? '' : ' wait'}">${gain > 0 ? gain + ' % plus légère' : 'un peu plus lourde'}</span>
      <button type="button" class="ibtn" data-cmp="${it.id}">Comparer</button>
      ${pdf ? '' : `<button type="button" class="ibtn v" data-one="${it.id}" aria-label="Télécharger ${esc(it.file.name)}">Télécharger</button>`}`;
    const expected = o.maxW && it.out.srcW > o.maxW ? o.maxW : it.out.srcW;
    if (it.out.srcW && it.out.w < expected - 1) why = `Image réduite à ${it.out.w} px de large pour peser moins de ${fmtSize(o.maxBytes)}.`;
    else if (it.out.srcW && it.out.w < it.out.srcW - 1) why = `Redimensionnée à ${it.out.w} px de large : largement assez pour un écran.`;
    if (gain <= 0) why = (why ? why + ' ' : '') + 'Ce format est un peu plus lourd que l’original, c’est normal pour une image déjà très compressée.';
    if (/gif/.test(it.file.type)) why = (why ? why + ' ' : '') + 'Les GIF animés deviennent une image fixe.';
  } else if (it.status === 'run') right = '<span class="bar" role="progressbar" aria-label="Conversion en cours"><i></i></span>';
  else if (it.status === 'err') { right = `<span class="badge err">Pas lisible</span><button type="button" class="ibtn" data-retry="${it.id}">Réessayer</button>`; why = it.error; }
  else if (it.status === 'off') { right = '<span class="badge wait">Pas pour ce choix</span>'; why = 'C’est une image : choisis « Ma photo est trop lourde » ou « Je veux un seul PDF » pour elle.'; }
  else right = '<span class="badge wait">En attente</span>';
  if (pdf && items.length > 1 && it.status !== 'off') {
    const k = items.indexOf(it);
    right += `<button type="button" class="ibtn mv" data-up="${it.id}" aria-label="Monter cette page" ${k === 0 ? 'disabled' : ''}>↑</button><button type="button" class="ibtn mv" data-down="${it.id}" aria-label="Descendre cette page" ${k === items.length - 1 ? 'disabled' : ''}>↓</button>`;
  }
  const thumb = it.afterUrl || (isHeic(it.file) ? '' : (it.beforeUrl || ''));
  return `<li class="file" id="f${it.id}">${thumb ? `<img class="thumb" src="${thumb}" alt="" loading="lazy">` : '<span class="thumb"></span>'}
    <div class="meta"><b>${esc((it.dir ? it.dir + '/' : '') + it.file.name)}</b><span>${esc(sub)}</span></div><div class="acts">${right}</div>
    <button type="button" class="ibtn del" data-del="${it.id}" aria-label="Retirer ${esc(it.file.name)}">×</button>${why ? `<p class="why${it.status === 'err' ? ' bad' : ''}">${esc(why)}</p>` : ''}</li>`;
}

function refreshTotals() {
  const done = doneItems();
  const todo = items.filter((i) => fits(i) && i.status !== 'err').length;
  const btn = $('#openDl');
  btn.disabled = !done.length || done.length !== todo;
  const after = done.reduce((s, i) => s + i.out.blob.size, 0);
  const pdf = currentOpts().out === 'application/pdf';
  if (pdfMode()) btn.textContent = done.length < todo ? `Compression en cours… ${done.length} sur ${todo}` : done.length ? `Tout télécharger · ${done.length} PDF, ${fmtSize(after)}` : 'Tout télécharger';
  else if (done.length < todo) btn.textContent = `Conversion en cours… ${done.length} sur ${todo}`;
  else btn.textContent = done.length ? `${pdf ? 'Télécharger le PDF' : 'Tout télécharger'} · ${done.length} image${done.length > 1 ? 's' : ''}, ${fmtSize(after)}` : 'Tout télécharger';
  $('#clearAll').hidden = !items.length;
  refreshBg();
}

// ---------- Comparaison avant / après ----------
let selected = null;
function select(it) { selected = it; showCompare(it); }
function showCompare(it) {
  if (!it || it.pdf || it.status !== 'done') return;
  $('#compare').hidden = false;
  $('#cmpBefore').src = it.beforeUrl; $('#cmpAfter').src = it.afterUrl;
  $('#cmpL').textContent = `Avant · ${srcLabel(it.file)} ${fmtSize(it.file.size)}`;
  $('#cmpR').textContent = `Après · ${LABEL[it.out.type] || ''} ${fmtSize(it.out.blob.size)}`;
}
function setSplit(v) { $('#cmpAfterWrap').style.clipPath = `inset(0 0 0 ${v}%)`; $('#cmpBar').style.left = v + '%'; }

// ---------- Noms de fichiers ----------
function finalNames(list, preset = S.preset) {
  const used = new Set();
  return list.map((it, i) => {
    if (it.pdf) {
      // Même nom + « -compressé » (ou le nom d'origine si le fichier est gardé tel quel).
      const dir = S.keepDirs && it.dir ? it.dir + '/' : '';
      const base = it.out?.same ? stem(it.file.name) : `${stem(it.file.name)}-compressé`;
      let name = `${dir}${base}.pdf`;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = `${dir}${base}_${n}.pdf`;
      used.add(name.toLowerCase());
      return name;
    }
    const e = EXT[it.out?.type] || EXT[currentOpts().type] || 'jpg';
    const d = dateForName(it.taken, it.file.lastModified);
    let base;
    if (preset === 'keep') base = stem(it.file.name);
    else if (preset === 'date') base = d;
    else base = `${slug(S.album || 'Mes images')}_${String(i + 1).padStart(3, '0')}`;
    const dir = S.keepDirs && it.dir ? it.dir + '/' : '';
    let name = `${dir}${base}.${e}`;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${dir}${base}_${n}.${e}`;
    used.add(name.toLowerCase());
    return name;
  });
}

// Fenêtre « Télécharger » : 2 ou 3 gros choix, un seul bouton. Le renommage est caché (facultatif).
let how = null;
const doneItems = () => items.filter((i) => i.status === 'done' && fits(i));
const today = () => dateForName(null, Date.now()).slice(0, 10);
const zipName = () => (pdfMode() ? 'mes_pdf_' + today() : S.preset === 'num' && S.album.trim() ? slug(S.album) : 'mes_images_' + today()) + '.zip';
function renderDialog() {
  const done = doneItems();
  const n = done.length;
  const pdf = currentOpts().out === 'application/pdf';
  const before = done.reduce((s, i) => s + i.file.size, 0), after = done.reduce((s, i) => s + i.out.blob.size, 0);
  const ratio = before / Math.max(1, after);
  const many = n > 1;
  if (!how) how = 'zip';
  const eff = pdf ? 'pdf' : (!many && how === 'zip' ? 'each' : how);

  const pin = pdfMode(), gain = Math.round((1 - after / Math.max(1, before)) * 100);
  $('#dlTitle').textContent = pin ? (many ? `Tes ${n} PDF sont prêts` : 'Ton PDF est prêt') : pdf ? `Ton PDF de ${n} page${many ? 's' : ''} est prêt` : (many ? `Tes ${n} images sont prêtes` : 'Ton image est prête');
  $('#dlSub').textContent = pin ? (gain > 0 ? `${fmtSize(before)} → ${fmtSize(after)}, ${gain} % plus léger${many ? 's' : ''}` : 'Déjà optimisé : gardé tel quel.')
    : pdf ? `${n} page${many ? 's' : ''}, ${fmtSize(after)} d’images` : ratio >= 1.5
    ? `${Math.round(ratio)} fois plus légère${many ? 's' : ''} (${fmtSize(before)} → ${fmtSize(after)})`
    : `${fmtSize(before)} → ${fmtSize(after)}`;

  $('#howBlock').hidden = pdf || !many;
  $('#howZip').hidden = !many;
  $('#eachHint').textContent = many ? `${n} fichiers séparés, dans ton dossier « Téléchargements ».` : 'Dans ton dossier « Téléchargements ».';
  $('#howEach b').textContent = pin ? 'Chaque PDF à part' : 'Chaque image à part';
  $('#howZip small').textContent = `Le plus simple pour ranger ou envoyer. Double-clique dessus pour retrouver tes ${pin ? 'PDF' : 'images'}.`;
  document.querySelectorAll('.pick').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.how === eff)));

  $('#nameMore').hidden = pdf || pin;
  const first = done.slice(0, 1);
  $('#presets').innerHTML = PRESETS.map((p) => {
    const ex = first.length ? finalNames(first, p.id)[0].split('/').pop() : '';
    return `<button type="button" class="name-opt" role="radio" aria-checked="${S.preset === p.id}" data-preset="${p.id}"><span class="dot" aria-hidden="true"></span><span><b>${esc(p.label)}</b><small>Ex : ${esc(ex)}</small></span></button>`;
  }).join('');
  $('#albumWrap').hidden = S.preset !== 'num';
  if (document.activeElement !== $('#album')) $('#album').value = S.album;
  const dirs = [...new Set(done.map((i) => i.dir).filter(Boolean))];
  $('#keepDirsWrap').hidden = !dirs.length;
  $('#dirNames').textContent = dirs.length ? `(${dirs.slice(0, 2).join(', ')}${dirs.length > 2 ? '…' : ''})` : '';
  $('#keepDirs').checked = S.keepDirs; $('#keepDate').checked = S.keepDate;
  // La date de prise de vue ne peut être remise que dans un JPG.
  $('#keepDate').closest('label').hidden = !done.some((i) => !i.pdf && i.out?.type === 'image/jpeg');

  const go = $('#dlGo');
  if (!go.disabled) go.textContent = eff === 'pdf' ? `Télécharger le PDF · ${fmtSize(after)}`
    : eff === 'zip' ? `Télécharger · 1 fichier, ${fmtSize(after)}`
    : pin ? (many ? `Télécharger les ${n} PDF` : `Télécharger le PDF · ${fmtSize(after)}`)
    : many ? `Télécharger les ${n} images` : `Télécharger l’image · ${fmtSize(after)}`;
  const one = pin ? 'le' : 'la';
  $('#dlWhere').textContent = APP ? `Tu ${many || eff === 'zip' ? 'les' : one} retrouveras dans « Téléchargements » : le dossier s’ouvrira tout seul.`
    : eff === 'zip' ? `Le fichier s’appellera « ${zipName()} », dans « Téléchargements ».`
    : `Tu ${many ? 'les' : one} retrouveras dans ton dossier « Téléchargements ».`;
  return eff;
}

async function finalBlob(it) {
  return !it.pdf && S.keepDate && it.taken ? withTakenDate(it.out.blob, it.taken) : it.out.blob;
}
// Navigateur : un lien de téléchargement. App Windows : l'app écrit le fichier dans « Téléchargements » et renvoie son chemin.
async function save(blob, name) {
  name = name.split('/').pop();
  if (APP) return window.__TAURI__.core.invoke('save_file', new Uint8Array(await blob.arrayBuffer()), { headers: { 'x-name': encodeURIComponent(name) } });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

// ---------- Entrées : dépôt, dossier, collage ----------
async function entriesFromDrop(dt) {
  const out = [];
  const walk = async (entry, dir) => {
    if (entry.isFile) { const f = await new Promise((r, j) => entry.file(r, j)); out.push({ file: f, dir }); }
    else if (entry.isDirectory) {
      const reader = entry.createReader();
      const sub = dir ? `${dir}/${entry.name}` : entry.name;
      let batch;
      do { batch = await new Promise((r, j) => reader.readEntries(r, j)); for (const e of batch) await walk(e, sub); } while (batch.length);
    }
  };
  const roots = [...dt.items].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!roots.length) return [...dt.files].map((file) => ({ file, dir: '' }));
  for (const r of roots) await walk(r, '');
  return out;
}

function bind() {
  document.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.intent) {
      const it = INTENTS.find((i) => i.id === t.dataset.intent); S.intent = it.id; S.size = it.size; S.manual = !!it.manual; changed();
      if (innerWidth < 760) $('#tool').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    else if (t.dataset.up || t.dataset.down) {
      const k = items.findIndex((i) => i.id === +(t.dataset.up || t.dataset.down));
      const j = t.dataset.up ? k - 1 : k + 1;
      if (j >= 0 && j < items.length) { [items[k], items[j]] = [items[j], items[k]]; renderList(); const sel = t.dataset.up ? `[data-up="${t.dataset.up}"]` : `[data-down="${t.dataset.down}"]`; (document.querySelector(sel + ':not(:disabled)') || document.querySelector(`#f${items[j].id} .del`))?.focus(); }
    }
    else if (t.dataset.size !== undefined) { S.size = +t.dataset.size; changed(); }
    else if (t.dataset.method) { S.pdfMethod = t.dataset.method; changed(); }
    else if (t.dataset.preset) { S.preset = t.dataset.preset; saveSettings(); renderDialog(); if (S.preset === 'num') $('#album').focus(); }
    else if (t.dataset.how) { how = t.dataset.how; renderDialog(); }
    else if (t.dataset.cmp) select(items.find((i) => i.id === +t.dataset.cmp));
    else if (t.dataset.one) { const it = items.find((i) => i.id === +t.dataset.one); const all = doneItems(); const n = finalNames(all)[all.indexOf(it)].split('/').pop(); finalBlob(it).then((b) => save(b, n)).then((p) => { stats.countImages(S.intent, 1, 'une'); if (APP) reveal(p); }).catch(saveFailed); }
    else if (t.dataset.retry) { const it = items.find((i) => i.id === +t.dataset.retry); if (it && fits(it)) { it.status = 'wait'; it.gen = gen; queue.push(it); renderItem(it); refreshTotals(); pump(); } }
    else if (t.dataset.del) { const k = items.findIndex((i) => i.id === +t.dataset.del); const [it] = items.splice(k, 1); forget(it); if (selected === it) { selected = null; $('#compare').hidden = true; } renderList(); }
    else if (t.dataset.z) {
      document.querySelectorAll('.seg').forEach((s) => s.classList.toggle('on', s === t));
      const st = $('#cmpStage'); st.classList.toggle('zoom', t.dataset.z !== 'fit');
      const sc = t.dataset.z === '2' ? 'scale(2)' : '';
      st.querySelectorAll('img').forEach((im) => (im.style.transform = sc));
    }
  });
  $('#toggleSize').onclick = (e) => {
    const box = $('#sizeBox'); box.hidden = !box.hidden;
    e.target.setAttribute('aria-expanded', String(!box.hidden));
    e.target.textContent = box.hidden ? 'Changer' : 'Fermer';
  };
  $('#clearAll').onclick = () => {
    items.forEach(forget);
    items.length = 0; queue.length = 0; selected = null; $('#compare').hidden = true; unsaved = false; renderList();
    clearSaved();
    toast('La liste est vide. Tes fichiers d’origine n’ont pas bougé.', 'info');
  };
  if (APP) $('#winCard').hidden = true; // déjà dans l'app Windows
  $('#fmt').onchange = (e) => { S.fmt = e.target.value; changed(); };
  $('#quality').oninput = (e) => { $('#qOut').textContent = e.target.value + ' %'; };
  $('#quality').onchange = (e) => { S.quality = +e.target.value; changed(); };
  $('#maxw').onchange = (e) => { S.maxw = +e.target.value; changed(); };
  $('#bg').onchange = (e) => { S.bg = e.target.value; changed(); };
  $('#cmpRange').oninput = (e) => setSplit(e.target.value);

  $('#pick').onchange = (e) => { addFiles([...e.target.files].map((file) => ({ file, dir: '' }))); e.target.value = ''; };

  // Glisser-déposer : un grand voile sur toute la page montre que le site « attrape » les photos.
  const drop = $('#drop'), veil = $('#dragVeil');
  let depth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  const showVeil = (e) => {
    const n = e.dataTransfer?.items?.length || 0;
    $('#dragTitle').textContent = n > 1 ? (pdfMode() ? 'Lâche tes PDF ici' : 'Lâche tes photos ici') : 'Lâche ici';
    veil.hidden = false; void veil.offsetWidth; veil.classList.add('on');
    drop.classList.add('over');
  };
  const hideVeil = () => { depth = 0; veil.classList.remove('on'); drop.classList.remove('over'); setTimeout(() => { if (!depth) veil.hidden = true; }, 180); };
  document.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); if (depth++ === 0) showVeil(e); });
  document.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  document.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; if (--depth <= 0) hideVeil(); });
  window.addEventListener('blur', () => depth && hideVeil());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && depth) hideVeil(); });
  document.addEventListener('drop', async (e) => {
    e.preventDefault();
    if (!hasFiles(e)) return;
    hideVeil();
    // Petit « bond » de la zone et défilement vers la liste : on voit que c'est parti.
    drop.classList.remove('caught'); void drop.offsetWidth; drop.classList.add('caught');
    const before = items.length;
    try { await addFiles(await entriesFromDrop(e.dataTransfer)); }
    catch { toast(`Ce dossier n’a pas pu être lu (dossier protégé ?). Essaie avec « ${pdfMode() ? 'Choisir mes PDF' : 'Choisir mes photos'} ».`, 'err'); return; }
    if (items.length > before) $('#files').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
  });

  document.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (!files.length) return;
    const stamp = dateForName(null, Date.now());
    addFiles(files.map((f, i) => ({ file: f.name && f.name !== 'image.png' ? f : new File([f], `capture-${stamp}${i ? '_' + (i + 1) : ''}.png`, { type: f.type, lastModified: Date.now() }), dir: '' })));
  });

  $('#openDl').onclick = () => { renderDialog(); $('#dl').showModal(); };
  $('#album').oninput = (e) => { S.album = e.target.value; saveSettings(); renderDialog(); };
  $('#album').onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); };
  $('#keepDirs').onchange = (e) => { S.keepDirs = e.target.checked; saveSettings(); renderDialog(); };
  $('#keepDate').onchange = (e) => { S.keepDate = e.target.checked; saveSettings(); };
  const where = () => (APP ? 'C’est prêt ! Tes fichiers sont dans « Téléchargements ».' : 'C’est prêt ! Regarde dans ton dossier « Téléchargements ».');
  $('#dlGo').onclick = async () => {
    const eff = renderDialog();
    const done = doneItems();
    const btn = $('#dlGo'); btn.disabled = true;
    let last;
    try {
      if (eff === 'pdf') {
        btn.textContent = 'Création du PDF…';
        const name = 'mon_document_' + today() + '.pdf';
        last = await save(await buildPdf(done.map((i) => ({ jpeg: i.out.blob, w: i.out.w, h: i.out.h }))), name);
      } else if (eff === 'each') {
        const names = finalNames(done);
        for (let i = 0; i < done.length; i++) {
          btn.textContent = `Téléchargement… ${i + 1} sur ${done.length}`;
          last = await save(await finalBlob(done[i]), names[i].split('/').pop());
          if (!APP) await new Promise((r) => setTimeout(r, 250));
        }
      } else {
        const names = finalNames(done);
        const entries = [];
        for (let i = 0; i < done.length; i++) entries.push({ name: names[i], blob: await finalBlob(done[i]), date: new Date(done[i].file.lastModified) });
        const zip = await buildZip(entries, (k, tot) => { btn.textContent = `Préparation… ${k} sur ${tot}`; });
        last = await save(zip, zipName());
      }
      $('#dl').close();
      unsaved = false;
      toast(where());
      stats.countImages(S.intent, done.length, eff);
      if (APP) reveal(last);
    } catch (e) { saveFailed(e); } finally { btn.disabled = false; renderDialog(); }
  };

}
// App Windows : montre le fichier dans l'Explorateur.
function reveal(path) { if (path) window.__TAURI__.core.invoke('reveal', { path }).catch(() => {}); }
function saveFailed(e) { toast('Le fichier n’a pas pu être enregistré' + (APP && e ? ` (${e})` : '') + '. Réessaie.', 'err'); }

function changed() { saveSettings(); renderIntents(); if (items.length) reconvertAll(); else refreshTotals(); }

async function detectAvif() {
  if (await canEncode('image/avif')) return;
  $('#optAvif').remove();
  if (S.fmt === 'image/avif') { S.fmt = 'image/jpeg'; changed(); }
}

// ---------- Ne pas perdre ses photos en actualisant ----------
// Les photos d'origine sont gardées dans le navigateur (rien n'est envoyé). Après une actualisation :
// moins de 2 h → elles reviennent toutes seules ; jusqu'à 7 jours → on demande ; au-delà → on efface.
function persist() {
  if (!persistOK) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    const list = items.map((i) => ({ key: fileKey(i.file), file: i.file, dir: i.dir }));
    // tant que la bannière attend une réponse, les anciennes photos restent gardées
    if (pendingSaved) { const keys = new Set(list.map((x) => x.key)); list.push(...pendingSaved.filter((x) => !keys.has(x.key))); }
    syncChain = syncChain.then(() => store.sync(list, stored)).catch(() => { persistOK = false; });
  }, 300);
}
const HOUR = 3600e3;
// « photos », « PDF » ou « fichiers » (s'il y a des deux).
function savedNoun(files, n) {
  const pdfs = files.filter(isPdf).length;
  return pdfs === files.length ? 'PDF' : pdfs ? 'fichiers' : `photo${n > 1 ? 's' : ''}`;
}
/** Efface la copie gardée, après l'enregistrement en cours s'il y en a un. */
function clearSaved() {
  if (!persistOK) return;
  clearTimeout(syncTimer);
  syncChain = syncChain.then(() => store.clear(stored)).catch(() => {});
}
async function restore() {
  persistOK = await store.available();
  if (!persistOK) return;
  const saved = await store.load().catch(() => null);
  if (!saved) return;
  const age = Date.now() - saved.at;
  if (age > 7 * 24 * HOUR) { clearSaved(); return; }
  const bring = () => { saved.list.forEach((x) => stored.add(x.key)); return addFiles(saved.list, { restored: true }); };
  if (age < 2 * HOUR) return bring();
  const n = saved.list.length;
  const what = savedNoun(saved.list.map((x) => x.file), n);
  $('#restoreText').innerHTML = `Tu avais <strong>${n} ${what}</strong> en cours la dernière fois. Tu veux ${n > 1 ? 'les' : what === 'PDF' ? 'le' : 'la'} reprendre ?`;
  pendingSaved = saved.list;
  $('#restore').hidden = false;
  $('#restoreYes').onclick = () => { $('#restore').hidden = true; pendingSaved = null; bring(); };
  $('#restoreNo').onclick = () => { $('#restore').hidden = true; pendingSaved = null; if (items.length) persist(); else clearSaved(); toast('C’est effacé. On repart de zéro.', 'info'); };
}
// Si le navigateur ne peut rien garder (navigation privée), on prévient avant de quitter la page.
window.addEventListener('beforeunload', (e) => {
  if (items.length && unsaved && !persistOK) { e.preventDefault(); e.returnValue = ''; }
});

// Mac : Cmd au lieu de Ctrl dans les astuces.
if (/Mac/.test(navigator.platform) && !isTouch) document.querySelectorAll('kbd.mod').forEach((k) => (k.textContent = '⌘ Cmd'));
renderIntents(); bind(); detectAvif(); restore();
stats.countOpen();
// FAQ : couper / remettre le comptage anonyme
function renderCount() { const off = stats.isOff(); $('#countState').textContent = off ? 'Le comptage est coupé sur cet appareil.' : 'Le comptage est actif.'; $('#countBtn').textContent = off ? 'Remettre le comptage' : 'Ne pas compter mes visites'; }
$('#countBtn').onclick = () => { stats.setOff(!stats.isOff()); renderCount(); toast(stats.isOff() ? 'C’est noté : plus rien n’est compté sur cet appareil.' : 'Merci ! Le comptage anonyme est remis.', 'info'); };
renderCount();
// App Windows : mise à jour automatique depuis GitHub (vérifiée par signature), sans fenêtre d'installation.
// Trouvée et mise en place en arrière-plan : active au prochain lancement, ou tout de suite avec « Redémarrer ».
async function checkUpdate() {
  const { invoke } = window.__TAURI__.core;
  try {
    const u = await invoke('check_update');
    if (!u) return;
    await invoke('install_update');
    const bar = document.createElement('div');
    bar.className = 'update-bar'; bar.setAttribute('role', 'status');
    bar.innerHTML = `<span class="update-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg></span>
      <span class="update-txt"><b>PressGo ${esc(u.version)} est prêt</b><small>Il s'ouvrira au prochain lancement. Tes photos en cours sont gardées.</small></span>
      <button type="button" class="update-go">Redémarrer</button><button type="button" class="update-x" aria-label="Plus tard">×</button>`;
    bar.querySelector('.update-go').onclick = () => { persist(); setTimeout(() => invoke('restart_app'), 900); };
    bar.querySelector('.update-x').onclick = () => bar.remove();
    document.body.appendChild(bar);
  } catch { /* hors ligne ou GitHub injoignable : on réessaiera au prochain lancement */ }
}
if (APP) setTimeout(checkUpdate, 4000);
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !APP) navigator.serviceWorker.register('sw.js').catch(() => {});

// Pour les tests manuels dans la console.
window.webxdev = { addFiles, items, settings: S };
