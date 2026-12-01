// Accueil : schéma animé « Flux » (les 6 cas à gauche, la boîte « Ton choix » au centre, les photos prêtes à droite),
// apparitions douces au défilement et en-tête qui se floute. Rien n'est envoyé : c'est une simple démonstration.
// Survol de la liste des cas : le défilement automatique se met en pause (rien ne bouge). Clic : on choisit ce cas.
// Le défilement automatique s'arrête pour de bon au premier geste (clic, toucher, défilement, clavier) : il ne sert
// qu'à montrer l'exemple (la boîte dit « Exemple » tant que rien n'est choisi).
import { $, EN, tr } from './common.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NS = 'http://www.w3.org/2000/svg';
const Y = [38, 100, 162, 224, 286, 348];
const path = (y) => `M200 ${y} C 320 ${y}, 330 190, 372 190`;
export const CAS = [
  { id: 'iphone', mot: 'envoyer', choix: 'Photos iPhone', regle: 'Format : <b>JPG</b>', noms: ['IMG_2041.jpg', 'IMG_2042.jpg', 'IMG_2043.jpg'], g: '✓ HEIC → JPG' },
  { id: 'mail', mot: 'envoyer', choix: 'Photo trop lourde', regle: 'Chaque photo : <b>moins de 1 Mo</b>', noms: ['vacances.jpg', 'plage.jpg', 'diner.jpg'], g: '✓ 8,4 Mo → 0,9 Mo' },
  { id: 'pdfsmall', mot: 'déposer', choix: 'PDF trop lourd', regle: 'Le PDF fera : <b>moins de 2 Mo</b>', noms: ['dossier.pdf', 'page-2.pdf', 'page-3.pdf'], g: '✓ 9 Mo → 1,8 Mo' },
  { id: 'pdf', mot: 'imprimer', choix: 'Mettre en un seul PDF', regle: 'Résultat : <b>1 PDF</b>', noms: ['documents.pdf', 'page 2', 'page 3'], g: '✓ 3 fichiers → 1 PDF' },
  { id: 'other', mot: 'partager', choix: 'Changer le format', regle: 'Format : <b>JPG</b>', noms: ['logo.jpg', 'capture.jpg', 'icone.jpg'], g: '✓ PNG → JPG' },
  { id: 'recto', mot: 'imprimer', choix: 'Recto/verso sur une page', regle: 'Résultat : <b>1 page A4</b>', noms: ['carte-recto.jpg', 'carte-verso.jpg', 'recto-verso.pdf'], g: '✓ 2 photos → 1 page' },
];
// Pages anglaises : mêmes cas, textes en anglais (le mot en couleur suit le titre anglais « ready to send »).
const CAS_EN = {
  iphone: { mot: 'send', choix: 'iPhone photos', regle: 'Format: <b>JPG</b>', g: '✓ HEIC → JPG' },
  mail: { mot: 'send', choix: 'Photo too big', regle: 'Each photo: <b>under 1 MB</b>', noms: ['holiday.jpg', 'beach.jpg', 'dinner.jpg'], g: '✓ 8.4 MB → 0.9 MB' },
  pdfsmall: { mot: 'upload', choix: 'PDF too big', regle: 'The PDF will be: <b>under 2 MB</b>', noms: ['application.pdf', 'page-2.pdf', 'page-3.pdf'], g: '✓ 9 MB → 1.8 MB' },
  pdf: { mot: 'print', choix: 'Combine into one PDF', regle: 'Result: <b>1 PDF</b>', g: '✓ 3 files → 1 PDF' },
  other: { mot: 'share', choix: 'Change format', regle: 'Format: <b>JPG</b>', noms: ['logo.jpg', 'screenshot.jpg', 'icon.jpg'] },
  recto: { mot: 'print', choix: 'Front & back on one page', regle: 'Result: <b>1 A4 page</b>', noms: ['card-front.jpg', 'card-back.jpg', 'front-back.pdf'], g: '✓ 2 photos → 1 page' },
};
if (EN) CAS.forEach((c) => Object.assign(c, CAS_EN[c.id]));
// Le mot en couleur du titre ne change que s'il fait partie de ces mots (le titre est modifiable dans l'admin).
const MOTS = new Set(CAS.map((c) => c.mot));

/** Apparitions au chargement et au défilement, en-tête flouté dès qu'on descend. */
export function initReveal() {
  const hd = $('#hd');
  const onScroll = () => hd.classList.toggle('solid', scrollY > 10);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  // le haut de l'accueil (titre, bouton, schéma) apparaît en CSS dès le chargement ; ici seulement ce qui est plus bas
  const els = [...document.querySelectorAll('.home .in')].filter((el) => !el.closest('.hero') && el.id !== 'flux');
  els.forEach((el) => el.classList.add('in'));
  if (reduce || !('IntersectionObserver' in window)) { els.forEach((el) => el.classList.add('vu')); return; }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('vu'); io.unobserve(e.target); } }), { threshold: 0.12 });
  let k = 0;
  els.forEach((el) => io.observe(el)); void k;
}

