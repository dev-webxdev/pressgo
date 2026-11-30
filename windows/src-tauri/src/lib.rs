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
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder};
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
    let stem = s.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = ["CON", "PRN", "AUX", "NUL"].contains(&stem.as_str())
        || (stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT")) && stem.as_bytes()[3].is_ascii_digit());
    if reserved {
        s = format!("_{s}");
    }
    s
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
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    let p = PathBuf::from(&path);
    if !p.starts_with(&dir) || !p.exists() {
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
#[tauri::command]
async fn install_update(version: String) -> Result<(), String> {
    update::install(&version).await
}

/// « Redémarrer » : ferme PressGo et le rouvre aussitôt, en nouvelle version.
#[tauri::command]
fn restart_app(app: AppHandle) {
    update::relaunch_later();
    app.exit(0);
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
                    let _ = nav.opener().open_url(url.as_str(), None::<&str>);
                    false
                })
                .on_new_window(move |url, _features| {
                    let _ = popup.opener().open_url(url.as_str(), None::<&str>);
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
