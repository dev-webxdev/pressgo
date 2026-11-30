// Copie le site PressGo (../site) dans dist/ : l'app Windows embarque exactement le même code.
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'site');
const dist = join(here, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
const keep = /\.(html|js|css|svg|webmanifest)$/;
// pas utiles dans l'app : service hors ligne et page Statistiques (admin, sur le site seulement)
const skip = new Set(['sw.js', 'statistiques.html', 'statistiques.js']);
const files = readdirSync(src).filter((f) => keep.test(f) && !skip.has(f));
for (const f of files) cpSync(join(src, f), join(dist, f));
console.log(`PressGo : ${files.length} fichiers copiés dans dist/`);
