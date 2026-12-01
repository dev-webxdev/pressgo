// PressGo (webXdev). 100 % sur l'appareil : le serveur ne sert que des fichiers statiques.
// Le même code tourne dans l'app Windows (Tauri) : APP = true, les fichiers vont alors directement dans « Téléchargements ».
import { buildZip } from './zip.js';
import { buildPdf, buildRectoPdf } from './pdf.js';
import { readTakenDate, dateForName, withTakenDate, cleanJpeg } from './exif.js';
import { convertBlob, convertBitmap, canEncode, cropRect } from './convert-core.js';
import { openCrop, loadImg } from './crop.js';
import * as store from './store.js';
import * as stats from './stats.js';
import { $, esc, APP, EN, tr, toast } from './common.js';
import { initFlux, initReveal } from './flux.js';
// Photos gardées sur l'appareil (voir « Ne pas perdre ses photos » plus bas).
const stored = new Set();
let pendingSaved = null; // photos d'une ancienne séance, en attente de « Oui » / « Non » sur la bannière
let persistOK = false, unsaved = false, syncTimer, syncChain = Promise.resolve();

// Poids en unités décimales, comme les sites qui fixent une limite (« 500 Ko » = 500 000 octets).
// On vise 97 % de la limite : une petite marge si le site compte autrement (1 Ko = 1024 octets).
const MB = 1e6;
const aim = (bytes) => Math.floor(bytes * 0.97);
const HEIC_LIB = new URL('./heic2any.min.js', import.meta.url).href; // heic2any 0.0.4 (MIT), hébergé avec le site : marche hors ligne

// side / small : la liste « Ton cas » ; crumb : le fil d'Ariane de l'en-tête ; title / sub : le haut de l'appli.
const INTENTS = [
  { id: 'iphone', side: 'Photos iPhone', small: 'HEIC → JPG', crumb: 'Photos iPhone', title: 'Photos iPhone',
    sub: 'En JPG, pour qu’elles s’ouvrent partout.', type: 'image/jpeg', q: 0.9, maxW: 0, size: 0 },
  { id: 'mail', side: 'Photo trop lourde', small: 'pour un mail, la CAF…', crumb: 'Photo trop lourde', title: 'Photo trop lourde', sizeRow: true,
    sub: 'Pour un mail ou un site qui refuse ta photo.', type: 'image/jpeg', q: 0.82, maxW: 2560, size: 1 },
  { id: 'pdfsmall', side: 'PDF trop lourd', small: 'dossiers en ligne', crumb: 'PDF trop lourd', title: 'PDF trop lourd', sizeRow: true, pdfIn: true,
    sub: 'Pour un site ou un mail qui refuse ton PDF.', subMax: 'Chaque page devient une image très légère.', type: 'application/pdf', size: 2 },
  { id: 'pdf', side: 'Mettre en un seul PDF', small: 'PDF et photos', crumb: 'Mettre en un seul PDF', title: 'Mettre en un seul PDF', sizeRow: true,
    sub: 'Range les pages avec les flèches.', type: 'application/pdf', q: 0.85, maxW: 2000, size: 1 },
  { id: 'other', side: 'Changer le format', small: 'JPG, PNG, WebP…', crumb: 'Changer le format', title: 'Changer le format', sizeRow: true, manual: true,
    sub: 'Choisis le format, puis ajoute tes images.', type: 'image/jpeg', q: 0.85, maxW: 0, size: 0 },
  // carte d'identité, carte Vitale… : 2 photos (recto, verso) sur une page A4, en un PDF de moins de 1 Mo
  { id: 'recto', side: 'Recto/verso sur une page', small: 'carte d’identité, Vitale…', crumb: 'Recto/verso sur une page', title: 'Recto/verso sur une page',
    sub: 'Ajoute le recto, puis le verso. Range-les avec les flèches.', type: 'application/pdf', q: 0.85, maxW: 1600, size: 0 },
];
const FMT_HINT = { 'image/jpeg': 'JPG : pour les photos, s’ouvre partout.', 'image/png': 'PNG : pour les captures et logos, sans perte.', 'image/webp': 'WebP : pour les sites web, très léger.',
  'image/avif': 'AVIF : encore plus léger, plus récent.', 'application/pdf': 'PDF : un document avec toutes les images.' };
