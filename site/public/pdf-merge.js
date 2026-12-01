// « Fusionner en un PDF » : des PDF (toutes leurs pages) et des photos (une page chacune) réunis en un seul PDF,
// dans l'ordre de la liste. Avec pdf-lib (hébergé ici), chargé seulement si on s'en sert. Rien n'est envoyé.
// Les cases à remplir (formulaires) sont gardées : on recopie les champs avec les pages.
import { PDFDocument, PDFObjectCopier, PDFPage, PDFName, PDFDict, PDFArray, PDFString, PDFHexString, PDFBool, degrees } from './vendor/pdf-lib.min.js';

const N = (s) => PDFName.of(s);

const fail = (code) => Object.assign(new Error(code), { code });
async function open(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) throw fail('notpdf');
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    // chiffré (mot de passe, ou seulement verrou contre les modifications) : pdf-lib ne sait pas recopier ses pages
    if (doc.context.trailerInfo.Encrypt) throw fail('encrypted');
    return doc;
  } catch (e) {
    if (e?.code) throw e;
    throw fail(/encrypt/i.test(`${e?.name} ${e?.message}`) ? 'encrypted' : 'broken');
  }
}

/** Nombre de pages d'un PDF (erreur 'encrypted' s'il est chiffré, 'notpdf' ou 'broken' s'il est illisible). */
export async function countPages(file) {
  const n = (await open(file)).getPageCount();
  if (!n) throw fail('broken');
  return n;
}

/**
 * parts : [{ pdf: File, rot? } | { jpeg: Blob, w, h }], dans l'ordre (rot : rotation en degrés des pages du PDF). Une photo : page A4 (portrait ou paysage), image centrée.
 * Retourne { blob, pages }.
 */
export async function mergePdf(parts, onProgress = () => {}) {
  const out = await PDFDocument.create();
  const form = formKeeper(out);
  for (let i = 0; i < parts.length; i++) {
    onProgress(i + 1, parts.length);
    const p = parts[i];
    if (p.pdf) {
      const src = await open(p.pdf);
      // un seul « copieur » pour les pages et les champs : un champ et sa case sur la page restent le même objet
      const copier = PDFObjectCopier.for(src.context, out.context);
      for (const page of src.getPages()) {
        // la référence de la nouvelle page est réservée AVANT la copie : les cases de la page (/Annots) qui désignent
        // leur page (/P) pointent ainsi vers elle, et non vers une copie en double, orpheline
        const ref = out.context.nextRef();
        copier.traversedObjects.set(page.ref, ref);
        const node = copier.copy(page.node);
        out.context.assign(ref, node);
        const copy = out.addPage(PDFPage.of(node, ref, out));
        // « Faire pivoter » : toutes les pages de ce PDF tournent d'un quart de tour par clic
        if (p.rot) copy.setRotation(degrees((((copy.getRotation().angle + p.rot) % 360) + 360) % 360));
      }
      form.add(src, copier);
    } else {
      const img = await out.embedJpg(new Uint8Array(await p.jpeg.arrayBuffer()));
      const landscape = p.w > p.h, M = 24;
      const PW = landscape ? 842 : 595, PH = landscape ? 595 : 842;
      const s = Math.min((PW - 2 * M) / p.w, (PH - 2 * M) / p.h);
      const w = p.w * s, h = p.h * s;
      out.addPage([PW, PH]).drawImage(img, { x: (PW - w) / 2, y: (PH - h) / 2, width: w, height: h });
    }
  }
  const bytes = await out.save({ useObjectStreams: true });
  return { blob: new Blob([bytes], { type: 'application/pdf' }), pages: out.getPageCount(), formLost: form.lost };
}

/**
 * Formulaire du PDF final : les champs de chaque PDF y sont ajoutés (avec leurs polices). Deux champs du même nom
 * venant de PDF différents sont renommés (sinon, remplir l'un remplirait l'autre). Si un formulaire ne peut pas être
 * recopié, ses cases restent visibles mais ne sont plus modifiables : lost = true (l'appli le dit).
 */
function formKeeper(out) {
  let fields = null, dr = null;
  const names = new Set();
  const keeper = { lost: false };
  keeper.add = (src, copier) => {
    let af, list;
    try {
      af = src.catalog.lookupMaybe(N('AcroForm'), PDFDict);
      list = af?.lookupMaybe(N('Fields'), PDFArray);
    } catch { keeper.lost = true; return; }
    if (!list || !list.size()) return;
    try {
      if (!fields) {
        fields = out.context.obj([]);
        const dict = out.context.obj({ Fields: fields });
        const da = af.get(N('DA'));
        if (da) dict.set(N('DA'), copier.copy(da));
        out.catalog.set(N('AcroForm'), out.context.register(dict));
        dr = out.context.obj({});
        dict.set(N('DR'), dr);
        keeper.dict = dict;
      }
      if (af.get(N('NeedAppearances')) === PDFBool.True) keeper.dict.set(N('NeedAppearances'), PDFBool.True);
      // ressources communes (polices…) : ajoutées si le nom n'existe pas encore
      const srcDr = af.lookupMaybe(N('DR'), PDFDict);
      if (srcDr) {
        for (const [k, v] of srcDr.entries()) {
          const sub = srcDr.lookupMaybe(k, PDFDict);
          if (!sub) { if (!dr.get(k)) dr.set(k, copier.copy(v)); continue; }
          let mine = dr.lookupMaybe(k, PDFDict);
          if (!mine) { mine = out.context.obj({}); dr.set(k, mine); }
          for (const [kk, vv] of sub.entries()) if (!mine.get(kk)) mine.set(kk, copier.copy(vv));
        }
      }
      const mine = new Set();
      for (let i = 0; i < list.size(); i++) {
        const ref = copier.copy(list.get(i));
        const d = out.context.lookup(ref);
        if (d instanceof PDFDict) {
          const t = d.lookupMaybe(N('T'), PDFString, PDFHexString);
          const name = t ? t.decodeText() : '';
          if (name) {
            let nm = name;
            for (let k = 2; names.has(nm); k++) nm = `${name}_${k}`;
            if (nm !== name) d.set(N('T'), PDFHexString.fromText(nm));
            mine.add(nm);
          }
        }
        fields.push(ref);
      }
      mine.forEach((n) => names.add(n));
    } catch { keeper.lost = true; }
  };
  return keeper;
}
