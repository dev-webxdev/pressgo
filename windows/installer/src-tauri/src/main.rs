// Installateur moderne de PressGo (même principe que celui de MediaManager) :
// interface sur mesure aux couleurs de PressGo, installation silencieuse en arrière-plan.
// Le même exécutable, copié à côté de l'appli, sert aussi de désinstalleur (Paramètres → Applications).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod webview2;

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;

static SETUP: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/setup.exe"));
const VERSION: &str = env!("PG_VERSION");
const NO_WINDOW: u32 = 0x0800_0000;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

const APP_NAME: &str = "PressGo";
const APP_EXE: &str = "pressgo.exe";
const UNINSTALLER: &str = "Desinstaller PressGo.exe";
/// Données de l'appli (WebView2 : photos gardées en cours, thème, réglages) — dossier nommé d'après l'identifiant.
const DATA_DIR: &str = "cloud.webxdev.pressgo";
const UNINSTALL_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\PressGo";

/// Dossier d'installation par défaut (installation silencieuse « utilisateur courant »).
fn install_dir() -> PathBuf {
    PathBuf::from(std::env::var("LOCALAPPDATA").unwrap_or_default()).join(APP_NAME)
}

/// Dossier où l'appli est vraiment installée : celui noté dans le registre, sinon le dossier par défaut.
fn app_dir() -> PathBuf {
    reg_get("InstallLocation")
        .map(|v| PathBuf::from(v.trim().trim_matches('"')))
        .filter(|p| p.is_absolute() && p.join(APP_EXE).is_file())
        .unwrap_or_else(install_dir)
}

fn installed_exe() -> PathBuf {
    app_dir().join(APP_EXE)
}

fn uninstaller_exe() -> PathBuf {
    app_dir().join(UNINSTALLER)
}

/// Dossier qu'on peut vider sans risque : chemin complet, nommé « PressGo », jamais un dossier racine.
fn safe_to_empty(dir: &Path) -> bool {
    dir.is_absolute()
        && dir.file_name().is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case(APP_NAME))
        && dir.parent().is_some()
}

fn reg_get(name: &str) -> Option<String> {
    let o = hidden(sys("reg")).args(["query", UNINSTALL_KEY, "/v", name]).output().ok()?;
    parse_reg_value(&String::from_utf8_lossy(&o.stdout), name)
}

/// « ␣␣␣␣InstallLocation␣␣␣␣REG_SZ␣␣␣␣C:\…\PressGo » → « C:\…\PressGo »
pub(crate) fn parse_reg_value(out: &str, name: &str) -> Option<String> {
    out.lines().find_map(|l| {
        let rest = l.trim_start().strip_prefix(name)?;
        let (_, v) = rest.split_once("REG_SZ").or_else(|| rest.split_once("REG_EXPAND_SZ"))?;
        Some(v.trim().to_string()).filter(|v| !v.is_empty())
    })
}

/// Outil de Windows appelé par son chemin complet (System32) : un faux « reg.exe » posé à côté de
/// l'installateur (dans Téléchargements, par exemple) n'est jamais lancé à sa place.
pub(crate) fn sys(tool: &str) -> PathBuf {
    let root = std::env::var_os("SystemRoot").map(PathBuf::from).filter(|p| p.is_absolute()).unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    root.join("System32").join(format!("{tool}.exe"))
}

/// Dossier temporaire neuf, au nom impossible à deviner (jamais un dossier préparé à l'avance).
pub(crate) fn fresh_temp_dir(prefix: &str) -> std::io::Result<PathBuf> {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let dir = std::env::temp_dir().join(format!("{prefix}-{}-{nanos:x}", std::process::id()));
    std::fs::create_dir(&dir)?; // échoue si le dossier existe déjà
    Ok(dir)
}

pub(crate) fn hidden(program: impl AsRef<std::ffi::OsStr>) -> Command {
    let mut c = Command::new(program);
    #[cfg(windows)]
    c.creation_flags(NO_WINDOW);
    c
}

fn reg_set(name: &str, value: &str) {
    let _ = hidden(sys("reg")).args(["add", UNINSTALL_KEY, "/v", name, "/t", "REG_SZ", "/d", value, "/f"]).output();
}

/// Lancé avec « --uninstall » (depuis Paramètres → Applications de Windows) ?
fn uninstall_mode() -> bool {
    std::env::args().any(|a| a.eq_ignore_ascii_case("--uninstall"))
}

fn is_running() -> bool {
    hidden(sys("tasklist"))
        .args(["/FI", &format!("IMAGENAME eq {APP_EXE}"), "/NH"])
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_lowercase().contains(APP_EXE))
        .unwrap_or(false)
}