const isTouch = matchMedia('(hover:none) and (pointer:coarse)').matches;
const SIZES = [{ v: 0.5, label: '500 Ko' }, { v: 1, label: '1 Mo' }, { v: 2, label: '2 Mo' }, { v: 5, label: '5 Mo' }, { v: 0, label: 'Pas de limite' }];
const PDF_SIZES = [{ v: 1, label: '1 Mo' }, { v: 2, label: '2 Mo' }, { v: 5, label: '5 Mo' }, { v: 10, label: '10 Mo' }];
const MERGE_SIZES = [{ v: 0, label: 'Sans limite' }, ...PDF_SIZES]; // « Fusionner » : alléger le PDF final, si on veut
const METHODS = [
  { id: 'text', label: 'Garder le texte', hint: 'Le texte reste sélectionnable : seules les photos à l’intérieur sont allégées. Le bon choix la plupart du temps.' },
  { id: 'max', label: 'Compression maximale', hint: 'Attention : chaque page devient une image. Le texte ne pourra plus être sélectionné ni copié. Idéal pour des scans très lourds.' },
];
const PRESETS = [
  { id: 'keep', label: 'Garder leur nom actuel' },
  { id: 'date', label: 'La date où la photo a été prise' },
  { id: 'num', label: 'Un nom à moi, suivi d’un numéro' },
];
// Pages anglaises (dossier en/) : mêmes choix, textes en anglais.
if (EN) {
  const INTENTS_EN = {
    iphone: { side: 'iPhone photos', crumb: 'iPhone photos', title: 'iPhone photos', sub: 'As JPG, so they open anywhere.' },
    mail: { side: 'Photo too big', small: 'for email, online forms…', crumb: 'Photo too big', title: 'Photo too big', sub: 'For an email or a site that rejects your photo.' },
    pdfsmall: { side: 'PDF too big', small: 'online applications', crumb: 'PDF too big', title: 'PDF too big', sub: 'For a site or an email that rejects your PDF.', subMax: 'Each page becomes a very light image.' },
    pdf: { side: 'Combine into one PDF', small: 'PDFs and photos', crumb: 'Combine into one PDF', title: 'Combine into one PDF', sub: 'Reorder the pages with the arrows.' },
    other: { side: 'Change format', crumb: 'Change format', title: 'Change format', sub: 'Pick the format, then add your images.' },
    recto: { side: 'Front & back on one page', small: 'ID card, health card…', crumb: 'Front & back on one page', title: 'Front & back on one page', sub: 'Add the front, then the back. Reorder them with the arrows.' },
  };
  INTENTS.forEach((i) => Object.assign(i, INTENTS_EN[i.id]));
  Object.assign(FMT_HINT, { 'image/jpeg': 'JPG: for photos, opens anywhere.', 'image/png': 'PNG: for screenshots and logos, lossless.', 'image/webp': 'WebP: for websites, very light.',
    'image/avif': 'AVIF: even lighter, newer.', 'application/pdf': 'PDF: one document with all the images.' });
  for (const z of [...SIZES, ...MERGE_SIZES]) z.label = z.v ? (z.v < 1 ? `${z.v * 1000} KB` : `${z.v} MB`) : 'No limit';
  Object.assign(METHODS[0], { label: 'Keep the text', hint: 'The text stays selectable: only the photos inside are shrunk. The right choice most of the time.' });
  Object.assign(METHODS[1], { label: 'Maximum compression', hint: 'Heads up: each page becomes an image. The text can no longer be selected or copied. Great for very heavy scans.' });
  PRESETS[0].label = 'Keep their current name';
  PRESETS[1].label = 'The date the photo was taken';
  PRESETS[2].label = 'My own name, plus a number';
}
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'application/pdf': 'pdf' };
const LABEL = { 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/webp': 'WebP', 'image/avif': 'AVIF', 'image/heic': 'HEIC', 'image/heif': 'HEIF', 'image/gif': 'GIF', 'image/bmp': 'BMP', 'image/tiff': 'TIFF' };

// ---------- Réglages mémorisés (sur l'appareil, sans compte) ----------
const DEFAULTS = { intent: 'mail', size: 1, manual: false, fmt: 'image/jpeg', quality: 85, maxw: 0, preset: 'keep', album: '', keepDirs: true, keepDate: true, bg: '#ffffff', pdfMethod: 'text', mergeSize: 0 };
const S = { ...DEFAULTS, ...loadSettings() };
if (!INTENTS.some((i) => i.id === S.intent)) S.intent = 'mail';
S.manual = S.intent === 'other';
if (!PRESETS.some((p) => p.id === S.preset)) S.preset = 'keep';
if (!METHODS.some((m) => m.id === S.pdfMethod)) S.pdfMethod = 'text';
if (!MERGE_SIZES.some((s) => s.v === S.mergeSize)) S.mergeSize = 0;
if (S.intent === 'pdfsmall' && !PDF_SIZES.some((s) => s.v === S.size)) S.size = 2;
function loadSettings() { try { return JSON.parse(localStorage.getItem('wx-convert') || '{}'); } catch { return {}; } }
function saveSettings() { try { localStorage.setItem('wx-convert', JSON.stringify(S)); } catch { /* navigation privée */ } }

// ---------- Utilitaires ----------
const fmtSize = (b) => (!b ? tr('0 octet', '0 bytes') : b >= 995e3 ? (b / MB).toFixed(1).replace('.', tr(',', '.')) + tr(' Mo', ' MB') : Math.max(1, Math.round(b / 1000)) + tr(' Ko', ' KB'));
/** Limite choisie, en toutes lettres : « 500 Ko », « 2 Mo ». */
const fmtLimit = (v) => (v < 1 ? `${v * 1000}${tr(' Ko', ' KB')}` : `${String(v).replace('.', tr(',', '.'))}${tr(' Mo', ' MB')}`);
/** « 12 % » en français, « 12% » en anglais. */
const pct = (n) => n + tr(' %', '%');
const isHeic = (f) => /image\/hei[cf]/.test(f.type) || /\.(heic|heif)$/i.test(f.name);
const srcLabel = (f) => LABEL[f.type] || (isHeic(f) ? 'HEIC' : (f.name.split('.').pop() || '?').toUpperCase());
const stem = (n) => n.replace(/\.[^.]+$/, '');
const slug = (s) => (s || 'images').trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_') || 'images';
const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isImage = (f) => f.type.startsWith('image/') || isHeic(f);
// Choix « PDF trop lourd » : la liste ne traite que les PDF. Un PDF dans les autres choix :
// « Fusionner en un PDF » (ou format PDF) → ses pages s'ajoutent au PDF final ; « Changer le format » → une image par page.
const pdfMode = () => S.intent === 'pdfsmall';
const mergeMode = () => !pdfMode() && currentOpts().out === 'application/pdf';
/** Ce qu'on fait d'un PDF avec le choix actuel : 'slim', 'merge', 'pages' ou null (pas pour ce choix). */
const rectoMode = () => S.intent === 'recto';
const pdfRole = () => (pdfMode() ? 'slim' : rectoMode() ? null : mergeMode() ? 'merge' : S.manual ? 'pages' : null);
const fits = (it) => (it.pdf ? !!pdfRole() : !pdfMode());
// Poids du résultat (un PDF en images : toutes ses pages) et nombre de fichiers qu'il donne.
const outSize = (it) => (it.out.parts ? it.out.parts.reduce((s, p) => s + p.blob.size, 0) : it.out.blob.size);
const outCount = (list) => list.reduce((s, i) => s + (i.out.parts ? i.out.parts.length : 1), 0);
const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
function currentOpts() {
  // target : la limite affichée ; maxBytes : ce qu'on vise vraiment (avec la marge)
  if (pdfMode()) return { pdfIn: true, method: S.pdfMethod, maxBytes: aim(S.size * MB), target: S.size * MB, type: null, out: null };
  if (S.manual) {
    const t = S.fmt;
    return { type: t === 'application/pdf' ? 'image/jpeg' : t, out: t, quality: S.quality / 100, maxW: +S.maxw, maxBytes: aim(S.size * MB), target: S.size * MB, bg: S.bg };
  }
  const it = INTENTS.find((i) => i.id === S.intent) || INTENTS[1];
  // recto / verso : deux photos de moins de 450 Ko chacune, pour un PDF de moins de 1 Mo
  if (it.id === 'recto') return { type: 'image/jpeg', out: it.type, quality: it.q, maxW: it.maxW, maxBytes: 450e3, target: 0, bg: S.bg };
  return { type: it.type === 'application/pdf' ? 'image/jpeg' : it.type, out: it.type, quality: it.q, maxW: it.maxW, maxBytes: aim(S.size * MB), target: S.size * MB, bg: S.bg };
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
  locked: 'Ce PDF demande un mot de passe pour s’ouvrir : on ne peut pas le lire. Ouvre-le avec ton mot de passe, enregistre une copie sans mot de passe, puis réessaie.',
  restricted: 'Ce PDF est verrouillé contre les modifications : « Garder le texte » ne peut pas l’alléger.',
  broken: 'Ce PDF est abîmé ou incomplet : on n’arrive pas à le lire. Essaie de l’enregistrer à nouveau depuis le logiciel qui l’a créé.',
  notpdf: 'Ce n’est pas un vrai PDF : le fichier porte le nom « .pdf », mais c’est un autre type de fichier.',
  empty: 'Ce fichier est vide (0 octet). Choisis-en un autre.',
  offline: 'Pour lire les PDF, la page a besoin d’internet la toute première fois. Reconnecte-toi puis réessaie.',
  fail: 'Ce PDF n’a pas pu être allégé (il est peut-être trop gros pour cet appareil). Essaie l’autre méthode, ou dis-le-nous.',
  // fusion, PDF en images : message court, le PDF est simplement laissé de côté
  lockedShort: 'PDF protégé par un mot de passe : laissé de côté.',
  failPages: 'Ce PDF n’a pas pu être lu (trop gros pour cet appareil ?).',
};
if (EN) Object.assign(PDF_ERRORS, {
  locked: 'This PDF needs a password to open, so we can’t read it. Open it with your password, save a copy without a password, then try again.',
  restricted: 'This PDF is locked against changes: “Keep the text” can’t shrink it.',
  broken: 'This PDF is damaged or incomplete, so we can’t read it. Try saving it again from the app that made it.',
  notpdf: 'This isn’t a real PDF: the file name ends in “.pdf”, but it’s another kind of file.',
  empty: 'This file is empty (0 bytes). Pick another one.',
  offline: 'To read PDFs, the page needs internet the very first time. Reconnect, then try again.',
  fail: 'This PDF couldn’t be shrunk (it may be too big for this device). Try the other method, or let us know.',
  lockedShort: 'Password-protected PDF: skipped.',
  failPages: 'This PDF couldn’t be read (too big for this device?).',
});
const loadLib = (path) => import(path).catch(() => { throw pdfFail('offline'); });
// Un PDF lu à la fois (pages en images) : c'est lourd en mémoire.
let pdfChain = Promise.resolve();
const oneAtATime = (fn) => { const r = pdfChain.then(fn); pdfChain = r.catch(() => {}); return r; };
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
  const load = loadLib;
  if (o.method === 'max') return (await load('./pdf-raster.js')).rasterPdf(file, { maxBytes: o.maxBytes, onProgress });
  if (useWorkers) return slimInWorker(file, o.maxBytes, onProgress);
  return (await load('./pdf-slim.js')).slimPdf(new Uint8Array(await file.arrayBuffer()), { maxBytes: o.maxBytes, onProgress });
}
const of = tr('sur', 'of'); // « 3 sur 10 », « 3 of 10 »
const progressText = (p) => (p.step === 'scan' ? `${tr('Lecture… page', 'Reading… page')} ${p.k} ${of} ${p.n}`
  : p.step === 'img' ? `Photo ${p.k} ${of} ${p.n}` : p.step === 'page' ? `Page ${p.k} ${of} ${p.n}` : tr('Finalisation…', 'Finishing…'))
  + (p.pass > 1 && p.step !== 'scan' ? ` · ${tr('essai', 'try')} ${p.pass}` : '');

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
function forget(it) { it.gen = -1; [it.beforeUrl, it.afterUrl, it.prevUrl, it.turnUrl].forEach((u) => u && URL.revokeObjectURL(u)); }
// Écran tactile (pas de survol) : la miniature de la page 1 est faite tout de suite, un PDF à la fois.
const noHover = () => isTouch || matchMedia('(hover:none)').matches;
function autoPreview(it) { if (noHover() && !it.prevUrl && !it.prevFail) oneAtATime(() => (items.includes(it) ? pdfPreview(it) : null)); }
// Aperçu d'un PDF : la page 1 seulement, rendue au premier survol, puis gardée (et montrée en miniature dans sa ligne).
function pdfPreview(it) {
  it.prev ||= loadLib('./pdf-raster.js').then((lib) => lib.firstPage(it.file, 640)).then((r) => {
    it.prevUrl = URL.createObjectURL(r.blob); it.prevPages = r.pages;
    if (items.includes(it)) renderItem(it);
    return it.prevUrl;
  }).catch(() => { it.prevFail = true; return null; }); // protégé ou illisible : on garde l'étiquette « PDF »
  return it.prev;
}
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
  const role = pdfRole();
  if (role === 'merge') return mergeItem(it);
  if (role === 'pages') return pagesItem(it);
  const myGen = it.gen, o = currentOpts();
  let raf = 0;
  const onProgress = (p) => {
    if (myGen !== it.gen) return;
    it.progress = progressText(p);
    raf ||= requestAnimationFrame(() => { raf = 0; const el = document.querySelector(`#f${it.id} .prog`); if (el) el.textContent = it.progress; });
  };
  try {
    if (!it.file.size) throw pdfFail('empty');
    // « Compression maximale » d'un PDF déjà sous la limite : on n'y touche pas (le texte resterait une image pour rien).
    const r = o.method === 'max' && it.file.size <= o.target ? { blob: it.file, pages: await pageCount(it.file) } : await shrinkPdf(it.file, o, onProgress);
    if (myGen !== it.gen) return;
    // Pas plus léger (ou à peine, moins de 1 %) : on garde le fichier d'origine.
    const same = r.blob === it.file || r.blob.size > it.file.size * 0.99;
    const size = same ? it.file.size : r.blob.size;
    it.out = { blob: same ? it.file : r.blob, type: 'application/pdf', pages: r.pages, images: r.images, same, method: o.method, target: o.target,
      reached: size <= o.target, under: it.file.size <= o.target };
    it.status = 'done';
    autoPreview(it);
  } catch (err) {
    if (myGen !== it.gen) return;
    it.status = 'err';
    it.errCode = err.code === 'encrypted' ? await whyEncrypted(it.file) : err.code || 'fail';
    if (myGen !== it.gen) return;
    it.error = PDF_ERRORS[it.errCode] || PDF_ERRORS.fail;
  }
  it.progress = '';
  renderItem(it); refreshTotals();
}
/** Nombre de pages (pdf.js), pour un PDF gardé tel quel. */
const pageCount = (file) => loadLib('./pdf-raster.js').then((lib) => lib.countPages(file));
// pdf-lib ne lit pas les PDF chiffrés. pdf.js dit s'il faut un mot de passe pour l'ouvrir (« locked »)
// ou s'il est seulement verrouillé contre les modifications (« restricted ») : celui-là s'ouvre et s'affiche normalement.
async function whyEncrypted(file) {
  try { return (await (await loadLib('./pdf-raster.js')).needsPassword(file)) ? 'locked' : 'restricted'; } catch { return 'locked'; }
}
// « Fusionner en un PDF » : on vérifie seulement que le PDF se lit, et on compte ses pages.
// PDF verrouillé contre les modifications (sans mot de passe à l'ouverture) : ses pages sont ajoutées en images.
async function mergeItem(it) {
  const myGen = it.gen;
  try {
    if (!it.file.size) throw pdfFail('empty');
    let pages, flat = null;
    try { pages = await (await loadLib('./pdf-merge.js')).countPages(it.file); }
    catch (err) {
      if (err.code !== 'encrypted' || (await whyEncrypted(it.file)) === 'locked') throw err.code === 'encrypted' ? pdfFail('locked') : err;
      const r = await oneAtATime(async () => (await loadLib('./pdf-raster.js')).rasterPdf(it.file, { maxBytes: Infinity }));
      flat = new File([r.blob], it.file.name, { type: 'application/pdf' }); pages = r.pages;
    }
    if (myGen !== it.gen) return;
    it.out = { blob: flat || it.file, type: 'application/pdf', pages, merge: true, flat: !!flat };
    it.status = 'done';
    autoPreview(it);
  } catch (err) {
    if (myGen !== it.gen) return;
    it.status = 'err';
    it.errCode = err.code || 'broken';
    it.error = err.code === 'locked' ? PDF_ERRORS.lockedShort : PDF_ERRORS[err.code] || PDF_ERRORS.broken;
  }
  renderItem(it); refreshTotals();
}
// « Changer le format » : chaque page devient une image au format choisi.
async function pagesItem(it) {
  const myGen = it.gen, o = currentOpts();
  try {
    if (!it.file.size) throw pdfFail('empty');
    const parts = await oneAtATime(async () => {
      if (myGen !== it.gen) return null;
      const lib = await loadLib('./pdf-raster.js');
      return lib.pdfPages(it.file, {
        encode: (c) => convertBitmap(c, o),
        onProgress: (p) => {
          if (myGen !== it.gen) return;
          it.progress = `Page ${p.k} ${of} ${p.n}`;
          const el = document.querySelector(`#f${it.id} .prog`); if (el) el.textContent = it.progress;
        },
      });
    });
    if (myGen !== it.gen || !parts) return;
    if (it.afterUrl) URL.revokeObjectURL(it.afterUrl);
    it.out = { parts, type: parts[0].type, pages: parts.length };
    it.afterUrl = URL.createObjectURL(parts[0].blob);
    it.status = 'done';
  } catch (err) {
    if (myGen !== it.gen) return;
    it.status = 'err';
    it.errCode = err.code || 'fail';
    it.error = err.code === 'locked' ? PDF_ERRORS.lockedShort : PDF_ERRORS[err.code] && err.code !== 'fail' ? PDF_ERRORS[err.code] : PDF_ERRORS.failPages;
  }
  it.progress = '';
  renderItem(it); refreshTotals();
}
const isJpeg = (f) => /^image\/(jpeg|jpg|pjpeg)$/.test(f.type) || (!f.type && /\.jpe?g$/i.test(f.name));
async function processItem(it) {
  const myGen = it.gen;
  it.status = 'run'; renderItem(it);
  if (it.pdf) return processPdf(it);
  try {
    if (!it.file.size) throw pdfFail('empty');
    const o = currentOpts(), slim = S.intent === 'mail';
    // « Photo trop lourde » : un JPG déjà sous la limite est gardé tel quel (seules ses infos cachées, dont le lieu, sont retirées).
    let kept = slim && isJpeg(it.file) && it.file.size <= o.target ? await cleanJpeg(it.file) : null;
    const src = await decodedSource(it);
    if (myGen !== it.gen) return;
    if (!it.beforeUrl) it.beforeUrl = URL.createObjectURL(src);
    if (it.rot || it.crop) kept = null; // photo tournée ou rognée : elle doit être réenregistrée
    let out;
    if (kept) out = { blob: kept, type: 'image/jpeg', kept: 'light' };
    else {
      out = await runConvert(src, { ...o, rot: it.rot || 0, crop: it.crop || null });
      // Pas plus léger que l'original : on garde l'original (un JPG s'ouvre partout), et on le dit.
      if (slim && !it.rot && !it.crop && out.blob.size >= it.file.size && isJpeg(it.file) && (kept = await cleanJpeg(it.file))) out = { blob: kept, type: 'image/jpeg', kept: 'heavy' };
    }
    if (myGen !== it.gen) return; // réglages changés entre-temps
    out.reached = !o.target || out.blob.size <= o.target;
    if (it.afterUrl) URL.revokeObjectURL(it.afterUrl);
    it.out = out; it.afterUrl = URL.createObjectURL(out.blob); it.status = 'done';
  } catch (err) {
    if (myGen !== it.gen) return;
    it.status = 'err';
    it.errCode = err.code === 'empty' ? 'empty' : /HEIC/.test(err.message || '') ? 'offline' : 'unreadable';
    it.error = err.code === 'empty' ? PDF_ERRORS.empty : it.errCode === 'offline'
      ? tr('Pour lire les photos iPhone, la page a besoin d’internet la toute première fois. Reconnecte-toi puis réessaie.', 'To read iPhone photos, the page needs internet the very first time. Reconnect, then try again.')
      : isHeic(it.file) ? tr('Cette photo iPhone (HEIC) n’a pas pu être lue : elle est peut-être abîmée. Essaie avec une photo JPG ou PNG.', 'This iPhone photo (HEIC) couldn’t be read: it may be damaged. Try a JPG or PNG photo.')
      : tr('Ce fichier n’est pas une image que ton navigateur sait lire (RAW, PSD, fichier abîmé…). Essaie avec une photo JPG, PNG ou HEIC.', 'This file isn’t an image your browser can read (RAW, PSD, damaged file…). Try a JPG, PNG or HEIC photo.');
  }
  renderItem(it); refreshTotals();
  if (selected === it) showCompare(it);
}

// Une même photo = même nom, même poids, même date de modification (peu importe le dossier).
const fileKey = (f) => `${f.name.toLowerCase()}|${f.size}|${f.lastModified}`;

/**
 * Ajoute des fichiers à la liste. opts.restored : liste reprise (« Reprendre ») ; opts.fresh : une ancienne liste vient
 * d'être remplacée (dépôt depuis l'accueil).
 */
