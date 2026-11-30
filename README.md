<p align="center"><img src="site/icon.svg" width="96" alt=""></p>
<h1 align="center">PressGo</h1>
<p align="center"><b>Tes photos, prêtes en un clic.</b><br>Gratuit · Sans compte · Sans pub · Rien n'est envoyé sur internet</p>
<p align="center"><a href="https://pressgo.webxdev.cloud">Utiliser PressGo en ligne</a> · <a href="https://github.com/dev-webxdev/pressgo/releases/latest/download/PressGo_Setup.exe">Télécharger pour Windows</a> · <a href="presentation/PressGo.mp4">Voir la vidéo (1 min)</a></p>

---

## Ce que fait PressGo
- **Mes photos iPhone ne s'ouvrent pas** → elles deviennent des JPG, qui s'ouvrent partout.
- **Ma photo est trop lourde** → elle passe sous 500 Ko, 1, 2 ou 5 Mo, sans l'abîmer.
- **Je veux un seul PDF** → plusieurs photos ou scans réunis, dans l'ordre choisi.
- **Changer le format** → JPG, PNG, WebP, AVIF.

Tout se passe **sur ton ordinateur** : tes photos ne quittent jamais ton appareil.
Le lieu (GPS) est retiré automatiquement. Glisse un dossier entier, compare avant/après,
télécharge tout dans un seul fichier ou image par image.

## Deux façons de l'utiliser
| | |
|---|---|
| **Sur le site** | Rien à installer, ça marche dans le navigateur (et même sans internet une fois ouvert). |
| **App Windows** | Un installateur aux couleurs de PressGo. Les fichiers vont directement dans « Téléchargements ». |

Pas d'app iPhone ni Android.

L'app Windows **se met à jour toute seule** : au lancement, elle regarde s'il y a une nouvelle version sur GitHub,
la télécharge, vérifie sa signature et l'installe sans fenêtre.

## Publier une nouvelle version
```powershell
.\publier.ps1 -Notes "Ce qui change"
```
GitHub fabrique, signe et publie tout seul (environ 15 min). Les PressGo déjà installés se mettent à jour d'eux-mêmes.
La clé de signature est sur le PC (`%USERPROFILE%\.tauri\pressgo.key`) et dans le secret GitHub `TAURI_SIGNING_PRIVATE_KEY`.

## Dans ce dépôt
| Dossier | Contenu |
|---|---|
| [`site/`](site) | Le site PressGo (HTML/JS, sans framework) et son déploiement Coolify (Dockerfile + nginx). |
| [`windows/`](windows) | L'app Windows (Tauri) qui embarque le site, et son installateur moderne. `.\fabriquer.ps1` fabrique tout. |
| [`presentation/`](presentation) | La vidéo de présentation : page animée, rendu image par image, musique originale. |

## Statistiques
Comptage anonyme avec [GoatCounter](https://www.goatcounter.com) (sans cookie, comme MediaManager) : visites du site,
lancements de l'app, nombre d'images converties par choix. Jamais une photo, un nom ou une adresse.
Chacun peut le couper dans la FAQ (« Est-ce que PressGo compte quelque chose ? »).
Tableau de bord : la page **`/statistiques.html`** du site (clé d'accès GoatCounter « Read statistics »),
ou directement [pressgo.goatcounter.com](https://pressgo.goatcounter.com).

## Licence
Le code est public pour que chacun puisse vérifier ce que fait l'application. Voir [LICENSE](LICENSE).
Le décodeur des photos iPhone, [heic2any](https://github.com/alexcorvi/heic2any), est sous licence MIT.

---
<p align="center">Un outil <a href="https://webxdev.cloud">webXdev</a></p>
