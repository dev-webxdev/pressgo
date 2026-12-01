// PressGo pour Windows : une fenêtre qui affiche le site PressGo (embarqué, aucun accès internet nécessaire).
// La conversion se fait dans la page, comme dans le navigateur. L'app ajoute seulement :
//   - l'enregistrement direct dans « Téléchargements » (sans fenêtre de téléchargement) ;
//   - l'ouverture du dossier à la fin ;
//   - les liens externes (webXdev, e-mail) ouverts dans le navigateur / la messagerie habituels.
mod update;

use std::io::Write;
use std::path::{Path, PathBuf};

use tauri::ipc::{InvokeBody, Request};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

/// Nom de fichier sûr pour Windows (sans dossier, sans caractères interdits ni noms réservés).
fn clean_name(raw: &str) -> String {
    let decoded = percent_encoding::percent_decode_str(raw).decode_utf8_lossy().to_string();
    let base = decoded.rsplit(['/', '\\']).next().unwrap_or("").trim();
    let mut s: String = base
        .chars()
        .map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { '_' } else { c })
        .collect();
    s = s.trim_matches(|c| c == '.' || c == ' ').to_string();
    if s.is_empty() {
        s = "image".into();
    }
    let stem = s.split('.').next().unwrap_or("").trim_end().to_uppercase();
    let numbered = |p: &str| stem.strip_prefix(p).is_some_and(|r| r.chars().count() == 1 && r.chars().all(|c| c.is_ascii_digit() || "¹²³".contains(c)));
    let reserved = ["CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$"].contains(&stem.as_str()) || numbered("COM") || numbered("LPT");
    if reserved {
        s = format!("_{s}");
    }
    // nom trop long : on raccourcit le début, en gardant l'extension
    if s.chars().count() > 150 {
        let (stem, ext) = s.rsplit_once('.').map(|(a, b)| (a.to_string(), format!(".{b}"))).unwrap_or((s.clone(), String::new()));
        s = stem.chars().take(150 - ext.chars().count().min(20)).collect::<String>() + &ext;
    }
    s
}

/// Seuls les fichiers que PressGo fabrique peuvent être enregistrés (jamais un .exe, .lnk, .hta…).
const ALLOWED: [&str; 7] = ["jpg", "jpeg", "png", "webp", "avif", "pdf", "zip"];
fn allowed(name: &str) -> bool {
    name.rsplit_once('.').is_some_and(|(_, e)| ALLOWED.contains(&e.to_ascii_lowercase().as_str()))
}

/// « photo.jpg », sinon « photo (2).jpg », « photo (3).jpg »… : on n'écrase jamais un fichier.
fn free_path(dir: &Path, name: &str) -> PathBuf {
    let first = dir.join(name);
    if !first.exists() {
        return first;
    }
    let (stem, ext) = match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    };
    (2..).map(|n| dir.join(format!("{stem} ({n}){ext}"))).find(|p| !p.exists()).unwrap()
}

/// Reçoit le fichier converti (octets bruts) et l'écrit dans « Téléchargements ». Renvoie le chemin.
#[tauri::command]
fn save_file(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("contenu manquant".into());
    };
    let name = request
        .headers()
        .get("x-name")
        .and_then(|v| v.to_str().ok())
        .map(clean_name)
        .unwrap_or_else(|| "image".into());
    if !allowed(&name) {
        return Err("type de fichier refusé".into());
    }
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // create_new : si deux fichiers du même nom arrivent en même temps, on prend le numéro suivant.
    for _ in 0..20 {
        let path = free_path(&dir, &name);
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut f) => {
                f.write_all(data).map_err(|e| e.to_string())?;
                return Ok(path.to_string_lossy().into_owned());
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("aucun nom de fichier libre".into())
}

/// Montre le fichier dans l'Explorateur (seulement dans « Téléchargements »).
#[tauri::command]
fn reveal(app: AppHandle, path: String) -> Result<(), String> {
    let dir = app.path().download_dir().and_then(|d| Ok(d.canonicalize()?)).map_err(|e| e.to_string())?;
    let p = PathBuf::from(&path).canonicalize().map_err(|_| "chemin refusé".to_string())?;
    if !p.starts_with(&dir) || !p.is_file() {
        return Err("chemin refusé".into());
    }
    app.opener().reveal_item_in_dir(p).map_err(|e| e.to_string())
}

/// Nouvelle version sur GitHub ? (null sinon, ou hors ligne)
#[tauri::command]
async fn check_update(app: AppHandle) -> Result<Option<update::UpdateMeta>, String> {
    update::check(&app.package_info().version.to_string()).await
}