async function addFiles(list, opts = {}) {
  // Des PDF déposés (sans image) alors que le choix actuel ne sait rien en faire : on passe tout seul sur « PDF trop lourd ».
  let switched = false;
  if (!opts.restored && !pdfRole() && list.some((x) => isPdf(x.file)) && !list.some((x) => isImage(x.file)) && !items.some((i) => !i.pdf && fits(i))) {
    const it = INTENTS.find((i) => i.id === 'pdfsmall');
    S.intent = it.id; S.size = it.size; S.manual = false; switched = true; changed();
  }
  const accepted = [];
  let images = 0, dupesOld = 0, dupesSame = 0, ignored = 0;
  const known = new Set(items.map((i) => fileKey(i.file))), seen = new Set();
  for (const { file, dir } of list) {
    const pdf = isPdf(file);
    if (!(pdf || isImage(file))) { ignored++; continue; }
    images++;
    const key = fileKey(file);
    if (known.has(key)) { dupesOld++; continue; } // déjà dans la liste
    if (seen.has(key)) { dupesSame++; continue; } // en double dans ce qu'on vient de déposer
    seen.add(key);
    const it = { id: ++seq, file, dir: dir || '', status: 'wait', gen: gen, taken: null, pdf };
    if (!fits(it)) it.status = 'off';
    items.push(it); accepted.push(it);
    if (!pdf) readTakenDate(file).then((d) => { it.taken = d; }).catch(() => {});
  }
  if (!images) {
    toast(ignored ? tr(`${plural(ignored, 'fichier')} ignoré${ignored > 1 ? 's' : ''} : pas une image ni un PDF.`, `${ignored} file${ignored > 1 ? 's' : ''} skipped: not an image or a PDF.`)
      : pdfMode() ? tr('Aucun PDF trouvé. Choisis des fichiers .pdf.', 'No PDF found. Pick .pdf files.') : tr('Aucune image trouvée. Essaie avec des photos (JPG, PNG, HEIC…).', 'No image found. Try with photos (JPG, PNG, HEIC…).'), 'err');
    return;
  }
  if (!accepted.length) {
    toast(dupesOld > 1 ? tr(`Ces ${dupesOld} fichiers sont déjà dans la liste. Rien de nouveau à ajouter.`, `These ${dupesOld} files are already in the list. Nothing new to add.`) : tr('Ce fichier est déjà dans la liste.', 'This file is already in the list.'), 'info');
    return;
  }
  unsaved = true;
  renderList();
  // des fichiers ajoutés : on passe sur l'appli (une liste reprise : c'est « Reprendre » qui ouvre l'appli)
  if (!opts.restored) setView(true);
  queue.push(...accepted.filter(fits)); pump();
  if (opts.restored) { if (!selected) select(accepted[0]); return; }
  // Le message : ce qui a été ajouté, puis ce qui a été laissé de côté (doublons, fichiers non pris en charge…)
  const extras = [];
  const s = (n) => (n > 1 ? 's' : '');
  if (dupesOld) extras.push(tr(`${dupesOld} étai${dupesOld > 1 ? 'ent' : 't'} déjà dans la liste`, `${dupesOld} ${dupesOld > 1 ? 'were' : 'was'} already in the list`));
  if (dupesSame) extras.push(tr(`${dupesSame} doublon${s(dupesSame)} ignoré${s(dupesSame)}`, `${dupesSame} duplicate${s(dupesSame)} skipped`));
  if (ignored) extras.push(tr(`${plural(ignored, 'fichier')} ignoré${s(ignored)} : pas une image ni un PDF`, `${ignored} file${s(ignored)} skipped: not an image or a PDF`));
  let main, kind = 'ok';
  // fichiers vides : ils restent dans la liste (marqués « Fichier vide ») mais ne sont pas comptés comme ajoutés
  const full = (i) => i.file.size > 0, empty = accepted.filter((i) => !full(i)).length;
  if (empty) extras.push(tr(`${plural(empty, 'fichier')} vide${s(empty)}`, `${empty} empty file${s(empty)}`));
  if (pdfMode()) {
    const n = accepted.filter((i) => fits(i) && full(i)).length, off = accepted.filter((i) => !fits(i)).length;
    main = n ? tr(`${n} PDF ajouté${s(n)}`, `${n} PDF${s(n)} added`) : tr('Aucun PDF ajouté', 'No PDF added');
    if (switched) extras.push(tr('on est passé sur « PDF trop lourd »', 'we switched to “PDF too big”'));
    if (off) extras.push(tr(`${off > 1 ? `${off} images mises` : '1 image mise'} de côté`, `${off > 1 ? `${off} images` : '1 image'} set aside`));
    if (switched || off) kind = 'info';
  } else {
    const imgs = accepted.filter((i) => fits(i) && !i.pdf && full(i)).length, pdfsIn = accepted.filter((i) => fits(i) && i.pdf && full(i)).length;
    const what = S.manual ? 'image' : 'photo';
    main = pdfsIn ? (imgs ? tr(`${imgs + pdfsIn} fichiers ajoutés`, `${imgs + pdfsIn} files added`) : tr(`${pdfsIn} PDF ajouté${s(pdfsIn)}`, `${pdfsIn} PDF${s(pdfsIn)} added`))
      : imgs ? tr(`${plural(imgs, what)} ajoutée${s(imgs)}`, `${imgs} ${what}${s(imgs)} added`) : tr('Rien d’ajouté', 'Nothing added');
    // Mode iPhone mais photos déjà lisibles partout : on les convertit quand même, et on le dit.
    const notHeic = S.intent === 'iphone' ? accepted.filter((i) => fits(i) && !i.pdf && !isHeic(i.file)).length : 0;
    if (notHeic && notHeic === imgs) extras.push(notHeic > 1 ? tr('ce ne sont pas des photos iPhone : elles s’ouvraient déjà partout, on les a juste passées en JPG', 'these aren’t iPhone photos: they already opened anywhere, we just turned them into JPG')
      : tr('ce n’est pas une photo iPhone : elle s’ouvrait déjà partout, on l’a juste passée en JPG', 'this isn’t an iPhone photo: it already opened anywhere, we just turned it into a JPG'));
    else if (notHeic) extras.push(notHeic > 1 ? tr(`${notHeic} n’étaient pas des photos iPhone : passées en JPG quand même`, `${notHeic} weren’t iPhone photos: turned into JPG anyway`) : tr('1 n’était pas une photo iPhone : passée en JPG quand même', '1 wasn’t an iPhone photo: turned into JPG anyway'));
    const offPdf = accepted.filter((i) => !fits(i)).length;
    if (offPdf) extras.push(tr(`${offPdf} PDF mis de côté`, `${offPdf} PDF${s(offPdf)} set aside`));
    if (notHeic || offPdf) kind = 'info';
  }
  if (dupesSame || ignored || empty) kind = 'info';
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  toast((opts.fresh ? tr('Nouvelle liste : ', 'New list: ') + main.charAt(0).toLowerCase() + main.slice(1) : main) + extras.map((e) => '. ' + cap(e)).join('') + '.', kind);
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

// ---------- Accueil / appli ----------
// Une seule page : l'accueil (schéma animé, questions…) ou l'appli (« #outil »), affichée dès qu'un cas est choisi
// ou que des fichiers sont ajoutés. Le bouton « Retour » du navigateur ramène à l'accueil, sans rien perdre.
let flux = null;
function setView(app, { replace = false, push = true } = {}) {
  const was = document.body.classList.contains('mode-app');
  document.body.classList.toggle('mode-app', app);
  flux?.visible(!app);
  void replace; void push; // plus de changement d'adresse : tout se passe sur l'accueil
  // outil ouvert : la page reste en haut (titre + outil juste dessous), sans descendre
  if (app && !was && scrollY > 0) scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  // retour à l'accueil (logo, bouton Retour) avec une liste en cours : le bandeau « Reprendre » la propose
  if (!app) showResume();
  else requestAnimationFrame(() => { centerCas(); casEdge(); });
}
/** Téléphone : la pastille du cas choisi est ramenée au milieu de la rangée (défilement horizontal seulement). */
function centerCas() {
  const row = document.querySelector('aside.cas'), b = row.querySelector('.cas-b[aria-checked="true"]');
  if (!b || row.scrollWidth <= row.clientWidth + 1) return;
  const r = row.getBoundingClientRect(), k = b.getBoundingClientRect();
  if (!r.width) return; // appli cachée (accueil)
  row.scrollTo({ left: row.scrollLeft + (k.left - r.left) - (r.width - k.width) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
/** Rangée des cas coupée sur téléphone : un fondu sur le bord droit montre qu'on peut la faire défiler (sauf tout au bout). */
function casEdge() {
  const row = document.querySelector('aside.cas');
  row.classList.toggle('fin', row.scrollLeft + row.clientWidth >= row.scrollWidth - 4);
}
/**
 * Fichiers déposés ou choisis depuis l'accueil : on repart d'une liste neuve. L'ancienne liste (en cours, ou gardée
 * d'une séance précédente et proposée par « Reprendre ») est remplacée. Retourne true s'il y en avait une.
 */
function startFresh() {
  const had = items.length > 0 || !!pendingSaved;
  items.forEach(forget);
  items.length = 0; queue.length = 0; selected = null; merged = null; gen++;
  $('#compare').hidden = true;
  pendingSaved = null;
  $('#restore').hidden = true; $('#resumeHome').hidden = true;
  return had;
}
// ---------- Accueil : on dépose d'abord, on choisit quoi faire ensuite ----------
let pendingHome = [], thumbUrls = [];
const onHome = () => !document.body.classList.contains('mode-app');
/** Fichiers reçus (choix, glisser-déposer, coller) : sur l'accueil on demande quoi en faire, dans l'appli on ajoute. */
function intake(list) {
  if (!onHome()) return addFiles(list);
  const ok = (list || []).filter((x) => x && x.file && x.file.size > 0 && (isImage(x.file) || isPdf(x.file)));
  if (!ok.length) return addFiles(list); // rien d'utilisable : l'appli affiche son message habituel
  pendingHome.push(...list.filter((x) => x && x.file)); // les fichiers non pris en charge suivent : le message les comptera
  askHome();
  return 'asked';
}
function askHome() {
  // comme l'appli : un fichier en double (même nom, poids et date) ou vide ne compte pas
  const keys = new Set();
  const files = pendingHome.map((x) => x.file).filter((f) => (isImage(f) || isPdf(f)) && f.size > 0 && !keys.has(fileKey(f)) && keys.add(fileKey(f))), n = files.length;
  const pdfs = files.filter(isPdf).length, heic = files.some(isHeic);
  const nom = pdfs === n ? (EN && n > 1 ? 'PDFs' : 'PDF') : pdfs ? tr('fichiers', 'files') : 'photo' + (n > 1 ? 's' : '');
  $('#askCount').textContent = `${n} ${nom}`;
  $('#askVerb').textContent = n > 1 ? ' ajoutés' : pdfs === n ? ' ajouté' : ' ajoutée';
  if (n > 1 && pdfs !== n && !pdfs) $('#askVerb').textContent = ' ajoutées';
  if (EN) $('#askVerb').textContent = ' added';
  // miniatures (6 au plus) ; HEIC et PDF : une étiquette, le navigateur ne sait pas toujours les afficher
  thumbUrls.forEach((u) => URL.revokeObjectURL(u)); thumbUrls = [];
  const nb = n > 6 ? 5 : 6; // 5 miniatures + « +N » au-delà de 6 : tout tient sur une ligne
  $('#askThumbs').innerHTML = files.slice(0, nb).map((f) => {
    if (isPdf(f)) return '<span>PDF</span>';
    if (isHeic(f)) return '<span>HEIC</span>';
    const u = URL.createObjectURL(f); thumbUrls.push(u);
    return `<span style="background-image:url('${u}')"></span>`;
  }).join('') + (n > 6 ? `<span class="plus">+${n - 5}</span>` : '');
  // les choix possibles, le plus probable en premier et mis en avant
  // que des PDF : alléger (1 PDF) ou fusionner (2 et plus), ou en faire des images ; PDF et photos : fusionner
  const ids = pdfs === n ? (n > 1 ? ['pdf', 'pdfsmall', 'other'] : ['pdfsmall', 'pdf', 'other'])
    : pdfs ? ['pdf', ...(heic ? ['iphone'] : []), 'mail', 'other']
    : [...(heic ? ['iphone'] : []), 'mail', 'pdf', ...(n === 2 ? ['recto'] : []), 'other', ...(heic ? [] : ['iphone'])];
  const conseil = pdfs === n ? (n > 1 ? 'pdf' : 'pdfsmall') : pdfs ? 'pdf' : heic ? 'iphone' : 'mail';
  $('#askList').innerHTML = ids.map((id) => {
    const it = INTENTS.find((i) => i.id === id);
    const small = id === 'other' && pdfs === n ? 'PDF → JPG, PNG' : id === 'pdf' && pdfs ? tr('+ alléger si tu veux', '+ shrink if you like') : it.small;
    return `<div role="listitem"><button type="button" data-ask="${id}" class="${id === conseil ? 'conseil' : ''}"><i aria-hidden="true"></i><span>${esc(it.side)}<small>${esc(small)}</small></span>${id === conseil ? `<em>${tr('conseillé', 'recommended')}</em>` : ''}</button></div>`;
  }).join('');
  $('#askList').querySelectorAll('[data-ask]').forEach((b) => { b.onclick = () => chooseHome(b.dataset.ask); });
  $('#homeAsk').hidden = false;
  flux.show(conseil); flux.ask(true);
  // à droite, les vraies photos remplacent l'exemple (HEIC et PDF : une étiquette)
  flux.preview(files.slice(0, 30).map((f) => {
    if (isPdf(f) || isHeic(f)) return { name: f.name, label: isPdf(f) ? 'PDF' : 'HEIC' };
    const u = URL.createObjectURL(f); thumbUrls.push(u);
    return { name: f.name, url: u };
  }));
  $('#fluxCentre').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
}
function closeAsk() { $('#homeAsk').hidden = true; flux.ask(false); flux.preview(null); thumbUrls.forEach((u) => URL.revokeObjectURL(u)); thumbUrls = []; }
function chooseHome(id) {
  const list = pendingHome.splice(0);
  closeAsk();
  // des PDF à « Changer le format » : on en fait des images (JPG si le format retenu était PDF)
  if (id === 'other' && list.filter((x) => isImage(x.file) || isPdf(x.file)).every((x) => isPdf(x.file)) && S.fmt === 'application/pdf') { S.fmt = 'image/jpeg'; if (S.intent === 'other') changed(); }
  // un dépôt depuis l'accueil commence toujours une liste neuve (sinon une fusion reprenait les anciens fichiers)
  const fresh = list.length ? startFresh() : false;
  openCase(id); setView(true);
  if (list.length) addFiles(list, { fresh });
}
function cancelHome() { pendingHome = []; closeAsk(); }
// Survol d'une miniature de la liste : la photo en grand, juste à côté
function initPeek() {
  const peek = document.createElement('div'); peek.className = 'peek'; peek.hidden = true;
  peek.innerHTML = '<img alt=""><small></small>'; document.body.appendChild(peek);
  const img = peek.querySelector('img'), cap = peek.querySelector('small');
  let over = null;
  $('#files').addEventListener('mouseover', async (e) => {
    const t = e.target.closest('.thumb'); if (!t) return;
    over = t;
    const it = t.dataset.pdf ? items.find((i) => i.id === +t.dataset.pdf) : null;
    let src = (t.tagName === 'IMG' ? t.src : t.querySelector('img')?.src) || (getComputedStyle(t).backgroundImage.match(/url\("?(.*?)"?\)/) || [])[1];
    if (it) {
      if (it.prevFail || it.status === 'err') return;
      src = it.prevUrl || await pdfPreview(it);
      if (!src || over !== t && !document.querySelector(`#f${it.id} .thumb:hover`)) return; // la souris est partie entre-temps
    }
    if (!src) return;
    img.src = src;
    img.style.transform = it?.rot && pdfRole() === 'merge' ? `rotate(${it.rot}deg)` : '';
    cap.textContent = it?.prevPages ? `1 / ${pagesTxt(it.prevPages)}` : '';
    cap.hidden = !cap.textContent;
    const r = (document.querySelector(`#f${it?.id} .thumb`) || t).getBoundingClientRect();
    peek.style.left = Math.min(innerWidth - 340, r.right + 12) + 'px';
    peek.style.top = Math.max(70, Math.min(innerHeight - 300, r.top - 110)) + 'px';
    peek.hidden = false;
  });
  $('#files').addEventListener('mouseout', (e) => { if (e.target.closest('.thumb')) { over = null; peek.hidden = true; } });
  addEventListener('scroll', () => (peek.hidden = true), { passive: true });
}
/** Plus aucune photo : on revient à l'accueil de départ (schéma animé), en haut de la page. */
function backHome() {
  setView(false);
  $('#resumeHome').hidden = true;
  scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function openCase(id) {
  const it = INTENTS.find((i) => i.id === id);
  flux?.chosen(id); // l'accueil montrera ce choix (« Ton choix ») au lieu de l'exemple
  if (it && S.intent !== id) { S.intent = it.id; S.size = it.size; S.manual = !!it.manual; changed(); }
}

// ---------- Rendu ----------
function renderIntents() {
  $('#intents').innerHTML = INTENTS.map((i) => `<button type="button" class="cas-b" role="radio" aria-checked="${S.intent === i.id}" data-intent="${i.id}"><i aria-hidden="true"></i><span>${esc(i.side)}<small>${esc(i.small)}</small></span></button>`).join('');
  const cur = INTENTS.find((i) => i.id === S.intent);
  $('#tool').dataset.intent = cur.id;
  $('#taskTitle').textContent = cur.title;
  $('#crumb').textContent = cur.crumb;
  const pdfIn = !!cur.pdfIn;
  renderSub();
  $('#sizeRow').hidden = !cur.sizeRow;
  const mergeCase = cur.id === 'pdf';
  $('#sizeLbl').textContent = mergeCase ? tr('Taille du PDF', 'PDF size') : pdfIn ? tr('Le PDF fera moins de', 'The PDF will be under')
    : S.manual ? tr('Chaque image fera moins de', 'Each image will be under') : tr('Chaque photo fera moins de', 'Each photo will be under');
  // Mode iPhone sur ordinateur : la fenêtre « Ouvrir » montre d'abord les photos iPhone (HEIC).
  // On peut toujours choisir « Tous les fichiers » en bas de la fenêtre. Sur téléphone, on ne filtre pas :
  // le sélecteur de l'iPhone convertit déjà ses photos, et un filtre strict griserait la galerie.
  const heicOnly = cur.id === 'iphone' && !isTouch;
  const both = cur.id === 'pdf' || cur.id === 'other'; // photos et PDF acceptés
  $('#pick').accept = pdfIn ? '.pdf,application/pdf' : heicOnly ? '.heic,.heif,image/heic,image/heif' : both ? 'image/*,.heic,.heif,.pdf,application/pdf' : 'image/*,.heic,.heif';
  const sizes = mergeCase ? MERGE_SIZES : pdfIn ? PDF_SIZES : SIZES, curSize = mergeCase ? S.mergeSize : S.size;
  $('#sizes').innerHTML = sizes.map((s) => `<button type="button" role="radio" aria-checked="${curSize === s.v}" data-size="${s.v}">${s.label}</button>`).join('');
  $('#sizeHint').textContent = pdfIn ? tr('Un site refuse ton PDF parce qu’il est « trop lourd » ? Choisis la limite qu’il indique.', 'A site rejects your PDF because it’s “too big”? Pick the limit it shows.')
    : tr('Un site refuse ta photo parce qu’elle est « trop lourde » ? Prends 1 Mo ou 500 Ko.', 'A site rejects your photo because it’s “too big”? Pick 1 MB or 500 KB.');
  $('#sizeHint').hidden = true; // moins de texte : les tailles parlent d'elles-mêmes
  // « Fusionner » : la méthode n'apparaît que si une taille est choisie
  const methods = pdfIn || (mergeCase && S.mergeSize > 0);
  $('#pdfMethod').hidden = !methods;
  $('#methods').innerHTML = METHODS.map((m) => `<button type="button" role="radio" aria-checked="${S.pdfMethod === m.id}" data-method="${m.id}">${esc(m.label)}</button>`).join('');
  const meth = METHODS.find((m) => m.id === S.pdfMethod);
  $('#methodHint').textContent = meth.hint;
  $('#methodHint').hidden = !methods || (mergeCase && meth.id !== 'max');
  $('#methodHint').classList.toggle('warn', meth.id === 'max');
  // « Changer le format » : le format en premier, la qualité et la taille dans « Réglages avancés »
  $('#fmtRow').hidden = !S.manual;
  $('#advBtn').hidden = !S.manual;
  $('#manual').hidden = !S.manual || $('#advBtn').getAttribute('aria-expanded') !== 'true';
  $('#fmtHint').hidden = !S.manual;
  $('#fmtHint').textContent = FMT_HINT[S.fmt] || '';
  document.querySelectorAll('[data-fmt]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.fmt === S.fmt)));
  $('#quality').value = S.quality; $('#qOut').textContent = pct(S.quality); $('#maxw').value = String(S.maxw);
  // PNG ne perd rien : le curseur de qualité n'y sert à rien.
  $('#qualWrap').hidden = S.fmt === 'image/png';
  refreshBg();
  $('#bg').value = S.bg;
  renderDrop();
  centerCas();
}
/** Phrase sous le titre. « Changer le format » : la consigne « puis ajoute tes images » disparaît quand elles sont là. */
function renderSub() {
  const cur = INTENTS.find((i) => i.id === S.intent);
  $('#taskSub').textContent = cur.pdfIn && S.pdfMethod === 'max' ? cur.subMax
    : cur.manual && items.length ? tr('Tu peux changer de format quand tu veux : tout se refait tout seul.', 'You can change the format any time: everything is redone by itself.') : cur.sub;
}
// Zone de dépôt : le texte suit le choix (photos ou PDF) et la liste (« Ajouter d'autres… »).
function renderDrop() {
  const cur = INTENTS.find((i) => i.id === S.intent), pdfIn = !!cur.pdfIn;
  const heicOnly = cur.id === 'iphone' && !isTouch, more = items.length > 0;
  const both = cur.id === 'pdf' || cur.id === 'other';
  const what = pdfIn ? tr('PDF', 'PDFs') : heicOnly ? tr('photos iPhone', 'iPhone photos') : both ? tr('fichiers', 'files') : 'photos';
  const touch = pdfIn ? tr('PDF', 'PDFs') : both ? tr('fichiers', 'files') : 'photos';
  $('#drop .desk strong').textContent = more ? tr(`Ajouter d’autres ${what}`, `Add more ${what}`) : tr(`Choisir mes ${what}`, `Choose ${what}`);
  $('#drop .touch strong').textContent = more ? tr(`Ajouter d’autres ${touch}`, `Add more ${touch}`) : tr(`Choisir mes ${touch}`, `Choose ${touch}`);
  $('#drop .desk .dz-sub').textContent = tr('ou glisse-les ici', 'or drop them here');
  // accord avec ce qui est affiché : « Elles » (photos), « Ils » (fichiers, PDF)
  $('#drop .touch small').textContent = touch === 'photos' ? tr('Elles ne quittent pas ton appareil', 'They never leave your device') : tr('Ils ne quittent pas ton appareil', 'They never leave your device');
}
// Le choix de couleur de fond n'apparaît que s'il sert à quelque chose (image transparente → JPG).
function refreshBg() {
  const hasAlpha = items.some((i) => fits(i) && i.out?.alpha);
  $('#bgWrap').hidden = !(hasAlpha && currentOpts().type === 'image/jpeg');
  // la carte des réglages disparaît quand ce choix n'a rien à régler (photos iPhone, un seul PDF)
  $('#reglages').hidden = ['#sizeRow', '#pdfMethod', '#fmtRow', '#bgWrap'].every((s) => $(s).hidden);
}

function renderList() { $('#files').innerHTML = items.map(itemHtml).join(''); refreshTotals(); persist(); }
function renderItem(it) {
  const li = document.getElementById('f' + it.id);
  if (!li) return renderList();
  // le bouton qui avait le clavier (Tourner, Rogner…) le garde après la mise à jour de la ligne
  const a = li.contains(document.activeElement) ? document.activeElement : null;
  const key = a && [...a.attributes].find((x) => x.name.startsWith('data-'))?.name;
  li.outerHTML = itemHtml(it);
  if (key) document.querySelector(`#f${it.id} [${key}]`)?.focus();
}
// Petites icônes des lignes (pas d'émoji)
const ICO = {
  cmp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4L3 8l4 4M3 8h13M17 12l4 4-4 4M21 16H8"/></svg>',
  dl: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  del: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
  ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  rot: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>',
  crop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14"/></svg>',
};
const pill = (cls, txt) => `<span class="etat ${cls}">${cls === 'ok' ? ICO.ok : ''}${esc(txt)}</span>`;
const delBtn = (it) => `<button type="button" class="ico del" data-del="${it.id}" aria-label="${tr('Retirer', 'Remove')} ${esc(it.file.name)}" title="${tr('Retirer', 'Remove')}">${ICO.del}</button>`;
const oneBtn = (it) => `<button type="button" class="ico" data-one="${it.id}" aria-label="${tr('Télécharger', 'Download')} ${esc(it.file.name)}" title="${tr('Télécharger', 'Download')}">${ICO.dl}</button>`;
const retryBtn = (it) => `<button type="button" class="ibtn" data-retry="${it.id}">${tr('Réessayer', 'Retry')}</button>`;
/** « Réessayer » seulement si ça peut marcher (hors ligne, manque de mémoire…), pas pour un fichier vide, abîmé ou protégé. */
const canRetry = (it) => ['offline', 'fail'].includes(it.errCode);
// PDF verrouillé contre les modifications : « Compression maximale » (pages en images) sait quand même l'alléger.
const maxBtn = (it) => `<button type="button" class="ibtn" data-max="${it.id}">${tr('Essayer « Compression maximale »', 'Try “Maximum compression”')}</button>`;
const textBtn = (it) => `<button type="button" class="ibtn" data-text="${it.id}">${tr('Essayer « Garder le texte »', 'Try “Keep the text”')}</button>`;
const errActs = (it) => (it.errCode === 'restricted' && S.pdfMethod !== 'max' ? maxBtn(it) : canRetry(it) ? retryBtn(it) : '');
const gainTxt = (a, b) => { const g = Math.round((1 - b / a) * 100); return g > 0 ? ` <em>−${pct(g)}</em>` : ''; };
/** Plus lourd qu'avant : dit honnêtement, sans la couleur de la réussite. */
const upTxt = (a, b) => { const g = Math.round((b / a - 1) * 100); return g > 0 ? ` <em class="up">+${pct(g)}</em>` : ''; };
function rowHtml(it, thumb, poids, etat, acts, why) {
  return `<li class="file s-${it.status}" id="f${it.id}">${thumb}
    <div class="meta"><b class="nm">${esc((it.dir ? it.dir + '/' : '') + it.file.name)}</b><span class="poids">${poids}</span></div>${etat}<span class="acts">${acts}</span>${why ? `<p class="why${it.status === 'err' ? ' bad' : ''}">${esc(why)}</p>` : ''}</li>`;
}
// Flèches pour ranger les pages du PDF final.
function moveBtns(it) {
  if (!mergeMode() || items.length < 2 || it.status === 'off') return '';
  const k = items.indexOf(it);
  return `<button type="button" class="ico mv" data-up="${it.id}" aria-label="${tr('Monter', 'Move up')}" title="${tr('Monter', 'Move up')}" ${k === 0 ? 'disabled' : ''}>${ICO.up}</button><button type="button" class="ico mv" data-down="${it.id}" aria-label="${tr('Descendre', 'Move down')}" title="${tr('Descendre', 'Move down')}" ${k === items.length - 1 ? 'disabled' : ''}>${ICO.down}</button>`;
}
const pagesTxt = (n) => plural(n, 'page');
// « Faire pivoter » : un quart de tour à chaque clic (une photo, ou toutes les pages d'un PDF à mettre en un seul PDF)
const rotBtn = (it) => `<button type="button" class="ico" data-rot="${it.id}" aria-label="${tr('Faire pivoter', 'Rotate')} ${esc(it.file.name)}" title="${tr('Faire pivoter', 'Rotate')}">${ICO.rot}<span class="ico-t">${tr('Tourner', 'Rotate')}</span></button>`;
// « Rogner » : ne garder qu'une partie de la photo. Une photo rognée garde son bouton coloré (repère discret).
const cropBtn = (it) => `<button type="button" class="ico${it.crop ? ' on' : ''}" data-crop="${it.id}" aria-label="${tr('Rogner', 'Crop')} ${esc(it.file.name)}${it.crop ? tr(' (déjà rognée)', ' (already cropped)') : ''}" title="${it.crop ? tr('Rogner (déjà rognée)', 'Crop (already cropped)') : tr('Rogner', 'Crop')}">${ICO.crop}<span class="ico-t">${tr('Rogner', 'Crop')}</span></button>`;
const rotStyle = (it) => (it.rot ? ` style="transform:rotate(${it.rot}deg)"` : '');
// fichier illisible : une icône neutre à la place de l'aperçu (celui du navigateur serait cassé)
const errThumb = '<span class="thumb err-thumb" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M9.5 13.5l5 5M14.5 13.5l-5 5"/></svg></span>';
// Ligne d'un PDF : à alléger, à fusionner ou à changer en images.
function pdfItemHtml(it) {
  let etat, acts = '', poids = `PDF · ${esc(fmtSize(it.file.size))}`, why = '';
  const role = pdfRole();
  if (it.status === 'done' && it.out.merge) {
    poids = `PDF · ${esc(fmtSize(it.file.size))} · ${pagesTxt(it.out.pages)}`;
    etat = pill('ok', tr('Prêt', 'Ready'));
    acts = rotBtn(it);
    if (it.out.flat) why = tr('Ce PDF est verrouillé contre les modifications : ses pages sont ajoutées en images (le texte ne sera plus sélectionnable).', 'This PDF is locked against changes: its pages are added as images (the text won’t be selectable).');
  } else if (it.status === 'done' && it.out.parts) {
    const n = it.out.parts.length;
    poids = `PDF · ${pagesTxt(n)} → <b>${plural(n, 'image')} ${esc(LABEL[it.out.type] || '')}</b> · ${esc(fmtSize(outSize(it)))}`;
    etat = pill('ok', tr('Prêt', 'Ready'));
    acts = oneBtn(it);
  } else if (it.status === 'done') {
    const o = it.out, lim = fmtLimit(o.target / MB);
    poids = o.same ? `PDF · ${esc(fmtSize(it.file.size))} · ${pagesTxt(o.pages)}`
      : `PDF <s>${esc(fmtSize(it.file.size))}</s> → <b>${esc(fmtSize(o.blob.size))}</b>${gainTxt(it.file.size, o.blob.size)} · ${pagesTxt(o.pages)}`;
    etat = o.same ? pill('off', o.under ? tr('Déjà assez léger', 'Already light enough') : tr('Impossible de l’alléger davantage', 'Can’t shrink it further'))
      : o.reached ? pill('ok', tr('Prêt', 'Ready')) : pill('warn', tr('Trop lourd', 'Too big'));
    acts = oneBtn(it);
    const notes = [];
    if (o.same && o.under) notes.push(tr(`Déjà sous ${lim} : on garde ton fichier tel quel.`, `Already under ${lim}: we kept your file as is.`));
    else if (o.same) notes.push(tr('On n’a pas réussi à le rendre plus léger : on garde ton fichier tel quel.', 'We couldn’t make it any lighter, so we kept your file as is.'));
    else if (o.method === 'text' && !o.images) notes.push(tr('Aucune photo qu’on sait alléger dans ce PDF : on a seulement fait le ménage (infos cachées, éléments inutiles).', 'No photos we can shrink in this PDF: we just cleaned it up (hidden info, unused parts).'));
    if (!o.reached) notes.push(tr(`Pas sous ${lim}${o.same ? '' : ' : voici la version la plus légère possible'}.`, `Not under ${lim}${o.same ? '' : ': here’s the lightest version possible'}.`));
    if (o.method === 'max' && !o.same) notes.push(tr('Le texte n’est plus sélectionnable : chaque page est devenue une image.', 'The text is no longer selectable: each page became an image.'));
    why = notes.join(' ');
    if (!o.reached && o.method === 'text') acts = maxBtn(it) + acts;
    else if (!o.reached && o.method === 'max') acts = textBtn(it) + acts; // la compression maximale n'a pas suffi : l'autre méthode peut faire mieux
  } else if (it.status === 'run') {
    poids = `PDF · ${esc(fmtSize(it.file.size))} · <span class="prog">${esc(it.progress || tr('Ouverture…', 'Opening…'))}</span><span class="bar" role="progressbar" aria-label="${tr('Compression en cours', 'Compressing')}"><i></i></span>`;
    etat = pill('en', tr('en cours', 'working'));
  } else if (it.status === 'err') { etat = pill('err', it.errCode === 'empty' ? tr('Fichier vide', 'Empty file') : tr('Pas possible', 'Not possible')); acts = errActs(it); why = it.error; }
  else if (it.status === 'off') { etat = pill('off', tr('Pas pour ce choix', 'Not for this option')); why = rectoMode() ? tr('C’est un PDF : ici, il faut 2 photos (le recto et le verso).', 'It’s a PDF: this option needs 2 photos (the front and the back).') : tr('C’est un PDF : choisis « PDF trop lourd » ou « Mettre en un seul PDF ».', 'It’s a PDF: choose “PDF too big” or “Combine into one PDF”.'); }
  else etat = pill('en', tr('en attente', 'waiting'));
  if (it.status === 'run' && role !== 'slim') poids = `PDF · ${esc(fmtSize(it.file.size))} · <span class="prog">${esc(it.progress || tr('Lecture…', 'Reading…'))}</span><span class="bar" role="progressbar" aria-label="${tr('Lecture en cours', 'Reading')}"><i></i></span>`;
  const thumb = it.status === 'err' ? errThumb
    : it.status === 'done' && it.out.parts && it.afterUrl ? `<img class="thumb" src="${it.afterUrl}" alt="" loading="lazy" data-pdf="${it.id}">`
    : it.prevUrl ? `<img class="thumb" src="${it.prevUrl}" alt="" data-pdf="${it.id}"${role === 'merge' ? rotStyle(it) : ''}>`
    : `<span class="thumb pdf-thumb" aria-hidden="true" data-pdf="${it.id}">PDF</span>`;
  return rowHtml(it, thumb, poids, etat, acts + moveBtns(it) + delBtn(it), why);
}
function itemHtml(it) {
  if (it.pdf) return pdfItemHtml(it);
  const o = currentOpts();
  const side = rectoMode() && fits(it) ? items.filter((i) => fits(i) && i.status !== 'err').indexOf(it) : -1;
  const tag = side === 0 ? `<b class="cote">${tr('Recto', 'Front')}</b> · ` : side === 1 ? `<b class="cote">${tr('Verso', 'Back')}</b> · ` : '';
  const from = `${tag}${esc(srcLabel(it.file))} · ${esc(fmtSize(it.file.size))}`;
  const pdf = o.out === 'application/pdf';
  let etat, acts = '', poids = from, why = '';
  if (it.status === 'done') {
    const a = it.file.size, b = it.out.blob.size, lighter = b < a, slim = S.intent === 'mail';
    const lim = o.target ? fmtLimit(o.target / MB) : '';
    poids = `${tag}<s>${esc(fmtSize(a))}</s> → <b${lighter ? '' : ' class="up"'}>${esc(fmtSize(b))}</b>${lighter ? gainTxt(a, b) : upTxt(a, b)}`;
    if (it.out.kept) {
      // « Photo trop lourde » : JPG gardé tel quel (déjà assez léger, ou impossible à alléger)
      poids = `${esc(srcLabel(it.file))} · <b>${esc(fmtSize(b))}</b>`;
      etat = it.out.reached ? pill('ok', tr('Prête', 'Ready')) : pill('warn', tr('Trop lourde', 'Too big'));
      why = it.out.kept === 'light' ? tr('Déjà assez légère, gardée telle quelle.', 'Already light enough, kept as is.')
        : tr('Impossible de l’alléger davantage : on garde ta photo telle quelle.', 'Can’t shrink it further: we kept your photo as is.');
    } else if (!it.out.reached && slim && !lighter && a <= o.target) {
      // l'original était sous la limite, mais en JPG il la dépasse
      etat = pill('off', tr('Plus lourde', 'Bigger'));
      why = tr(`En JPG, elle dépasse ${lim} alors que l’original était dessous (c’est souvent le cas des images avec transparence ou très simples).`, `As a JPG, it goes over ${lim} while the original was under (often the case for images with transparency or very simple ones).`);
    } else if (!it.out.reached) {
      etat = pill('warn', tr('Trop lourde', 'Too big'));
      why = tr(`Pas sous ${lim} : choisis une limite plus haute, ou recadre la photo.`, `Not under ${lim}: pick a higher limit, or crop the photo.`);
    } else if (slim && !lighter) {
      // « Photo trop lourde » : un peu plus lourde que l'original, mais toujours sous la limite : c'est bon
      etat = pill('ok', tr('Prête', 'Ready'));
      why = it.crop ? tr(`Rognée et réenregistrée, toujours sous ${lim}.`, `Cropped and saved again, still under ${lim}.`)
        : it.rot ? tr(`Réenregistrée pour la tourner, toujours sous ${lim}.`, `Saved again to rotate it, still under ${lim}.`)
        : tr(`Passée en JPG, toujours sous ${lim}.`, `Turned into a JPG, still under ${lim}.`);
    } else {
      etat = pill('ok', tr('Prête', 'Ready'));
      const expected = o.maxW && it.out.srcW > o.maxW ? o.maxW : it.out.srcW;
      if (it.out.srcW && it.out.w < expected - 1) why = tr(`Image réduite à ${it.out.w} px de large pour peser moins de ${lim}.`, `Image reduced to ${it.out.w} px wide to stay under ${lim}.`);
      else if (it.out.srcW && it.out.w < it.out.srcW - 1) why = tr('Taille réduite pour l’écran, sans perte visible.', 'Size reduced for screens, no visible loss.');
      if (!lighter && it.out.type === 'image/png') why = (why ? why + ' ' : '') + tr('En PNG, rien n’est perdu : c’est pour ça qu’elle pèse plus.', 'As a PNG nothing is lost: that’s why it’s bigger.');
      else if (!lighter) why = (why ? why + ' ' : '') + tr('Ce format est un peu plus lourd que l’original, c’est normal pour une image déjà très compressée.', 'This format is a bit bigger than the original. That’s normal for an image that was already well compressed.');
    }
    acts = `${rotBtn(it)}${cropBtn(it)}<button type="button" class="ico" data-cmp="${it.id}" aria-label="${EN ? `Compare ${esc(it.file.name)} before and after` : `Comparer ${esc(it.file.name)} avant et après`}" title="${tr('Comparer', 'Compare')}">${ICO.cmp}<span class="ico-t">${tr('Comparer', 'Compare')}</span></button>${pdf ? '' : oneBtn(it)}`;
    if (/gif/.test(it.file.type)) why = (why ? why + ' ' : '') + tr('Les GIF animés deviennent une image fixe.', 'Animated GIFs become a still image.');
  } else if (it.status === 'run') { poids = `${from} · ${EN ? (S.intent === 'mail' ? 'shrinking' : 'preparing') : `on ${S.intent === 'mail' ? 'l’allège' : 'la prépare'}`}…<span class="bar" role="progressbar" aria-label="${tr('Conversion en cours', 'Converting')}"><i></i></span>`; etat = pill('en', tr('en cours', 'working')); }
  else if (it.status === 'err') { etat = pill('err', it.errCode === 'empty' ? tr('Fichier vide', 'Empty file') : tr('Pas lisible', 'Can’t read')); acts = canRetry(it) ? retryBtn(it) : ''; why = it.error; }
  else if (it.status === 'off') { etat = pill('off', tr('Pas pour ce choix', 'Not for this option')); why = tr('C’est une image : choisis « Photo trop lourde » ou « Mettre en un seul PDF ».', 'It’s an image: choose “Photo too big” or “Combine into one PDF”.'); }
  else etat = pill('en', tr('en attente', 'waiting'));
  acts += moveBtns(it);
  const thumb = it.afterUrl || (isHeic(it.file) ? '' : (it.beforeUrl || ''));
  return rowHtml(it, it.status === 'err' ? errThumb : thumb ? `<img class="thumb" src="${thumb}" alt="" loading="lazy">` : '<span class="thumb"></span>', poids, etat, acts + delBtn(it), why);
}
// ---------- PDF final de « Fusionner » : fabriqué (et allégé si une taille est choisie) dès que tout est prêt ----------
let merged = null; // { key, blob, pages, reached, progress }
const cropKey = (i) => (i.crop ? [i.crop.x, i.crop.y, i.crop.w, i.crop.h].join(',') : '');
const mergeKey = (done) => [gen, S.intent, S.intent === 'pdf' ? S.mergeSize : 0, S.pdfMethod, ...done.map((i) => `${i.id}:${i.rot || 0}:${cropKey(i)}`)].join('|');
async function buildMerged(done, onStep = () => {}) {
  if (rectoMode()) return { blob: await buildRectoPdf(done.map((i) => ({ jpeg: i.out.blob, w: i.out.w, h: i.out.h }))), pages: 1 };
  if (!done.some((i) => i.pdf)) return { blob: await buildPdf(done.map((i) => ({ jpeg: i.out.blob, w: i.out.w, h: i.out.h }))), pages: done.length };
  return (await loadLib('./pdf-merge.js')).mergePdf(done.map((i) => (i.pdf ? { pdf: i.out.blob, rot: i.rot || 0 } : { jpeg: i.out.blob, w: i.out.w, h: i.out.h })),
    (k, tot) => onStep(`${tr('Création…', 'Creating…')} ${k} ${of} ${tot}`));
}
function scheduleMerge(done) {
  const key = mergeKey(done);
  if (merged?.key === key) return;
  const job = merged = { key, progress: tr('Création…', 'Creating…') };
  const step = (txt) => { if (merged !== job) return; job.progress = txt; refreshTotals(); };
  (async () => {
    const r = await buildMerged(done, step);
    const limit = S.intent === 'pdf' ? S.mergeSize * MB : 0;
    let blob = r.blob, reached;
    if (limit && blob.size > limit) {
      // même moteur que « PDF trop lourd » (Garder le texte ou Compression maximale)
      try {
        const c = await shrinkPdf(new File([blob], 'fusion.pdf', { type: 'application/pdf' }), { method: S.pdfMethod, maxBytes: aim(limit) }, (p) => step(progressText(p)));
        if (c.blob.size < blob.size) blob = c.blob;
      } catch { /* on garde le PDF non allégé */ }
      reached = blob.size <= limit;
    }
    if (merged !== job) return;
    Object.assign(job, { blob, pages: r.pages, reached, formLost: !!r.formLost, progress: '' });
    refreshTotals();
  })().catch(() => { if (merged === job) { merged = null; toast(tr('Le PDF n’a pas pu être créé. Réessaie.', 'The PDF couldn’t be created. Try again.'), 'err'); } });
}

/**
 * Carte « Résultat » (hors fusion) : le pourcentage et la petite phrase à côté, toujours d'accord entre eux.
 * Plus léger → « −40 % · 2 Mo gagnés » ; rien gagné → « 0 % » et pourquoi ; plus lourd → « +12 % » et une raison neutre.
 */
function resultText(done, before, after, gain) {
  const n = done.length, pin = pdfMode();
  const allPdf = done.length && done.every((i) => i.pdf && !i.out.parts);
  const notUnder = done.filter((i) => i.out.reached === false).length;
  const lim = currentOpts().target ? fmtLimit(currentOpts().target / MB) : '';
  const miss = notUnder && lim ? ` · ${tr('pas sous', 'not under')} ${lim}` : '';
  // accords : « légères » (photos, images), « léger / légers » (PDF)
  const light = allPdf ? tr(n > 1 ? 'déjà assez légers' : 'déjà assez léger', 'already light enough') : tr(n > 1 ? 'déjà assez légères' : 'déjà assez légère', 'already light enough');
  if (after < before) {
    const allKept = done.every((i) => i.out.kept === 'light' || (i.out.same && i.out.under));
    return { gain: `−${gain >= 1 ? pct(gain) : pct('<1')}`, saved: (allKept ? light : tr(`${fmtSize(before - after)} gagnés`, `${fmtSize(before - after)} saved`)) + miss };
  }
  if (after === before) {
    if (pin || allPdf) return { gain: pct(0), saved: done.every((i) => i.out.under) ? light : tr('Impossible d’alléger davantage', 'Can’t shrink any further') };
    return { gain: pct(0), saved: done.every((i) => i.out.kept === 'light') ? light : tr('même poids', 'same size') };
  }
  // plus lourd qu'avant : jamais « déjà très légères », une raison qui va avec le format
  const up = `+${pct(Math.max(1, -gain))}`;
  const fmt = currentOpts().type;
  let why;
  if (S.manual) why = fmt === 'image/png' ? tr('PNG : plus lourd, mais sans perte', 'PNG: bigger, but lossless')
    : fmt === 'image/jpeg' ? tr('JPG : plus lourd, mais s’ouvre partout', 'JPG: bigger, but opens anywhere')
    : tr(`${LABEL[fmt] || ''} : plus lourd que l’original`, `${LABEL[fmt] || ''}: bigger than the original`);
  else if (S.intent === 'mail') why = notUnder ? '' : tr(`plus lourd, mais sous ${lim}`, `bigger, but under ${lim}`);
  else if (S.intent === 'iphone') why = tr('en JPG : s’ouvre partout', 'as JPG: opens anywhere');
  else why = tr('plus lourd que l’original', 'bigger than the original');
  return { gain: up, saved: why + (why ? miss : miss.replace(/^ · /, '')) };
}

let busy = false; // téléchargement en cours : le bouton garde son texte d'avancement
/**
 * Partage de fichiers (téléphones, certains navigateurs) : le bouton « Partager » n'existe que si l'appareil sait
 * partager CES fichiers (leur vrai type et leur nombre : un PDF, des PNG…), vérifié au moment de l'afficher.
 */
function shareOK(eff, done) {
  try {
    if (!navigator.canShare || !done.length) return false;
    const files = eff === 'pdf' ? [new File(['x'], 'x.pdf', { type: 'application/pdf' })]
      : done.flatMap((i) => (i.out.parts || [i.out.blob]).map((b, k) => new File(['x'], `x${k}.${EXT[b.type] || 'bin'}`, { type: b.type || 'application/octet-stream' })));
    return navigator.canShare({ files });
  } catch { return false; }
}
let dlCardSeen = false; // la carte « Télécharger » est à l'écran : pas besoin de la barre collante
function refreshTotals() {
  const done = doneItems();
  const todo = items.filter((i) => fits(i) && i.status !== 'err').length;
  const all = items.filter(fits).length;
  const before = done.reduce((s, i) => s + i.file.size, 0), after = done.reduce((s, i) => s + outSize(i), 0);
  const pin = pdfMode(), merge = mergeMode();
  // liste
  const pdfs = items.filter((i) => i.pdf).length;
  $('#listHead').hidden = !items.length;
  $('#app').classList.toggle('vide', !items.length); // pas encore de photo : la colonne Résultat / Télécharger est masquée sur téléphone
  $('#listCount').textContent = pdfs === items.length ? `${items.length} PDF${EN && items.length > 1 ? 's' : ''}` : pdfs ? `${items.length} ${tr('fichiers', 'files')}` : `${items.length} ${S.manual ? 'image' : 'photo'}${items.length > 1 ? 's' : ''}`;
  $('#clearAll').hidden = !items.length;
  // carte « Résultat »
  const gain = before ? Math.round((1 - after / before) * 100) : 0;
  // fusion : le nombre de pages et le poids réel du PDF final (fabriqué dès que tout est prêt)
  const pages = rectoMode() ? 1 : done.reduce((s, i) => s + (i.pdf ? i.out.pages : 1), 0); // recto / verso : une seule page
  // « Fusionner » avec un seul fichier utilisable (les fichiers illisibles ne comptent pas) : rien à fusionner,
  // on propose plutôt d'ajouter un 2e fichier (ou d'alléger ce PDF)
  const lone = S.intent === 'pdf' && todo === 1;
  // recto / verso : il faut exactement 2 photos utilisables
  const need = rectoMode() && todo !== 2;
  const ready = done.length && done.length === todo && !lone && !need;
  $('#rectoNeed').hidden = !need || !items.length;
  $('#rectoNeed').textContent = todo < 2 ? tr('Il faut 2 photos : le recto, puis le verso.', 'You need 2 photos: the front, then the back.')
    : tr(`Garde seulement 2 photos : le recto et le verso (il y en a ${todo}).`, `Keep only 2 photos: the front and the back (there are ${todo}).`);
  if (merge && ready) scheduleMerge(done);
  $('#mergeNeed').hidden = !lone;
  $('#justSlim').hidden = !(lone && items.some((i) => i.pdf && fits(i) && i.status !== 'err'));
  // PDF dans la liste : « fichier » plutôt que « photo »
  const anyPdf = pin || pdfs > 0;
  $('#gpsNote').textContent = pin || (pdfs && pdfs === items.length) ? tr('Les infos cachées sont effacées', 'Hidden info is removed') : tr('Le lieu de la photo est effacé', 'The photo’s location is removed');
  $('#proofTitle').textContent = anyPdf ? tr('0 fichier envoyé sur internet', '0 files uploaded') : tr('0 photo envoyée sur internet', '0 photos uploaded');
  const m = merge && merged?.key === mergeKey(done) ? merged : null;
  const final = m?.blob ? m.blob.size : after;
  // PDF final pas sous la limite choisie (on propose « Compression maximale »), ou formulaire pas recopié : on le dit
  const warns = [];
  if (m?.blob && m.reached === false) warns.push(`${tr('Pas sous', 'Not under')} ${fmtLimit(S.mergeSize)}.`);
  if (m?.formLost) warns.push(tr('Les cases à remplir d’un des PDF ne seront plus modifiables.', 'The fill-in boxes of one of the PDFs won’t be editable anymore.'));
  $('#dlWarn').hidden = !warns.length;
  $('#dlWarnTxt').textContent = warns.join(' ');
  $('#dlWarnMax').hidden = !(m?.reached === false && S.pdfMethod !== 'max');
  const res = resultText(done, before, after, gain);
  $('#resGain').textContent = !done.length || lone || need ? '—' : merge ? pagesTxt(m?.pages || pages) : res.gain;
  $('#resSaved').textContent = !done.length || lone || need ? '' : merge ? (m?.blob ? fmtSize(final) + (m.reached === false ? ` · ${tr('pas sous', 'not under')} ${fmtLimit(S.mergeSize)}` : '') : ready ? (m?.progress || tr('Création…', 'Creating…')) : '')
    : res.saved;
  $('#resBar').style.width = done.length && !lone && !need ? Math.max(2, Math.min(100, (final / before) * 100)) + '%' : '0';
  $('#resBefore').textContent = done.length && !lone && !need ? fmtSize(before) : '—';
  $('#resAfter').textContent = done.length && !lone && !need && (!merge || m?.blob) ? fmtSize(final) : '—';
  $('#resReadyLbl').textContent = pin || (pdfs && pdfs === items.length) ? tr('PDF prêts', 'PDFs ready') : pdfs ? tr('Fichiers prêts', 'Files ready') : tr('Photos prêtes', 'Photos ready');
  $('#resReady').textContent = all ? `${done.length} ${of} ${all}` : '—';
  // bouton « Tout télécharger » (et ses options, juste au-dessus)
  if (!busy) {
    const btn = $('#dlGo');
    btn.disabled = !done.length || done.length !== todo || lone || need || (merge && !m?.blob);
    const eff = renderDialog();
    $('#dlBar').hidden = btn.disabled || dlCardSeen;
    $('#dlShare').hidden = btn.disabled || !shareOK(eff, done);
    document.body.classList.toggle('has-dlbar', !$('#dlBar').hidden);
    // recto / verso sans exactement 2 photos : un texte neutre (pas d'avancement ni de poids périmé)
    if (need) btn.textContent = tr('Télécharger le PDF', 'Download the PDF');
    else if (lone) btn.textContent = tr('Tout télécharger', 'Download all');
    else if (merge && ready && !m?.blob) btn.textContent = m?.progress || tr('Création du PDF…', 'Creating the PDF…');
    else if (done.length < todo) btn.textContent = EN ? `${pin ? 'Compressing' : 'Converting'}… ${done.length} of ${todo}` : `${pin ? 'Compression' : 'Conversion'} en cours… ${done.length} sur ${todo}`;
    else if (!done.length) btn.textContent = tr('Tout télécharger', 'Download all');
  }
  renderDrop();
  renderSub();
  refreshBg();
}

// ---------- Comparaison avant / après ----------
let selected = null;
function select(it) { selected = it; showCompare(it); }
function showCompare(it) {
  if (!it || it.pdf || it.status !== 'done') return;
  $('#compare').hidden = false;
  $('#cmpBefore').src = it.beforeUrl; $('#cmpAfter').src = it.afterUrl;
  turnBefore(it);
  $('#cmpName').textContent = it.file.name;
  $('#cmpL').textContent = `${tr('Avant', 'Before')} · ${srcLabel(it.file)} ${fmtSize(it.file.size)}`;
  $('#cmpR').textContent = `${tr('Après', 'After')} · ${LABEL[it.out.type] || ''} ${fmtSize(it.out.blob.size)}`;
}
/**
 * « Avant » d'une photo tournée ou rognée : une vraie copie de l'original, tournée puis rognée comme le résultat
 * (même cadrage, aussi en « Taille réelle »). Même calcul du rectangle que la conversion (cropRect).
 */
async function turnBefore(it) {
  const im = $('#cmpBefore'), rot = it.rot || 0, crop = it.crop || null, key = `${rot}|${cropKey(it)}`;
  im.style.transform = '';
  if (!rot && !crop) { im.src = it.beforeUrl; return; }
  if (it.turnUrl && it.turnKey === key) { im.src = it.turnUrl; return; }
  try {
    // image chargée comme une <img> (la CSP interdit fetch() sur une adresse blob:) ; l'orientation EXIF est déjà appliquée
    const src = await loadImg(it.beforeUrl);
    const w = src.naturalWidth, h = src.naturalHeight, side = rot % 180 !== 0;
    const W = side ? h : w, H = side ? w : h;
    const [sx, sy, sw, sh] = crop ? cropRect(W, H, crop) : [0, 0, W, H];
    const c = document.createElement('canvas');
    c.width = sw; c.height = sh;
    const g = c.getContext('2d');
    g.translate(W / 2 - sx, H / 2 - sy); g.rotate((rot * Math.PI) / 180); g.drawImage(src, -w / 2, -h / 2);
    const png = /png|gif|webp/i.test(it.file.type);
    const blob = await new Promise((r) => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.92));
    if (!blob) return;
    if (it.turnUrl) URL.revokeObjectURL(it.turnUrl);
    it.turnUrl = URL.createObjectURL(blob); it.turnKey = key;
    if (selected === it && `${it.rot || 0}|${cropKey(it)}` === key) im.src = it.turnUrl; // pas de mélange si on a changé de photo entre-temps
  } catch { im.src = it.beforeUrl; }
}
function setSplit(v) { $('#cmpAfterWrap').style.clipPath = `inset(0 0 0 ${v}%)`; $('#cmpBar').style.left = v + '%'; }

// ---------- Noms de fichiers ----------
function finalNames(list, preset = S.preset) {
  const used = new Set();
  return list.map((it, i) => {
    if (it.pdf && !it.out?.parts) {
      // Même nom + « -compressé » (ou le nom d'origine si le fichier est gardé tel quel).
      const dir = S.keepDirs && it.dir ? it.dir + '/' : '';
      const base = it.out?.same ? stem(it.file.name) : `${stem(it.file.name)}${tr('-compressé', '-compressed')}`;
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
    else base = `${slug(S.album || tr('Mes images', 'My images'))}_${String(i + 1).padStart(3, '0')}`;
    const dir = S.keepDirs && it.dir ? it.dir + '/' : '';
    const one = (b) => {
      let name = `${dir}${b}.${e}`;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = `${dir}${b}_${n}.${e}`;
      used.add(name.toLowerCase());
      return name;
    };
    // un PDF changé en images : « document-page-1.jpg », « document-page-2.jpg »…
    if (it.out?.parts) return it.out.parts.map((_, k) => one(`${base}-page-${k + 1}`));
    return one(base);
  });
}
/** Fichiers à télécharger, dans l'ordre : [{ name, blob, date }] (un PDF changé en images en donne un par page). */
async function outFiles(list) {
  const names = finalNames(list), out = [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i], date = new Date(it.file.lastModified);
    if (it.out.parts) it.out.parts.forEach((p, k) => out.push({ name: names[i][k], blob: p.blob, date }));
    else out.push({ name: names[i], blob: await finalBlob(it), date });
  }
  return out;
}

// Carte « Télécharger » (à droite) : 2 ou 3 choix, un seul bouton. Le renommage est caché (facultatif).
let how = null;
const doneItems = () => items.filter((i) => i.status === 'done' && fits(i));
const today = () => dateForName(null, Date.now()).slice(0, 10);
const zipName = () => (pdfMode() ? tr('mes_pdf_', 'my_pdfs_') + today() : S.preset === 'num' && S.album.trim() ? slug(S.album) : tr('mes_images_', 'my_images_') + today()) + '.zip';
function renderDialog() {
  const done = doneItems();
  const n = done.length;
  const pdf = currentOpts().out === 'application/pdf';
  const after = done.reduce((s, i) => s + outSize(i), 0);
  const files = outCount(done); // un PDF changé en images : une image par page
  const many = files > 1;
  if (!how) how = isTouch ? 'each' : 'zip'; // sur téléphone, un ZIP est difficile à ouvrir
  const eff = pdf ? 'pdf' : (!many && how === 'zip' ? 'each' : how);

  const pin = pdfMode();
  // options de téléchargement (colonne de droite) : ZIP / chaque fichier à part, ou un seul PDF
  $('#howBlock').hidden = !pdf && !many;
  $('#howZip').hidden = pdf || !many;
  $('#howEach').hidden = pdf;
  $('#howPdf').hidden = !pdf;
  $('#eachHint').textContent = many ? tr(`${files} fichiers séparés`, `${files} separate files`) : tr('Dans « Téléchargements »', 'In “Downloads”');
  $('#howEach b').textContent = pin ? tr('Chaque PDF à part', 'Each PDF separately') : tr('Chaque image à part', 'Each image separately');
  $('#howZip small').textContent = tr('Un seul fichier, pratique à envoyer', 'One file, easy to send'); void pin;
  document.querySelectorAll('.pick').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.how === eff)));

  $('#nameMore').hidden = pdf || pin || !n;
  const first = done.slice(0, 1);
  $('#presets').innerHTML = PRESETS.map((p) => {
    const ex = first.length ? [].concat(finalNames(first, p.id)[0])[0].split('/').pop() : '';
    return `<button type="button" class="name-opt" role="radio" aria-checked="${S.preset === p.id}" data-preset="${p.id}"><span class="dot" aria-hidden="true"></span><span><b>${esc(p.label)}</b><small>${tr('Ex :', 'e.g.')} ${esc(ex)}</small></span></button>`;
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
  const mergedSize = merged?.blob && merged.key === mergeKey(done) ? merged.blob.size : after;
  // libellé explicite : ce qu'on télécharge, combien, et sous quelle forme
  const noun = pin ? 'PDF' : S.manual || done.some((i) => i.pdf) ? 'image' : 'photo';
  const nounN = (k) => (noun === 'PDF' ? (EN && k > 1 ? 'PDFs' : 'PDF') : `${noun}${k > 1 ? 's' : ''}`);
  const size = eff === 'pdf' ? mergedSize : after;
  if (!go.disabled) {
    // le libellé peut passer sur 2 lignes (colonne étroite) ; le poids va sur une petite ligne à part
    const label = EN ? (eff === 'pdf' ? 'Download the PDF'
      : eff === 'zip' ? `Download the ${files} ${nounN(files)} (in a ZIP)`
      : many ? `Download the ${files} ${nounN(files)}` : `Download the ${nounN(1)}`)
      : (eff === 'pdf' ? 'Télécharger le PDF'
      : eff === 'zip' ? `Télécharger les ${files} ${nounN(files)} (dans un ZIP)`
      : many ? `Télécharger les ${files} ${nounN(files)}` : `Télécharger ${noun === 'PDF' ? 'le PDF' : `la ${noun}`}`);
    go.innerHTML = `<span>${esc(label)}</span>${eff === 'each' && many ? '' : `<small class="dl-sz">${esc(fmtSize(size))}</small>`}`;
  }
  // barre collante en bas de l'écran (téléphone) : le même bouton, toujours à portée de pouce
  $('#dlBarGo').textContent = `${tr('Télécharger', 'Download')} · ${fmtSize(size)}`;
  return eff;
}
/** « Où est mon fichier ? » : une ligne courte, selon l'appareil, affichée après un téléchargement. */
function whereLine() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (APP) return tr('Dans ton dossier Téléchargements (il s’ouvre tout seul).', 'In your Downloads folder (it opens by itself).');
  if (ios) return tr('Où est ton fichier ? App Fichiers › Téléchargements.', 'Where’s your file? Files app › Downloads.');
  if (/Android/.test(ua)) return tr('Où est ton fichier ? App Fichiers › Téléchargements.', 'Where’s your file? Files app › Downloads.');
  return tr('Où est ton fichier ? Dans ton dossier Téléchargements.', 'Where’s your file? In your Downloads folder.');
}

/** Nom du PDF final : « recto-verso_… », « documents-fusionnes_… » ou « mon_document_… ». */
const pdfName = (done) => (rectoMode() ? tr('recto-verso_', 'front-back_') : done.some((i) => i.pdf) ? tr('documents-fusionnes_', 'merged-documents_') : tr('mon_document_', 'my_document_')) + today() + '.pdf';
async function finalBlob(it) {
  return !it.pdf && S.keepDate && it.taken ? withTakenDate(it.out.blob, it.taken) : it.out.blob;
}
// Navigateur : un lien de téléchargement. App Windows : l'app écrit le fichier dans « Téléchargements » et renvoie son chemin.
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
    }
    else if (t.dataset.fmt) { S.fmt = t.dataset.fmt; changed(); }
    else if (t.dataset.up || t.dataset.down) {
      const k = items.findIndex((i) => i.id === +(t.dataset.up || t.dataset.down));
      const j = t.dataset.up ? k - 1 : k + 1;
      if (j >= 0 && j < items.length) { [items[k], items[j]] = [items[j], items[k]]; renderList(); const sel = t.dataset.up ? `[data-up="${t.dataset.up}"]` : `[data-down="${t.dataset.down}"]`; (document.querySelector(sel + ':not(:disabled)') || document.querySelector(`#f${items[j].id} .del`))?.focus(); }
    }
    else if (t.dataset.size !== undefined && S.intent === 'pdf') { S.mergeSize = +t.dataset.size; saveSettings(); renderIntents(); refreshTotals(); }
    else if (t.dataset.size !== undefined) { S.size = +t.dataset.size; changed(); }
    else if (t.dataset.method && S.intent === 'pdf') { S.pdfMethod = t.dataset.method; saveSettings(); renderIntents(); refreshTotals(); }
    else if (t.dataset.method) { S.pdfMethod = t.dataset.method; changed(); }
    else if (t.dataset.preset) { S.preset = t.dataset.preset; saveSettings(); renderDialog(); if (S.preset === 'num') $('#album').focus(); }
    else if (t.dataset.how) { how = t.dataset.how; renderDialog(); }
    else if (t.dataset.cmp) select(items.find((i) => i.id === +t.dataset.cmp));
    else if (t.dataset.one) {
      const it = items.find((i) => i.id === +t.dataset.one); const all = doneItems(); const n = finalNames(all)[all.indexOf(it)];
      // un PDF de plusieurs pages changé en images : un ZIP « document.zip »
      const file = Array.isArray(n)
        ? (n.length > 1 ? outFiles([it]).then((f) => buildZip(f.map((x) => ({ ...x, name: x.name.split('/').pop() })))).then((z) => [z, stem(it.file.name) + '.zip']) : Promise.resolve([it.out.parts[0].blob, n[0]]))
        : finalBlob(it).then((b) => [b, n]);
      file.then(([b, name]) => save(b, name.split('/').pop())).then((p) => { stats.countImages(S.intent, 1, 'une'); $('#dlWhere').textContent = whereLine(); $('#dlWhere').hidden = false; if (APP) reveal(p); }).catch(saveFailed);
    }
    else if (t.dataset.text) { S.pdfMethod = 'text'; changed(); }
    else if (t.dataset.max || t.id === 'dlWarnMax') { S.pdfMethod = 'max'; if (S.intent === 'pdf') { saveSettings(); renderIntents(); refreshTotals(); } else changed(); }
    else if (t.dataset.rot) {
      const it = items.find((i) => i.id === +t.dataset.rot);
      if (it) {
        it.rot = ((it.rot || 0) + 90) % 360;
        // photo rognée : le cadre tourne avec elle (même zone gardée, vue d'un quart de tour de plus)
        if (it.crop) { const c = it.crop, n = (v) => Math.round(v * 1e5) / 1e5; it.crop = { x: n(1 - c.y - c.h), y: c.x, w: c.h, h: c.w }; }
        // une photo est refaite (aperçu compris) ; un PDF garde ses pages, elles tourneront dans le PDF final
        if (!it.pdf) { it.status = 'wait'; it.gen = gen; queue.push(it); pump(); }
        else pdfPreview(it); // la miniature (page 1) montre la rotation
        renderItem(it); refreshTotals();
        document.querySelector(`[data-rot="${it.id}"]`)?.focus();
      }
    }
    else if (t.dataset.crop) cropItem(items.find((i) => i.id === +t.dataset.crop));
    else if (t.dataset.retry) { const it = items.find((i) => i.id === +t.dataset.retry); if (it && fits(it)) { it.status = 'wait'; it.errCode = ''; it.gen = gen; queue.push(it); renderItem(it); refreshTotals(); pump(); } }
    else if (t.dataset.del) { const k = items.findIndex((i) => i.id === +t.dataset.del); const [it] = items.splice(k, 1); forget(it); if (selected === it) { selected = null; $('#compare').hidden = true; } renderList(); if (!items.length) backHome(); }
    else if (t.dataset.z) {
      document.querySelectorAll('[data-z]').forEach((s) => { s.classList.toggle('on', s === t); s.setAttribute('aria-pressed', String(s === t)); });
      const st = $('#cmpStage'); st.classList.toggle('zoom', t.dataset.z !== 'fit');
      const sc = t.dataset.z === '2' ? 'scale(2)' : '';
      st.querySelectorAll('img').forEach((im) => (im.style.transform = sc));
    }
  });
  $('#advBtn').onclick = (e) => {
    const box = $('#manual'); box.hidden = !box.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!box.hidden));
  };
  $('#clearAll').onclick = () => {
    items.forEach(forget);
    items.length = 0; queue.length = 0; selected = null; $('#compare').hidden = true; unsaved = false; renderList();
    clearSaved();
    backHome();
    toast(tr('La liste est vide. Tes fichiers d’origine n’ont pas bougé.', 'The list is empty. Your original files are untouched.'), 'info');
  };
  if (APP) document.querySelectorAll('[data-web]').forEach((el) => (el.hidden = true)); // déjà dans l'app Windows
  $('#quality').oninput = (e) => { $('#qOut').textContent = pct(e.target.value); };
  $('#quality').onchange = (e) => { S.quality = +e.target.value; changed(); };
  $('#maxw').onchange = (e) => { S.maxw = +e.target.value; changed(); };
  $('#bg').onchange = (e) => { S.bg = e.target.value; changed(); };
  $('#cmpRange').oninput = (e) => setSplit(e.target.value);

  // Accueil ↔ appli
  flux = initFlux({
    onPick: (id) => { if (pendingHome.length) return chooseHome(id); openCase(id); setView(true); },
    // depuis l'accueil, on ne choisit pas encore de cas : la fenêtre accepte photos et PDF, on demande quoi faire après
    onDropClick: () => { $('#pick').accept = 'image/*,.heic,.heif,.pdf,application/pdf'; },
    // pendant le choix, le cas animé est aussi surligné dans « Que veux-tu en faire ? »
    onCycle: (id) => { document.querySelectorAll('#askList [data-ask]').forEach((b) => b.classList.toggle('anim', b.dataset.ask === id)); },
  });
  flux.show(S.intent);
  // « Choisir mes photos » : ouvre directement la fenêtre de choix ; ensuite « Que veux-tu en faire ? »
  $('#heroCta').onclick = () => { $('#pick').accept = 'image/*,.heic,.heif,.pdf,application/pdf'; $('#pick').click(); };
  $('#homeLink').onclick = (e) => { if (document.body.classList.contains('mode-app')) { e.preventDefault(); setView(false); } };
  // liens « #faq », « #comment »… depuis l'appli : retour à l'accueil, puis on descend à la bonne section
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]'); if (!a || a.getAttribute('href').length < 2) return;
    const target = document.querySelector(a.getAttribute('href')); if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });
  addEventListener('popstate', () => setView(location.hash === '#outil', { push: false }));

  $('#pick').onchange = (e) => { intake([...e.target.files].map((file) => ({ file, dir: '' }))); e.target.value = ''; };
  $('#askCancel').onclick = cancelHome;
  $('#justSlim').onclick = () => openCase('pdfsmall');

  // Glisser-déposer : un grand voile sur toute la page montre que le site « attrape » les photos.
  const drop = $('#drop'), veil = $('#dragVeil');
  let depth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  const showVeil = (e) => {
    const n = e.dataTransfer?.items?.length || 0;
    $('#dragTitle').textContent = n > 1 ? (pdfMode() ? tr('Lâche tes PDF ici', 'Drop your PDFs here') : tr('Lâche tes photos ici', 'Drop your photos here')) : tr('Lâche ici', 'Drop here');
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
    // Petit « bond » de la zone et défilement vers la liste : on voit que c'est parti.
    drop.classList.remove('caught'); void drop.offsetWidth; drop.classList.add('caught');
    const before = items.length;
    try { if (await intake(await entriesFromDrop(e.dataTransfer)) === 'asked') return; }
    catch { toast(tr(`Ce dossier n’a pas pu être lu (dossier protégé ?). Essaie avec « ${pdfMode() ? 'Choisir mes PDF' : 'Choisir mes photos'} ».`, `This folder couldn’t be read (protected folder?). Try “${pdfMode() ? 'Choose PDFs' : 'Choose photos'}” instead.`), 'err'); return; }
    if (items.length > before) $('#files').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
  });

  document.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (!files.length) return;
    const stamp = dateForName(null, Date.now());
    intake(files.map((f, i) => ({ file: f.name && f.name !== 'image.png' ? f : new File([f], `${tr('capture', 'screenshot')}-${stamp}${i ? '_' + (i + 1) : ''}.png`, { type: f.type, lastModified: Date.now() }), dir: '' })));
  });

  $('#album').oninput = (e) => { S.album = e.target.value; saveSettings(); renderDialog(); };
  $('#album').onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); };
  $('#keepDirs').onchange = (e) => { S.keepDirs = e.target.checked; saveSettings(); renderDialog(); };
  $('#keepDate').onchange = (e) => { S.keepDate = e.target.checked; saveSettings(); };
  const where = () => (APP ? tr('C’est prêt ! Tes fichiers sont dans « Téléchargements ».', 'Done! Your files are in “Downloads”.') : tr('C’est prêt !', 'Done!'));
  $('#dlBarGo').onclick = () => $('#dlGo').click();
  // « Partager » : les fichiers prêts (pas le ZIP) vont dans le menu de partage du téléphone (Messages, WhatsApp, mail…)
  $('#dlShare').onclick = async () => {
    const eff = renderDialog(), done = doneItems(), btn = $('#dlShare');
    btn.disabled = true;
    try {
      let files;
      if (eff === 'pdf') {
        const blob = merged?.key === mergeKey(done) && merged.blob ? merged.blob : (await buildMerged(done)).blob;
        files = [new File([blob], pdfName(done), { type: 'application/pdf' })];
      } else files = (await outFiles(done)).map((f) => new File([f.blob], f.name.split('/').pop(), { type: f.blob.type || 'application/octet-stream' }));
      if (!navigator.canShare({ files })) {
        toast(files.length > 1 ? tr('Ton appareil ne sait pas partager ces fichiers d’un coup : télécharge-les.', 'Your device can’t share these files at once: download them.')
          : tr('Ton appareil ne sait pas partager ce type de fichier : télécharge-le.', 'Your device can’t share this kind of file: download it.'), 'info');
        return;
      }
      await navigator.share({ files });
      stats.countImages(S.intent, done.length, 'partage');
    } catch (e) {
      if (e?.name !== 'AbortError') toast(tr('Le partage n’a pas marché. Télécharge plutôt tes fichiers.', 'Sharing didn’t work. Download your files instead.'), 'err');
    } finally { btn.disabled = false; }
  };
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { dlCardSeen = e.isIntersecting; refreshTotals(); }).observe($('#dlGo'));
  }
  document.querySelector('aside.cas').addEventListener('scroll', casEdge, { passive: true }); addEventListener('resize', casEdge);
  $('#dlGo').onclick = async () => {
    const eff = renderDialog();
    const done = doneItems();
    const btn = $('#dlGo'); btn.disabled = true; busy = true;
    let last;
    try {
      if (eff === 'pdf') {
        btn.textContent = tr('Création du PDF…', 'Creating the PDF…');
        // avec des PDF dans la liste : pdf-lib réunit toutes leurs pages et les photos, dans l'ordre de la liste
        const name = pdfName(done);
        const blob = merged?.key === mergeKey(done) && merged.blob ? merged.blob : (await buildMerged(done, (t) => { btn.textContent = t; })).blob;
        last = await save(blob, name);
      } else if (eff === 'each') {
        const files = await outFiles(done);
        for (let i = 0; i < files.length; i++) {
          btn.textContent = `${tr('Téléchargement…', 'Downloading…')} ${i + 1} ${of} ${files.length}`;
          last = await save(files[i].blob, files[i].name.split('/').pop());
          if (!APP) await new Promise((r) => setTimeout(r, 250));
        }
      } else {
        const entries = await outFiles(done);
        const zip = await buildZip(entries, (k, tot) => { btn.textContent = `${tr('Préparation…', 'Preparing…')} ${k} ${of} ${tot}`; });
        last = await save(zip, zipName());
      }
      unsaved = false;
      toast(where());
      $('#dlWhere').textContent = whereLine(); $('#dlWhere').hidden = false;
      stats.countImages(S.intent, done.length, eff);
      if (APP) reveal(last);
    } catch (e) { saveFailed(e); } finally { busy = false; refreshTotals(); }
  };

}
/** « Rogner » : la fenêtre de recadrage, puis la photo est refaite (miniature, comparaison et poids suivent). */
let cropping = false;
async function cropItem(it) {
  if (!it || it.pdf || !it.beforeUrl || cropping) return;
  cropping = true;
  let r = null;
  try { r = await openCrop({ url: it.beforeUrl, rot: it.rot || 0, crop: it.crop || null, card: rectoMode() }); }
  catch { toast(tr('Cette photo n’a pas pu être ouverte pour la rogner.', 'This photo couldn’t be opened for cropping.'), 'err'); }
  finally { cropping = false; }
  if (r && items.includes(it) && cropKey(it) !== cropKey({ crop: r.crop })) {
    it.crop = r.crop;
    it.status = 'wait'; it.gen = gen; queue.push(it); pump();
    renderItem(it); refreshTotals();
  }
  document.querySelector(`[data-crop="${it.id}"]`)?.focus();
}
// App Windows : montre le fichier dans l'Explorateur.
function reveal(path) { if (path) window.__TAURI__.core.invoke('reveal', { path }).catch(() => {}); }
function saveFailed(e) { toast(tr('Le fichier n’a pas pu être enregistré', 'The file couldn’t be saved') + (APP && e ? ` (${e})` : '') + tr('. Réessaie.', '. Try again.'), 'err'); }

