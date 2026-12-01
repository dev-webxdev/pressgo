// Service worker : la page marche hors ligne (pas utilisé dans l'app Windows).
const VERSION = 'wx-convert-v37';
const CORE = ['./', 'index.html', 'style.css', 'app.js', 'worker.js', 'convert-core.js', 'exif.js', 'zip.js', 'pdf.js', 'manifest.webmanifest', 'icon.svg', 'theme.js', 'contact.html', 'contact.js', 'store.js', 'stats.js', 'common.js', 'flux.js', 'pdf-slim.js', 'pdf-slim-worker.js', 'pdf-raster.js', 'pdf-merge.js', 'crop.js',
  // version anglaise (dossier en/) et choix de la langue
  'lang.js', 'en/', 'en/index.html', 'en/contact.html', 'manifest-en.webmanifest'];
// Les bibliothèques PDF (vendor/, ~2,3 Mo) ne sont pas préchargées : elles sont mises en cache la première fois
// qu'on allège un PDF, comme le décodeur HEIC. La première visite reste légère.

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('wx-convert-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);

  if (e.request.method !== 'GET') return;
  // espace admin du site (sa connexion, l'ancienne page Statistiques) : jamais gardé hors ligne, toujours demandé au serveur
  if (url.origin === location.origin && /^\/(admin|login|statistiques\.html)(\/|$)/.test(url.pathname)) return;

  // Fichiers du site (dont le décodeur HEIC et les bibliothèques PDF, mis en cache au premier usage) : d'abord le cache (rapide, hors ligne), mise à jour en arrière-plan.
  if (url.origin === location.origin) {
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const hit = await cache.match(e.request, { ignoreSearch: true });
      // « no-cache » : la mise à jour en arrière-plan redemande au serveur (jamais une vieille copie du navigateur)
      const net = fetch(e.request, { cache: 'no-cache' }).then((res) => (res.ok ? cache.put(e.request, res.clone()).then(() => res) : res)).catch(() => hit || Response.error());
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net;
    })());
  }
});