/// Télécharge, vérifie et met en place la nouvelle version (active au prochain lancement).
/// La version vient de latest.json signé, jamais de la page.
#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    let current = app.package_info().version.to_string();
    // avancement du téléchargement pour la barre de la page : (octets reçus, taille totale ou 0)
    let a = app.clone();
    update::install(&current, move |done, total| {
        let _ = a.emit("update-progress", (done, total));
    })
    .await
}

/// « Redémarrer » : ferme PressGo et le rouvre aussitôt, en nouvelle version.
#[tauri::command]
fn restart_app(app: AppHandle) {
    update::relaunch_later();
    app.exit(0);
}

/// Liens qu'on peut confier au navigateur ou à la messagerie de l'utilisateur.
fn external_ok(url: &Url) -> bool {
    matches!(url.scheme(), "https" | "mailto")
}

/// Les pages de l'app elle-même (tout le reste s'ouvre dans le navigateur de l'utilisateur).
fn is_local(url: &Url) -> bool {
    match url.scheme() {
        "tauri" | "blob" | "data" | "about" => true,
        "http" | "https" => url.host_str() == Some("tauri.localhost"),
        _ => false,
    }
}

pub fn run() {
    tauri::Builder::default()
        // Un 2e lancement ramène la fenêtre déjà ouverte au lieu d'en ouvrir une autre.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![save_file, reveal, check_update, install_update, restart_app])
        .setup(|app| {
            update::cleanup();
            let nav = app.handle().clone();
            let popup = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("PressGo")
                .inner_size(1180.0, 860.0)
                .min_inner_size(760.0, 560.0)
                .center()
                // Laisse la page gérer le glisser-déposer (voile violet, dossiers entiers).
                .disable_drag_drop_handler()
                .on_navigation(move |url| {
                    if is_local(url) {
                        return true;
                    }
                    if external_ok(url) {
                        let _ = nav.opener().open_url(url.as_str(), None::<&str>);
                    }
                    false
                })
                .on_new_window(move |url, _features| {
                    if external_ok(&url) {
                        let _ = popup.opener().open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("PressGo n'a pas pu démarrer");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn noms_surs() {
        assert_eq!(clean_name("Vacances%20003.jpg"), "Vacances 003.jpg");
        assert_eq!(clean_name("..%2F..%2Fwindows%2Fevil.exe"), "evil.exe");
        assert_eq!(clean_name("a%3Ab%3F.png"), "a_b_.png");
        assert_eq!(clean_name("CON.jpg"), "_CON.jpg");
        assert_eq!(clean_name("conout$.png"), "_conout$.png");
        assert_eq!(clean_name("COM¹.zip"), "_COM¹.zip");
        assert_eq!(clean_name("photo:secret.jpg"), "photo_secret.jpg", "pas de flux NTFS caché");
        let long = clean_name(&format!("{}.jpg", "a".repeat(400)));
        assert!(long.ends_with(".jpg") && long.chars().count() <= 150);
    }

    #[test]
    fn seulement_des_images() {
        assert!(allowed("photo.JPG") && allowed("doc.pdf") && allowed("tout.zip"));
        assert!(!allowed("virus.exe") && !allowed("raccourci.lnk") && !allowed("page.hta") && !allowed("sans_extension"));
    }

    #[test]
    fn liens_externes() {
        assert!(external_ok(&Url::parse("https://webxdev.cloud").unwrap()));
        assert!(external_ok(&Url::parse("mailto:webxdev90@gmail.com").unwrap()));
        assert!(!external_ok(&Url::parse("file:///C:/Windows/System32/calc.exe").unwrap()));
        assert!(!external_ok(&Url::parse("search-ms:query=x").unwrap()));
        assert!(!external_ok(&Url::parse("http://exemple.com").unwrap()));
        assert_eq!(clean_name("..."), "image");
    }

    #[test]
    fn jamais_ecraser() {
        let dir = std::env::temp_dir().join(format!("pressgo-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("photo.jpg"), b"x").unwrap();
        assert_eq!(free_path(&dir, "photo.jpg"), dir.join("photo (2).jpg"));
        assert_eq!(free_path(&dir, "autre.jpg"), dir.join("autre.jpg"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn liens_locaux() {
        assert!(is_local(&Url::parse("http://tauri.localhost/contact.html").unwrap()));
        assert!(!is_local(&Url::parse("https://webxdev.cloud").unwrap()));
        assert!(!is_local(&Url::parse("mailto:a@b.c").unwrap()));
    }
}