function changed() { saveSettings(); $('#dlWhere').hidden = true; renderIntents(); if (items.length) reconvertAll(); else refreshTotals(); }

async function detectAvif() {
  if (await canEncode('image/avif')) return;
  $('#optAvif').remove();
  if (S.fmt === 'image/avif') { S.fmt = 'image/jpeg'; changed(); }
}

// ---------- Ne pas perdre ses photos en actualisant ----------
// Les photos d'origine sont gardées dans le navigateur (rien n'est envoyé). Après une actualisation :
// jusqu'à 7 jours → l'accueil propose « Reprendre » (jamais repris tout seul) ; au-delà → on efface.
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
// « photos », « PDF » ou « fichiers » (s'il y a des deux).
function savedNoun(files, n) {
  const pdfs = files.filter(isPdf).length;
  return pdfs === files.length ? (EN && n > 1 ? 'PDFs' : 'PDF') : pdfs ? tr('fichiers', 'files') : `photo${n > 1 ? 's' : ''}`;
}
/** Efface la copie gardée, après l'enregistrement en cours s'il y en a un. */
function clearSaved() {
  if (!persistOK) return;
  clearTimeout(syncTimer);
  syncChain = syncChain.then(() => store.clear(stored)).catch(() => {});
}
// Bandeau de l'accueil « Tu as X photos en cours · Reprendre » : un clic ouvre l'appli
function showResume(n = items.length, what) {
  const el = document.getElementById('resumeHome');
  if (!el) return;
  // liste en mémoire, ou liste gardée d'une séance précédente (pas encore reprise)
  if (!n && pendingSaved) { n = pendingSaved.length; what = savedNoun(pendingSaved.map((x) => x.file), n); }
  if (!n) return;
  what = what || savedNoun(items.map((x) => x.file), n);
  el.querySelector('b').textContent = `${n} ${what}`;
  el.hidden = false;
  el.onclick = () => { el.hidden = true; if (pendingSaved) $('#restoreYes').click(); else setView(true); };
}
async function restore() {
  persistOK = await store.available();
  if (!persistOK) return;
  const saved = await store.load().catch(() => null);
  if (!saved) return;
  const age = Date.now() - saved.at;
  if (age > 7 * 24 * HOUR) { clearSaved(); return; }
  // Jamais repris tout seul : sinon un nouveau dépôt s'ajoutait en silence à l'ancienne liste.
  // L'accueil propose « Reprendre » ; l'appli, « Les reprendre / Non, effacer ».
  const bring = () => { saved.list.forEach((x) => stored.add(x.key)); addFiles(saved.list, { restored: true }); setView(true); };
  const n = saved.list.length;
  const what = savedNoun(saved.list.map((x) => x.file), n);
  $('#restoreText').innerHTML = EN ? `You had <strong>${n} ${what}</strong> in progress last time. Want to pick ${n > 1 ? 'them' : 'it'} back up?`
    : `Tu avais <strong>${n} ${what}</strong> en cours la dernière fois. Tu veux ${n > 1 ? 'les' : what === 'PDF' ? 'le' : 'la'} reprendre ?`;
  pendingSaved = saved.list;
  $('#restore').hidden = false;
  showResume(n, what); // on reste sur l'accueil : un petit bandeau propose de reprendre
  $('#restoreYes').onclick = () => { $('#restore').hidden = true; pendingSaved = null; bring(); };
  $('#restoreNo').onclick = () => { $('#restore').hidden = true; pendingSaved = null; if (items.length) persist(); else clearSaved(); toast(tr('C’est effacé. On repart de zéro.', 'Cleared. Starting fresh.'), 'info'); };
}
// Si le navigateur ne peut rien garder (navigation privée), on prévient avant de quitter la page.
window.addEventListener('beforeunload', (e) => {
  if (items.length && unsaved && !persistOK) { e.preventDefault(); e.returnValue = ''; }
});

