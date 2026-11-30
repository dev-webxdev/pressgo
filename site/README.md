# PressGo · le site

Le convertisseur se fait **entièrement dans le navigateur** : le serveur ne reçoit jamais une image ni un PDF.
Le site est une petite appli **Laravel 13** (PHP 8.4) qui sert ces pages telles quelles, garde les messages
de « Nous écrire » et ajoute un **espace admin**, le même que celui de MediaManager.

## Ce qu'il y a dedans

| Partie | Adresse | Contenu |
|---|---|---|
| **Convertisseur** | `/` (et `/index.html`) | La page de toujours : 5 choix, conversion sur l'appareil, FAQ |
| **Nous écrire** | `/contact.html` | Le formulaire : le message arrive dans l'admin (Messages) |
| **Admin** | `/admin` | Tableau de bord, Statistiques, Messages, Bugs, Contenu du site |

`/statistiques.html` (l'ancienne page publique) mène maintenant à `/admin/statistiques`.
Une adresse inconnue ramène au convertisseur, comme avant.

### Le convertisseur (rien n'a changé pour les visiteurs)
- **5 cartes « Que veux-tu faire ? »** : photos iPhone → JPG, photo trop lourde, PDF trop lourd, un seul PDF, changer le format.
- Taille cible (500 Ko / 1 / 2 / 5 Mo) : la qualité est cherchée automatiquement, puis l'image est réduite si besoin.
- **PDF trop lourd** : « Garder le texte » (`pdf-slim.js`, dans un worker) ou « Compression maximale » (`pdf-raster.js`, pdf.js).
- Conversion dans 2 à 4 workers, photos redressées, lieu (GPS) toujours retiré, date gardée en option.
- Téléchargement en ZIP fait maison, image par image ou en PDF ; renommage facultatif.
- **Rien n'est perdu en actualisant** (photos gardées dans le navigateur, IndexedDB), thème Auto / Clair / Sombre, hors ligne (`sw.js`).
- L'app Windows (`../windows`, Tauri) embarque **les mêmes fichiers** (voir plus bas).

### L'espace admin (comme MediaManager)
- **Connexion** `/admin/connexion` : un seul compte, « Rester connecté », 5 essais par minute (et 20 par heure pour une même adresse).
- **Tableau de bord** : images converties, visites du site, lancements de l'app, téléchargements, messages et bugs à traiter.
- **Statistiques** (7 / 30 / 90 jours, 1 an) : images par jour, par choix et par façon de les recevoir, site ou app,
  visites par jour, parcours de l'app (téléchargements → installations → utilisateurs actifs), versions, pays,
  téléchargements de l'installateur par jour et par version. « Remettre à zéro » sans rien effacer chez GoatCounter ni GitHub.
- **Messages** : ceux de « Nous écrire » (site et app Windows), avec état (nouveau, en cours, réglé), note privée et « Répondre par e-mail ».
- **Bugs** : les issues GitHub de `dev-webxdev/pressgo`.
- **Contenu du site** : bandeau d'annonce, titre de l'accueil et questions fréquentes, sans toucher au code.
  Tant que rien n'est changé, le site affiche le texte d'origine.

## Comment c'est rangé

| Dossier / fichier | Rôle |
|---|---|
| `public/` | Les fichiers du convertisseur, servis directement par nginx : `favicon.ico` (icône de l'app Windows, demandée par Coolify et les navigateurs), `app.js`, `style.css`, `worker.js`, `convert-core.js`, `exif.js`, `zip.js`, `pdf*.js`, `store.js`, `stats.js`, `theme.js`, `common.js`, `contact.js`, `heic2any.min.js`, `sw.js`, `manifest.webmanifest`, `icon.svg`, `vendor/` (pdf-lib, pdf.js) |
| `resources/pages/` | `index.html` et `contact.html`, en HTML simple. Le site y ajoute le contenu de l'admin entre les repères `<!-- contenu:… -->` |
| `resources/views/site/` | Les morceaux ajoutés par le site : bandeau, titre, FAQ |
| `resources/views/admin/` | L'espace admin |
| `app/Services/Stats.php` | Lecture de GoatCounter et des téléchargements GitHub (la clé reste sur le serveur) |
| `app/Http/Middleware/` | `PageCache` (pages gardées en cache), `SecurityHeaders` (CSP et autres en-têtes) |
| `docker/nginx/` | Réglages nginx de l'image : en-têtes et cache des fichiers, comme l'ancien `nginx.conf` |
| `Dockerfile` | Image de mise en ligne (Coolify) |

**Où modifier quoi**

| Je veux changer… | Fichier |
|---|---|
| Un texte de la FAQ, le titre, le bandeau | Admin → **Contenu du site** (pas de code) |
| Le reste de l'accueil | `resources/pages/index.html` |
| La page « Nous écrire » | `resources/pages/contact.html` et `public/contact.js` |
| Le style | `public/style.css` |

> Après une modification de `public/`, change `VERSION` dans `public/sw.js` : les visiteurs reçoivent la nouvelle version hors ligne.

## L'app Windows
`../windows/copy-web.mjs` copie `public/*.js|css|svg|webmanifest`, `public/vendor/` et `resources/pages/*.html`
dans l'app (sans `sw.js`). L'app affiche donc le texte d'origine (pas le bandeau ni le contenu changé dans l'admin).
Depuis l'app, « Nous écrire » envoie à `https://pressgo.webxdev.cloud/contact` (le site accepte l'adresse interne de l'app, `tauri.localhost`).

## Statistiques
`public/stats.js` envoie des chiffres anonymes à GoatCounter (`pressgo.goatcounter.com`), sans cookie, en respectant
« Ne pas me suivre » et le bouton de la FAQ : `/site`, `/installation/<version>`, `/app/<version>`,
`/images/<choix>/<site|app>/<nombre>`, `/telechargement/<méthode>/<site|app>`. Jamais une photo, un nom ou une adresse.
L'admin lit ces chiffres côté serveur avec une clé « Read statistics » (`GOATCOUNTER_TOKEN`), jamais envoyée au navigateur.
Les téléchargements viennent de GitHub (fichiers `PressGo_Setup.exe` des versions publiées) ; le site note le total chaque jour
(`php artisan stats:releve`, et à chaque visite de la page Statistiques) pour en tirer les téléchargements par jour.

## Lancer en local
```bash
composer install
cp .env.example .env && php artisan key:generate
php artisan migrate
php artisan admin:creer
php artisan serve --port=8770
```
Puis ouvre http://localhost:8770 (et http://localhost:8770/admin).
Les tests : `php artisan test` (ils tournent aussi sur GitHub à chaque demande de fusion, avec l'image Docker).

## Mise en ligne (Coolify)
Coolify construit le **`Dockerfile`** de ce dossier (PHP 8.4 + nginx, image `serversideup/php:8.4-fpm-nginx`).

- **Base Directory** : `/site` · **Build Pack** : Dockerfile · **Port** : **8080** (avant : 80).
- **Stockage persistant** : un volume sur **`/var/www/html/storage`** (la base SQLite `storage/app/database.sqlite`,
  les sessions de l'admin et le cache y restent entre deux mises en ligne).
- **Variables** :

| Variable | Valeur |
|---|---|
| `APP_KEY` | clé générée une fois : `php artisan key:generate --show` |
| `APP_ENV` / `APP_DEBUG` | `production` / `false` |
| `APP_URL` | `https://pressgo.webxdev.cloud` |
| `GOATCOUNTER_TOKEN` | clé API GoatCounter avec la permission « Read statistics » |
| `GITHUB_TOKEN` | facultatif : relève la limite de GitHub (60 demandes par heure sans clé) |
| `TRUSTED_PROXIES` | adresses du relais (Coolify / Cloudflare), ou `*` si le site n'est joignable qu'à travers lui |
| `SESSION_SECURE_COOKIE` | `true` (site en https) |
| `DB_DATABASE` | facultatif : `/var/www/html/storage/app/database.sqlite` par défaut |

- **Commande après la mise en ligne** : `php artisan migrate --force`.
- **Compte admin** (une fois) : dans le terminal Coolify de l'appli, `php artisan admin:creer`.
- **Relevé quotidien** (facultatif) : une tâche planifiée Coolify `php artisan schedule:run` chaque minute
  (ou directement `php artisan stats:releve` une fois par jour, vers 23 h 55).
