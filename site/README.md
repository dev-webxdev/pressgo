# PressGo · le site

Tout se passe **dans le navigateur** : le serveur ne reçoit jamais une image.
Le NAS sert seulement des fichiers statiques (environ 100 Ko, ~30 Ko compressés ; les bibliothèques PDF, ~2,3 Mo, ne sont chargées que si on allège un PDF).

## Ce que fait PressGo
- **5 cartes « Que veux-tu faire ? »** : photos iPhone → JPG, photo trop lourde, PDF trop lourd, un seul PDF, changer le format.
  En mode iPhone, la fenêtre « Ouvrir » montre d'abord les photos HEIC (sur ordinateur).
- Taille cible (500 Ko / 1 / 2 / 5 Mo) : la qualité est cherchée automatiquement, puis l'image est réduite si besoin.
- **PDF trop lourd** : taille cible 1 / 2 / 5 / 10 Mo, le meilleur réglage qui passe est cherché automatiquement
  (sinon : la version la plus légère possible, et on le dit). Deux méthodes :
  - « Garder le texte » (`pdf-slim.js`, dans un worker) : texte et dessins intacts ; les photos JPEG (DCTDecode) et
    RVB / gris 8 bits (FlateDecode) sont réduites selon leur taille affichée sur la page (200 ppp au plus), réencodées
    en JPG et remplacées seulement si elles deviennent plus légères. CMJN, masques, JBIG2, JPX… ne sont pas touchés.
    Infos cachées retirées (sauf le titre), objets inutiles supprimés, enregistrement en flux d'objets.
  - « Compression maximale » (`pdf-raster.js`, pdf.js) : chaque page devient une image JPG (150 ppp au plus) ; le texte n'est plus sélectionnable.
  - PDF protégé ou abîmé : message clair. Résultat pas plus léger : on garde l'original (« déjà optimisé »).
  - Un PDF déposé dans un autre choix fait passer tout seul sur « Mon PDF est trop lourd ».
- Conversion dans 2 à 4 workers en parallèle : la page reste fluide.
- Photos redressées automatiquement, fond au choix pour les images transparentes.
- Le lieu (GPS) et les infos cachées sont toujours retirés ; la date de prise de vue est gardée en option (JPG).
- Téléchargement : « Tout dans un seul fichier » (ZIP fait maison) ou « Chaque image à part ».
  Renommage facultatif : nom actuel, date de la photo, ou un nom + numéro.
- PDF fait maison (une page A4 par image, ordre réglable).
- Glisser-déposer avec voile plein écran, dossier entier, Ctrl+V pour coller une capture.
- Une photo déjà dans la liste n'est pas ajoutée deux fois.
- **Rien n'est perdu en actualisant** : les photos d'origine sont gardées dans le navigateur (IndexedDB) ;
  elles reviennent toutes seules (moins de 2 h) ou sur demande (jusqu'à 7 jours). « Tout effacer » les retire.
- Bouton « Réessayer » sur une image qui n'a pas pu être lue.
- Thème Auto / Clair / Sombre (bouton en haut à droite), hors ligne.
- **Deux versions seulement : le site et l'app Windows** (pas d'app iPhone ni Android).
  L'app Windows (`../pressgo-windows`, Tauri) embarque le même code ; les fichiers vont directement dans « Téléchargements ».
- Page **Nous écrire** (`contact.html`) : le message part par le service de contact webXdev (`contact.webxdev.cloud`),
  avec un repli e-mail / copie si le service ne répond pas.

## Fichiers
| Fichier | Rôle |
|---|---|
| `index.html`, `style.css`, `app.js` | La page et sa logique |
| `worker.js`, `convert-core.js` | Conversion (en arrière-plan) |
| `exif.js`, `zip.js`, `pdf.js` | Date de la photo, ZIP et PDF faits maison |
| `pdf-slim.js`, `pdf-slim-worker.js`, `pdf-raster.js` | PDF trop lourd : « Garder le texte » (worker) et « Compression maximale » |
| `vendor/` | pdf-lib **1.17.1** (MIT) et pdfjs-dist **4.10.38** (Apache-2.0, version « legacy », plus compatible), avec leurs licences |
| `store.js` | Garde les photos sur l'appareil (actualisation) |
| `theme.js` | Thème clair / sombre |
| `contact.html`, `contact.js` | Page « Nous écrire » |
| `heic2any.min.js` | Décodeur des photos iPhone (heic2any 0.0.4, MIT), hébergé ici |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | Hors ligne, icône |
| `nginx.conf`, `Dockerfile` | Déploiement (Coolify) |

## Déployer sur Coolify
**Dockerfile (conseillé)** : en-têtes de sécurité, cache et erreurs 404 réglés.
Coolify → New Resource → le dépôt `dev-webxdev/pressgo` → Base Directory : **/site** → Build Pack : **Dockerfile**. L'image est `nginx:alpine` + `nginx.conf`.
Le Dockerfile copie tous les `*.html *.js *.css *.svg`, le manifeste et le dossier `vendor/` : un nouveau fichier est pris en compte tout seul.

## Tester en local
Dans **ce dossier** (pas ton dossier personnel) :
```
python -m http.server 8770 --bind 127.0.0.1
```
puis ouvre http://localhost:8770 (pas l'adresse `[::]` affichée par Python).

## À faire avant la mise en ligne
- **Service de contact** : autoriser l'adresse de PressGo (ex. `https://pressgo.webxdev.cloud`) dans le CORS de `contact.webxdev.cloud`,
  et accepter le champ `site: "PressGo"`. Sans ça, la page « Nous écrire » propose l'e-mail à la place.
- Le décodeur HEIC est hébergé avec le site. Il a besoin de `'unsafe-eval'` dans la CSP (il crée du code à la volée).
- Licence : le décodeur HEIC embarque libheif et libde265 (LGPL) ; le HEVC est couvert par des brevets → le décodeur natif (Safari) passe en premier.
- Tester sur de vraies photos iPhone (HEIC) et vérifier que le décodeur marche avec la CSP (pas d'`unsafe-eval`).
- Après chaque déploiement : changer `VERSION` dans `sw.js` pour forcer la mise à jour hors ligne.

## Bibliothèques PDF (`vendor/`)
Versions figées, copiées depuis npm (seulement les fichiers utiles au navigateur) :
- `pdf-lib.min.js` = `pdf-lib@1.17.1/dist/pdf-lib.esm.min.js` (ligne `sourceMappingURL` retirée), licence `LICENSE-pdf-lib.md`.
- `pdfjs.min.js` et `pdfjs.worker.min.js` = `pdfjs-dist@4.10.38/legacy/build/pdf.min.mjs` et `pdf.worker.min.mjs`, licence `LICENSE-pdfjs.txt`.
  Renommés en `.js` pour que nginx, le Dockerfile et l'app Windows les servent comme les autres scripts.
  La 4.10.38 garde le décodeur JPEG 2000 en JavaScript (les versions 5+ demandent des fichiers WebAssembly en plus).
- Pas de `cmaps/` ni `standard_fonts/` : les polices non intégrées sont remplacées par celles du système
  (rare ; un PDF asiatique sans polices intégrées peut mal s'afficher en « Compression maximale »).
- Chargées à la demande, puis gardées hors ligne par `sw.js`. La CSP actuelle suffit (scripts et workers `'self'`).

## App Windows
Le code est dans `../windows`. Le bouton « Télécharger pour Windows » mène à la dernière version
publiée sur GitHub (Releases) : rien à mettre dans ce dossier.