// Mac : Cmd au lieu de Ctrl dans les astuces.
if (/Mac/.test(navigator.platform) && !isTouch) document.querySelectorAll('kbd.mod').forEach((k) => (k.textContent = '⌘ Cmd'));
// l'accueil repart toujours du haut (le navigateur remettait l'ancienne position en actualisant)
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
if (location.hash !== '#outil' && !location.hash) scrollTo(0, 0);
renderIntents(); bind(); initReveal(); detectAvif(); initPeek();
if (location.hash === '#outil') setView(true, { push: false });
refreshTotals(); restore();
stats.countOpen();
// FAQ : couper / remettre le comptage anonyme
function renderCount() {
  const off = stats.isOff();
  $('#countState').textContent = off ? tr('Le comptage est coupé sur cet appareil.', 'Counting is off on this device.') : tr('Le comptage est actif.', 'Counting is on.');
  $('#countBtn').textContent = off ? tr('Remettre le comptage', 'Turn counting back on') : tr('Ne pas compter mes visites', 'Don’t count my visits');
}
$('#countBtn').onclick = () => { stats.setOff(!stats.isOff()); renderCount(); toast(stats.isOff() ? tr('C’est noté : plus rien n’est compté sur cet appareil.', 'Got it: nothing is counted on this device anymore.') : tr('Merci ! Le comptage anonyme est remis.', 'Thanks! Anonymous counting is back on.'), 'info'); };
renderCount();
// App Windows : mise à jour automatique depuis GitHub (vérifiée par signature), sans fenêtre d'installation.
// Annoncée dès qu'elle est trouvée, avec l'avancement du téléchargement ; active au prochain lancement,
// ou tout de suite avec « Redémarrer ».
async function checkUpdate() {
  const { invoke } = window.__TAURI__.core;
  let u;
  try { u = await invoke('check_update'); } catch { return; } // hors ligne ou GitHub injoignable : au prochain lancement
  if (!u) return;
  const bar = document.createElement('div');
  bar.className = 'update-bar'; bar.setAttribute('role', 'status');
  bar.innerHTML = `<span class="update-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg></span>
    <span class="update-txt"><b></b><small></small><span class="update-prog" aria-hidden="true"><i></i></span></span>
    <button type="button" class="update-go" hidden>${tr('Redémarrer', 'Restart')}</button><button type="button" class="update-x" aria-label="${tr('Plus tard', 'Later')}">×</button>`;
  const title = bar.querySelector('b'), sub = bar.querySelector('small'), prog = bar.querySelector('.update-prog'), fill = prog.querySelector('i');
  title.textContent = EN ? `PressGo ${u.version} found` : `PressGo ${u.version} trouvé`;
  sub.textContent = tr('Téléchargement en cours… Tu peux continuer à travailler.', 'Downloading… You can keep working.');
  bar.querySelector('.update-x').onclick = () => bar.remove();
  document.body.appendChild(bar);
  let stop = () => {};
  try {
    stop = await window.__TAURI__.event.listen('update-progress', (e) => {
      const [done, total] = e.payload || [];
      if (total > 0) { fill.style.width = Math.min(100, Math.round((done / total) * 100)) + '%'; prog.classList.remove('vague'); }
    });
  } catch { /* pas d'avancement : la barre reste en mouvement continu */ }
  prog.classList.add('vague');
  try {
    await invoke('install_update');
  } catch {
    stop();
    title.textContent = tr('Mise à jour pas encore possible', 'Update not possible yet');
    sub.textContent = tr('On réessaiera au prochain lancement.', 'We’ll try again next time you start the app.');
    prog.hidden = true;
    return;
  }
  stop();
  prog.hidden = true;
  title.textContent = EN ? `PressGo ${u.version} is ready` : `PressGo ${u.version} est prêt`;
  sub.textContent = tr('Il s’ouvrira au prochain lancement. Tes photos en cours sont gardées.', 'It will open next time you start the app. Your photos in progress are kept.');
  const go = bar.querySelector('.update-go');
  go.hidden = false;
  go.onclick = () => { persist(); setTimeout(() => invoke('restart_app'), 900); };
  if (!document.body.contains(bar)) document.body.appendChild(bar); // fermée pendant le téléchargement : on la remontre une fois prête
}
if (APP) setTimeout(checkUpdate, 1000);
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !APP) navigator.serviceWorker.register(new URL('./sw.js', import.meta.url)).catch(() => {}); // le même depuis en/

// Pour les tests manuels dans la console.
window.webxdev = { addFiles, items, settings: S };
