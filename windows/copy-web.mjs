// Copie le site PressGo (../site) dans dist/ : l'app Windows embarque exactement le même code.
// Le site est une appli Laravel : les scripts, styles et icônes sont dans site/public/,
// les pages (index.html, contact.html) dans site/resources/pages/ (le site y ajoute seulement le contenu réglé dans son admin),
// et leur version anglaise dans site/resources/pages/en/ (copiée dans dist/en/, choisie par lang.js).
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, '..', 'site', 'public');
const pages = join(here, '..', 'site', 'resources', 'pages');
const dist = join(here, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
const keep = /\.(html|js|css|svg|webmanifest)$/;
// pas utile dans l'app : service hors ligne (le site seul s'en sert)
const skip = new Set(['sw.js']);
const files = readdirSync(pub).filter((f) => keep.test(f) && !skip.has(f));
for (const f of files) cpSync(join(pub, f), join(dist, f));
const html = readdirSync(pages).filter((f) => f.endsWith('.html'));
for (const f of html) cpSync(join(pages, f), join(dist, f));
const en = readdirSync(join(pages, 'en')).filter((f) => f.endsWith('.html'));
mkdirSync(join(dist, 'en'));
for (const f of en) cpSync(join(pages, 'en', f), join(dist, 'en', f));
// Bibliothèques PDF (pdf-lib, pdf.js) et leurs licences, chargées par « Mon PDF est trop lourd ».
cpSync(join(pub, 'vendor'), join(dist, 'vendor'), { recursive: true });
console.log(`PressGo : ${files.length + html.length + en.length} fichiers + vendor/ copiés dans dist/`);
