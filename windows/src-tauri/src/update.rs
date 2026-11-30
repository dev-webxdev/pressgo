//! Mise à jour automatique depuis le dépôt GitHub public (même principe que MediaManager).
//! publier.ps1 → GitHub Actions compile et signe la version, puis met dans la branche « mises-a-jour » :
//!   latest.json (numéro de version + nouveautés), pressgo.exe et sa signature pressgo.exe.sig.
//! L'appli lit latest.json au démarrage ; si c'est plus récent, elle télécharge le nouvel exe, vérifie
//! sa signature (clé ci-dessous) et le met à la place de l'ancien. Le prochain lancement ouvre la
//! nouvelle version (ou tout de suite avec « Redémarrer »). Aucune fenêtre d'installation.
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

const RAW: &str = "https://raw.githubusercontent.com/dev-webxdev/pressgo/mises-a-jour/";
/// Clé publique de signature (la clé privée est dans le secret GitHub TAURI_SIGNING_PRIVATE_KEY).
const PUBKEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEJCMzg2MUNFMEE0RjlCNDIKUldSQ20wOEt6bUU0dTZObWI0aHdNOGxHQ1dhN2x6OUt5NnJlNlptdy9NbEVsb3ZDcm1JaEdSVGwK";
const UA: &str = "PressGo-updater";

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateMeta {
    pub version: String,
    pub current: String,
    pub notes: String,
}

#[derive(Deserialize)]
struct Latest {
    version: String,
    #[serde(default)]
    notes: String,
}

fn http() -> reqwest::Client {
    reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(15))
        .timeout(std::time::Duration::from_secs(300))
        .user_agent(UA)
        .build()
        .unwrap_or_default()
}

async fn fetch(url: &str) -> Result<Vec<u8>, String> {
    let r = http().get(url).send().await.map_err(|e| e.to_string())?;
    let r = r.error_for_status().map_err(|e| e.to_string())?;
    Ok(r.bytes().await.map_err(|e| e.to_string())?.to_vec())
}

/// « 1.2.10 » → (1, 2, 10) ; un morceau illisible compte pour 0.
fn parse(v: &str) -> (u64, u64, u64) {
    let mut it = v.trim().trim_start_matches('v').split('.').map(|p| p.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse().unwrap_or(0));
    (it.next().unwrap_or(0), it.next().unwrap_or(0), it.next().unwrap_or(0))
}

pub fn is_newer(candidate: &str, current: &str) -> bool {
    parse(candidate) > parse(current)
}

/// Vérifie la signature minisign (format des signatures Tauri : base64 du fichier .sig).
fn verify(data: &[u8], sig_b64: &str, pubkey_b64: &str) -> Result<(), String> {
    use base64::Engine;
    let b64 = base64::engine::general_purpose::STANDARD;
    let pk = String::from_utf8(b64.decode(pubkey_b64.trim()).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let pk = minisign_verify::PublicKey::decode(&pk).map_err(|e| format!("clé publique : {e}"))?;
    let sig = String::from_utf8(b64.decode(sig_b64.trim()).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let sig = minisign_verify::Signature::decode(&sig).map_err(|e| format!("signature : {e}"))?;
    pk.verify(data, &sig, true).map_err(|e| format!("signature invalide : {e}"))
}

/// Seule une appli installée (dossier avec le désinstalleur) se remplace elle-même :
/// jamais une version de développement ou un exe lancé depuis le dossier de compilation.
fn installed_exe() -> Option<PathBuf> {
    if cfg!(debug_assertions) {
        return None;
    }
    let exe = std::env::current_exe().ok()?;
    exe.parent()?.join("uninstall.exe").is_file().then_some(exe)
}

/// Ancien exe gardé par la dernière mise à jour : plus utile au lancement suivant.
pub fn cleanup() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = std::fs::remove_file(exe.with_extension("exe.old"));
        let _ = std::fs::remove_file(exe.with_extension("exe.new"));
    }
}

pub async fn check(current: &str) -> Result<Option<UpdateMeta>, String> {
    if installed_exe().is_none() {
        return Ok(None);
    }
    let latest: Latest = serde_json::from_slice(&fetch(&format!("{RAW}latest.json")).await?).map_err(|e| e.to_string())?;
    Ok(is_newer(&latest.version, current).then(|| UpdateMeta { version: latest.version, current: current.into(), notes: latest.notes }))
}

/// Remplace l'exe en cours d'exécution (Windows autorise à renommer un exe lancé).
fn swap_exe(exe: &Path, bytes: &[u8]) -> Result<(), String> {
    let new = exe.with_extension("exe.new");
    let old = exe.with_extension("exe.old");
    std::fs::write(&new, bytes).map_err(|e| e.to_string())?;
    let _ = std::fs::remove_file(&old);
    std::fs::rename(exe, &old).map_err(|e| e.to_string())?;
    if let Err(e) = std::fs::rename(&new, exe) {
        let _ = std::fs::rename(&old, exe);
        return Err(e.to_string());
    }
    Ok(())
}

/// Télécharge la nouvelle version, vérifie sa signature et la met en place. L'appli continue de tourner.
pub async fn install(version: &str) -> Result<(), String> {
    let exe = installed_exe().ok_or("appli non installée")?;
    let sig = String::from_utf8(fetch(&format!("{RAW}pressgo.exe.sig")).await?).map_err(|e| e.to_string())?;
    let bytes = fetch(&format!("{RAW}pressgo.exe")).await?;
    verify(&bytes, &sig, PUBKEY)?;
    swap_exe(&exe, &bytes)?;
    // Paramètres → Applications affiche la bonne version
    let mut c = std::process::Command::new("reg");
    c.args(["add", r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\PressGo", "/v", "DisplayVersion", "/t", "REG_SZ", "/d", version, "/f"]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    let _ = c.output();
    Ok(())
}

/// Relance l'appli une seconde après sa fermeture.
pub fn relaunch_later() {
    let Ok(exe) = std::env::current_exe() else { return };
    let exe = exe.to_string_lossy().replace('\'', "''");
    let script = format!("Start-Sleep -Milliseconds 1200; Start-Process -FilePath '{exe}'");
    let mut c = std::process::Command::new("powershell");
    c.args(["-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-Command", &script]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP : survit à la fermeture de l'appli
        c.creation_flags(0x0800_0000 | 0x0000_0200);
    }
    let _ = c.spawn();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions() {
        assert!(is_newer("1.0.1", "1.0.0"));
        assert!(is_newer("1.10.0", "1.9.9"));
        assert!(is_newer("v2.0.0", "1.99.99"));
        assert!(!is_newer("1.0.0", "1.0.0"));
        assert!(!is_newer("0.9.9", "1.0.0"));
    }

    /// Fichier signé avec la vraie clé : PG_SIG_TEST=chemin du fichier (le .sig à côté).
    #[test]
    #[ignore]
    fn vraie_signature_acceptee() {
        let p = std::env::var("PG_SIG_TEST").unwrap();
        let data = std::fs::read(&p).unwrap();
        let sig = std::fs::read_to_string(format!("{p}.sig")).unwrap();
        verify(&data, &sig, PUBKEY).unwrap();
        assert!(verify(b"autre contenu", &sig, PUBKEY).is_err());
    }

    #[test]
    fn mauvaise_signature_refusee() {
        // une signature qui n'est pas du base64 valide ne passe jamais
        assert!(verify(b"exe", "pas une signature", PUBKEY).is_err());
    }
}