/**
 * Schéma animé. onPick(id) : un cas est cliqué. onDropClick(id) : la boîte du centre est cliquée (avant l'ouverture
 * de la fenêtre de choix des fichiers). Renvoie { visible(on) } pour couper l'animation quand l'accueil est caché.
 */
export function initFlux({ onPick, onDropClick, onCycle }) {
  const flux = $('#flux');
  if (!flux) return { visible() {} };
  const bases = $('#fluxBases'), flows = $('#fluxFlows'), pt = $('#fluxPt'), out = $('#fluxOut'), prog = $('#fluxProg');
  const flowEls = Y.map((y) => {
    const b = document.createElementNS(NS, 'path'); b.setAttribute('d', path(y)); b.setAttribute('class', 'base'); bases.appendChild(b);
    const f = document.createElementNS(NS, 'path'); f.setAttribute('d', path(y)); f.setAttribute('class', 'flow'); flows.appendChild(f);
    return f;
  });
  const chips = [...document.querySelectorAll('#fluxSrc .chip')];

  // titre : le mot en couleur a sa propre ligne, il glisse de bas en haut sans faire bouger le reste
  const em = document.querySelector('.hero h1 em');
  let mot = null;
  if (em) {
    mot = document.createElement('span');
    mot.textContent = em.textContent;
    em.textContent = ''; em.appendChild(mot);
    if (!MOTS.has(mot.textContent.trim())) mot = null; // titre personnalisé : on n'y touche pas
  }

  let cur = -1, timer = 0, paused = false, shown = true, hold = false, apercu = false, motTimer = 0, outTimer = 0, stopped = false;
  let lot = [], debut = 0; // vraies photos déposées, et la première affichée sur les fiches
  /** Fiches de droite : jusqu'à 3 vraies photos à partir de « debut » (la 1re sur la fiche de devant). */
  function remplir() {
    const sheets = [...out.querySelectorAll('.sheet')]; // dans la page : s1 (derrière), s2, s3 (devant)
    const ordre = [2, 1, 0], n = Math.min(3, lot.length);
    sheets.forEach((sh, k) => { sh.style.display = ordre.slice(0, n).includes(k) ? '' : 'none'; });
    for (let i = 0; i < n; i++) {
      const f = lot[(debut + i) % lot.length], sh = sheets[ordre[i]];
      sh.classList.add('vraie');
      sh.querySelector('b').textContent = f.name;
      const ph = sh.querySelector('.ph');
      ph.style.backgroundImage = f.url ? `url("${f.url}")` : ''; ph.textContent = f.url ? '' : (f.label || '');
      const sm = sh.querySelector('small'); if (sm) sm.textContent = tr('à préparer', 'to do');
    }
  }
  function choisir(i) {
    if (i === cur) return;
    cur = i;
    const c = CAS[i];
    chips.forEach((ch, k) => ch.classList.toggle('on', k === i));
    flowEls.forEach((f, k) => f.classList.toggle('on', k === i));
    pt.setAttribute('path', path(Y[i]));
    $('#fluxChoix').textContent = c.choix;
    $('#fluxRegle').innerHTML = c.regle;
    dropText(c.id);
    if (mot && mot.textContent !== c.mot) {
      clearTimeout(motTimer);
      if (reduce) mot.textContent = c.mot;
      else {
        mot.classList.add('part'); // l'ancien mot monte et s'efface
        motTimer = setTimeout(() => {
          mot.textContent = c.mot;
          mot.classList.remove('part'); mot.classList.add('arrive'); // le nouveau se place en dessous, invisible
          void mot.offsetWidth;
          mot.classList.remove('arrive'); // puis remonte à sa place
        }, 350);
      }
    }
    if (onCycle) onCycle(c.id);
    // la barre se remplit, puis les photos sortent à droite
    out.classList.remove('on');
    clearTimeout(outTimer);
    prog.style.transition = 'none'; prog.style.width = '0';
    if (!reduce) requestAnimationFrame(() => requestAnimationFrame(() => { prog.style.transition = 'width 1.1s ease'; prog.style.width = '100%'; }));
    else prog.style.width = '100%';
    outTimer = setTimeout(() => {
      if (apercu && lot.length > 3) { debut = (debut + 3) % lot.length; remplir(); } // les 3 photos suivantes
      if (!apercu) { // avec les vraies photos : mêmes allers-retours, mais on garde leurs noms
        ['#fluxN1', '#fluxN2', '#fluxN3'].forEach((id, k) => { $(id).textContent = c.noms[k]; });
        $('#fluxG').textContent = c.g;
      }
      out.classList.add('on');
    }, reduce ? 0 : 1100); // même rythme avec ou sans les vraies photos
  }
  /** Zone de dépôt du centre : « ton PDF » (PDF trop lourd), « tes fichiers » (un seul PDF), sinon « tes photos ». */
  function dropText(id) {
    const d = $('#fluxDrop'); if (!d) return;
    const [desk, touch, sub, aria] = id === 'pdfsmall'
      ? [tr('Glisse ton PDF ici', 'Drop your PDF here'), tr('Touche ici pour choisir ton PDF', 'Tap here to choose your PDF'), tr('ou clique pour le choisir', 'or click to choose it'), tr('Choisir mon PDF (ou le glisser ici)', 'Choose my PDF (or drop it here)')]
      : id === 'pdf'
        ? [tr('Glisse tes fichiers ici', 'Drop your files here'), tr('Touche ici pour choisir tes fichiers', 'Tap here to choose your files'), tr('ou clique pour les choisir', 'or click to choose them'), tr('Choisir mes fichiers (ou les glisser ici)', 'Choose my files (or drop them here)')]
        : [tr('Glisse tes photos ici', 'Drop your photos here'), tr('Touche ici pour choisir tes photos', 'Tap here to choose your photos'), tr('ou clique pour les choisir', 'or click to choose them'), tr('Choisir mes photos (ou les glisser ici)', 'Choose my photos (or drop them here)')];
    d.querySelector('b.desk').textContent = desk; d.querySelector('b.touch').textContent = touch;
    d.querySelector('span.desk').textContent = sub; d.setAttribute('aria-label', aria);
  }
  const suivant = () => choisir((cur + 1) % CAS.length);
  function auto() { clearInterval(timer); timer = 0; if (!reduce && !paused && !stopped && !hold && shown && !document.hidden) timer = setInterval(suivant, 3600); }
  // premier geste : plus de défilement automatique (un seul cas surligné, rien ne bouge sous le doigt)
  const y0 = scrollY;
  const stop = () => {
    if (stopped) return;
    stopped = true; auto();
    for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) removeEventListener(ev, stop, true);
    removeEventListener('scroll', onScrollStop);
  };
  const onScrollStop = () => { if (Math.abs(scrollY - y0) > 40) stop(); };
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, stop, { capture: true, passive: true });
  addEventListener('scroll', onScrollStop, { passive: true });
  // survol des cas ou de la boîte : simple pause (rien ne bouge, rien ne se décale)
  for (const el of [$('#fluxSrc'), $('#fluxCentre')]) {
    el.addEventListener('mouseenter', () => { paused = true; auto(); });
    el.addEventListener('mouseleave', () => { paused = false; auto(); });
    el.addEventListener('focusin', () => { paused = true; auto(); });
    el.addEventListener('focusout', () => { paused = false; auto(); });
  }
  document.addEventListener('visibilitychange', auto);
  chips.forEach((ch, k) => ch.addEventListener('click', () => { choisir(k); mine(); onPick(CAS[k].id); }));
  const drop = $('#fluxDrop');
  drop.addEventListener('click', () => onDropClick(CAS[Math.max(0, cur)].id));
  // zone de dépôt au clavier : Entrée ou Espace ouvre la fenêtre de choix (comme un bouton)
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drop.click(); } });
  /** Un cas a vraiment été choisi : la boîte dit « Ton choix » au lieu de « Exemple ». */
  function mine() { stop(); const t = $('#fluxTete'); if (t) t.textContent = tr('Ton choix', 'Your choice'); }
  $('#fluxChange').addEventListener('click', () => onPick(CAS[Math.max(0, cur)].id));

  /** Affiche un cas précis (ex. le dernier choisi) sans attendre le défilement. */
  function show(id) { const k = CAS.findIndex((c) => c.id === id); if (k >= 0) choisir(k); }
  show(CAS[0].id); auto();
  return {
    show,
    /** Le cas choisi par la personne (affiché, plus d'exemple). */
    chosen(id) { show(id); mine(); },
    visible(on) { shown = on; auto(); },
    /** Photos déposées sur l'accueil : la boîte du centre propose les choix, l'animation s'arrête. */
    ask(on) { hold = on; $('#fluxCentre').classList.toggle('asking', on); auto(); },
    /**
     * Fiches de droite : les vraies photos déposées ([{ name, url, label }], 3 au plus, la 1re devant),
     * ou null pour revenir à l'exemple animé.
     */
    preview(list) {
      const sheets = [...out.querySelectorAll('.sheet')];
      if (!list || !list.length) {
        lot = []; debut = 0; apercu = false;
        sheets.forEach((sh) => {
          sh.style.display = ''; sh.classList.remove('vraie');
          const ph = sh.querySelector('.ph'); ph.style.backgroundImage = ''; ph.textContent = '';
          const sm = sh.querySelector('small'); if (sm) sm.textContent = tr('✓ prête', '✓ ready');
        });
        const k = Math.max(0, cur); cur = -1; choisir(k); return;
      }
      lot = list; debut = 0; apercu = true;
      clearTimeout(outTimer);
      remplir();
      out.classList.add('on');
    },
  };
}