fn close_app() {
    if is_running() {
        let _ = hidden(sys("taskkill")).args(["/IM", APP_EXE, "/F"]).output();
        std::thread::sleep(std::time::Duration::from_millis(800));
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Info {
    version: String,
    /// "install" ou "uninstall"
    mode: String,
    installed: bool,
    size_mb: f64,
    running: bool,
}

#[tauri::command]
fn info() -> Info {
    Info {
        version: VERSION.into(),
        mode: if uninstall_mode() { "uninstall".into() } else { "install".into() },
        installed: installed_exe().exists(),
        size_mb: (SETUP.len() as f64 / 1e5).round() / 10.0,
        running: is_running(),
    }
}

/// Ferme PressGo s'il est ouvert, puis lance l'installateur intégré en mode silencieux.
#[tauri::command]
async fn install() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(|| {
        close_app();
        let dir = fresh_temp_dir("pressgo-setup").map_err(|e| e.to_string())?;
        let setup = dir.join("PressGo-setup.exe");
        std::fs::write(&setup, SETUP).map_err(|e| format!("Écriture impossible : {e}"))?;
        let status = hidden(&setup).arg("/S").status().map_err(|e| format!("Lancement impossible : {e}"));
        let _ = std::fs::remove_dir_all(&dir);
        let status = status?;
        if status.success() && installed_exe().exists() {
            // Windows (Paramètres → Applications) ouvrira notre désinstalleur, au même style que l'installateur.
            if let Ok(me) = std::env::current_exe() {
                if me != uninstaller_exe() && std::fs::copy(&me, uninstaller_exe()).is_ok() {
                    reg_set("UninstallString", &format!("\"{}\" --uninstall", uninstaller_exe().display()));
                }
            }
            reg_set("DisplayVersion", VERSION);
            reg_set("Publisher", "webXdev");
            Ok(())
        } else {
            Err(format!("L'installation n'a pas abouti (code {}).", status.code().unwrap_or(-1)))
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Désinstalle : ferme l'appli, lance le désinstalleur d'origine sans fenêtre, efface au besoin les données
/// de l'appli (photos gardées en cours, réglages), puis se supprime lui-même à la fermeture.
/// Les photos de l'utilisateur et ses fichiers convertis (« Téléchargements ») ne sont jamais touchés.
#[tauri::command]
async fn uninstall(delete_data: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        close_app();
        let dir = app_dir();
        let nsis = dir.join("uninstall.exe");
        if nsis.exists() {
            // « _?= » : s'exécute sur place et attend la fin ; doit être écrit tel quel, en dernier.
            let mut c = hidden(&nsis);
            #[cfg(windows)]
            c.raw_arg(format!("/S _?={}", dir.display()));
            let st = c.status().map_err(|e| e.to_string())?;
            if !st.success() {
                return Err(format!("La désinstallation n'a pas abouti ({}).", st.code().unwrap_or(-1)));
            }
        }
        let _ = hidden(sys("reg")).args(["delete", UNINSTALL_KEY, "/f"]).output();
        if delete_data {
            for base in ["APPDATA", "LOCALAPPDATA"] {
                if let Some(b) = std::env::var_os(base).map(PathBuf::from).filter(|b| b.is_absolute()) {
                    let _ = std::fs::remove_dir_all(b.join(DATA_DIR));
                }
            }
        }
        if !safe_to_empty(&dir) {
            return Ok(());
        }
        let me = std::env::current_exe().ok();
        for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            let p = e.path();
            if me.as_ref().is_some_and(|m| m.eq(&p)) {
                continue;
            }
            let _ = if p.is_dir() { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) };
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Le désinstalleur se supprime une fois fermé (un programme ouvert ne peut pas s'effacer lui-même).
fn remove_self_later() {
    let Ok(me) = std::env::current_exe() else { return };
    // seulement la copie posée à côté de l'appli (jamais l'installateur téléchargé)
    if !me.file_name().is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case(UNINSTALLER)) {
        return;
    }
    let Some(dir) = me.parent().map(PathBuf::from) else { return };
    // « rmdir » sans /s : le dossier n'est enlevé que s'il est vide
    let cmd = format!("ping 127.0.0.1 -n 3 > nul & del /f /q \"{}\" & rmdir \"{}\"", me.display(), dir.display());
    let mut c = hidden(sys("cmd"));
    #[cfg(windows)]
    c.raw_arg(format!("/C \"{cmd}\""));
    let _ = c.spawn();
}

#[tauri::command]
fn launch() -> Result<(), String> {
    Command::new(installed_exe()).spawn().map(|_| ()).map_err(|e| format!("Impossible d'ouvrir PressGo : {e}"))
}

fn main() {
    // WebView2 manquant : on l'installe d'abord (sinon la fenêtre ne pourrait pas s'ouvrir)
    if !webview2::ensure() {
        return;
    }
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![info, install, uninstall, launch])
        .build(tauri::generate_context!())
        .expect("erreur au lancement de l'installateur")
        .run(|_, e| {
            if let tauri::RunEvent::Exit = e {
                if uninstall_mode() && !installed_exe().exists() {
                    remove_self_later();
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry_value_is_read() {
        let out = "\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PressGo\r\n    InstallLocation    REG_SZ    \"D:\\Apps\\PressGo\"\r\n\r\n";
        assert_eq!(parse_reg_value(out, "InstallLocation").as_deref(), Some(r#""D:\Apps\PressGo""#));
        assert_eq!(parse_reg_value(out, "DisplayVersion"), None);
        assert_eq!(parse_reg_value("ERREUR : valeur introuvable", "InstallLocation"), None);
    }

    #[test]
    fn only_a_pressgo_folder_is_emptied() {
        assert!(safe_to_empty(Path::new(r"C:\Users\a\AppData\Local\PressGo")));
        assert!(safe_to_empty(Path::new(r"D:\pressgo")));
        assert!(!safe_to_empty(Path::new("PressGo")), "chemin relatif");
        assert!(!safe_to_empty(Path::new(r"C:\Users\a\Desktop")));
        assert!(!safe_to_empty(Path::new(r"C:\")));
    }
}
