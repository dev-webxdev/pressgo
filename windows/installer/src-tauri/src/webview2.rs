//! WebView2 (le moteur d'Edge) : PressGo et cet installateur en ont besoin pour afficher leur fenêtre.
//! Il est déjà là sur Windows 11 et Windows 10 à jour. S'il manque, on l'installe AVANT d'ouvrir la fenêtre
//! (sans lui, elle ne pourrait pas s'afficher) : petit installateur officiel de Microsoft, intégré à cet exe,
//! lancé sans fenêtre et sans rien demander. L'utilisateur n'a rien à faire.
use crate::{fresh_temp_dir, hidden, parse_reg_value, sys};
use std::path::Path;

/// Identifiant officiel de WebView2 (Evergreen) dans le registre.
const GUID: &str = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
/// Petit installateur officiel de Microsoft (« Evergreen bootstrapper ») : il télécharge la bonne version.
const BOOTSTRAPPER: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
/// Le même, intégré à la compilation (vide si la compilation ne l'a pas fourni).
static EMBEDDED: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/webview2.exe"));

/// Version notée dans « reg query … /v pv » (vide ou 0.0.0.0 = pas installé).
fn version_in(out: &str) -> Option<String> {
    parse_reg_value(out, "pv").filter(|v| v != "0.0.0.0")
}

/// WebView2 est-il installé (pour tout le PC ou pour cet utilisateur) ?
pub fn installed() -> bool {
    let keys = [
        format!(r"HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{GUID}"),
        format!(r"HKLM\SOFTWARE\Microsoft\EdgeUpdate\Clients\{GUID}"),
        format!(r"HKCU\Software\Microsoft\EdgeUpdate\Clients\{GUID}"),
    ];
    keys.iter().any(|k| {
        hidden(sys("reg"))
            .args(["query", k, "/v", "pv"])
            .output()
            .ok()
            .and_then(|o| version_in(&String::from_utf8_lossy(&o.stdout)))
            .is_some()
    })
}

#[cfg(windows)]
fn message(text: &str, kind: u32) -> i32 {
    use windows_sys::Win32::UI::WindowsAndMessaging::MessageBoxW;
    let w = |s: &str| s.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
    let (t, c) = (w(text), w("Installer PressGo"));
    unsafe { MessageBoxW(std::ptr::null_mut(), t.as_ptr(), c.as_ptr(), kind) }
}
#[cfg(not(windows))]
fn message(_: &str, _: u32) -> i32 {
    1
}

fn download_and_run(dir: &Path) -> bool {
    let setup = dir.join("MicrosoftEdgeWebview2Setup.exe");
    // d'abord la copie intégrée ; sinon téléchargement (curl.exe est fourni avec Windows 10 et 11)
    let got = (!EMBEDDED.is_empty() && std::fs::write(&setup, EMBEDDED).is_ok())
        || hidden(sys("curl"))
            .args(["-fsSL", "--retry", "2", "-o"])
            .arg(&setup)
            .arg(BOOTSTRAPPER)
            .status()
            .is_ok_and(|s| s.success())
            && setup.is_file();
    if !got {
        return false;
    }
    let _ = hidden(&setup).args(["/silent", "/install"]).status();
    installed()
}

/// À appeler au tout début : true si on peut ouvrir la fenêtre de l'installateur.
/// WebView2 manquant : installé tout de suite, en silence. Seul cas d'échec : pas de connexion internet
/// (le composant de Microsoft télécharge ses fichiers pendant l'installation).
pub fn ensure() -> bool {
    if installed() {
        return true;
    }
    let done = match fresh_temp_dir("pressgo-webview2") {
        Ok(dir) => {
            let ok = download_and_run(&dir);
            let _ = std::fs::remove_dir_all(&dir);
            ok
        }
        Err(_) => false,
    };
    if !done {
        const MB_OK: u32 = 0x0;
        const MB_ICONWARNING: u32 = 0x30;
        message(
            concat!(
                "L'installation n'a pas pu se terminer : un composant de Windows nécessaire à PressGo ",
                "n'a pas pu être installé.\n\n",
                "Vérifie que tu es connecté à internet, puis relance l'installation de PressGo."
            ),
            MB_OK | MB_ICONWARNING,
        );
    }
    done
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lit_la_version() {
        let out = "\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\...\r\n    pv    REG_SZ    158.0.4370.45\r\n\r\n";
        assert_eq!(version_in(out).as_deref(), Some("158.0.4370.45"));
        assert_eq!(version_in("    pv    REG_SZ    0.0.0.0"), None, "désinstallé");
        assert_eq!(version_in("    pv    REG_SZ    "), None);
        assert_eq!(version_in("ERREUR : clé introuvable"), None);
    }

    #[test]
    fn present_sur_ce_pc() {
        // sur la machine de compilation (Windows à jour), WebView2 est là
        if cfg!(windows) {
            assert!(installed());
        }
    }

    #[test]
    fn outils_par_chemin_complet() {
        let reg = sys("reg");
        assert!(reg.is_absolute() && reg.ends_with(r"System32\reg.exe"), "{reg:?}");
        if cfg!(windows) {
            assert!(reg.is_file());
        }
    }

    #[test]
    fn dossier_temporaire_neuf() {
        let a = fresh_temp_dir("pressgo-test").unwrap();
        let b = fresh_temp_dir("pressgo-test").unwrap();
        assert_ne!(a, b);
        let _ = std::fs::remove_dir_all(&a);
        let _ = std::fs::remove_dir_all(&b);
    }
}
