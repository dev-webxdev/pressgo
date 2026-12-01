//! Mise à jour automatique depuis le dépôt GitHub public (même principe que MediaManager).
//! publier.ps1 → GitHub Actions compile et signe la version, puis met dans la branche « mises-a-jour » :
//!   latest.json (version, nouveautés, empreinte SHA-256 de l'exe) + latest.json.sig,
//!   pressgo.exe + pressgo.exe.sig.
//! L'appli vérifie la signature de latest.json (personne ne peut annoncer une fausse version), puis celle
//! de l'exe et son empreinte (c'est bien l'exe de CETTE version), et le met à la place de l'ancien.
//! Le prochain lancement ouvre la nouvelle version (ou tout de suite avec « Redémarrer »).
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

const RAW: &str = "https://raw.githubusercontent.com/dev-webxdev/pressgo/mises-a-jour/";
/// Clé publique de signature (la clé privée est dans le secret GitHub TAURI_SIGNING_PRIVATE_KEY).
const PUBKEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEJCMzg2MUNFMEE0RjlCNDIKUldSQ20wOEt6bUU0dTZObWI0aHdNOGxHQ1dhN2x6OUt5NnJlNlptdy9NbEVsb3ZDcm1JaEdSVGwK";
const UA: &str = "PressGo-updater";
/// Nouvelle version déjà mise en place pendant cette séance : on ne la retélécharge pas.
static DONE: AtomicBool = AtomicBool::new(false);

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
    /// empreinte SHA-256 (hexadécimal) de pressgo.exe
    sha256: String,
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

/// Comme fetch, en signalant l'avancement (octets reçus, taille totale si connue) au fil du téléchargement.
async fn fetch_progress(url: &str, mut on: impl FnMut(u64, u64)) -> Result<Vec<u8>, String> {
    let mut r = http().get(url).send().await.map_err(|e| e.to_string())?;
    r = r.error_for_status().map_err(|e| e.to_string())?;
    let total = r.content_length().unwrap_or(0);
    let mut out = Vec::with_capacity(total as usize);
    let mut last = 0u64;
    while let Some(chunk) = r.chunk().await.map_err(|e| e.to_string())? {
        out.extend_from_slice(&chunk);
        let done = out.len() as u64;
        // pas plus d'un signal tous les 256 Ko : la page n'est pas inondée
        if done - last >= 256 * 1024 || (total > 0 && done >= total) {
            last = done;
            on(done, total);
        }
    }
    Ok(out)
}

async fn fetch_text(url: &str) -> Result<String, String> {
    String::from_utf8(fetch(url).await?).map_err(|e| e.to_string())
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

fn sha256_hex(data: &[u8]) -> String {
    Sha256::digest(data).iter().map(|b| format!("{b:02x}")).collect()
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

/// Outil de Windows par son chemin complet (jamais un faux « reg.exe » trouvé ailleurs).
fn sys(tool: &str) -> PathBuf {
    let root = std::env::var_os("SystemRoot").map(PathBuf::from).filter(|p| p.is_absolute()).unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    root.join("System32").join(tool)
}

/// Ancien exe gardé par la dernière mise à jour : plus utile au lancement suivant.
pub fn cleanup() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = std::fs::remove_file(exe.with_extension("exe.old"));
        let _ = std::fs::remove_file(exe.with_extension("exe.new"));
    }
}

/// Lit et vérifie latest.json (signé) : la version annoncée vient forcément de la clé de PressGo.
async fn latest() -> Result<Latest, String> {
    let json = fetch(&format!("{RAW}latest.json")).await?;
    let sig = fetch_text(&format!("{RAW}latest.json.sig")).await?;
    verify(&json, &sig, PUBKEY)?;
    serde_json::from_slice(&json).map_err(|e| e.to_string())
}

pub async fn check(current: &str) -> Result<Option<UpdateMeta>, String> {
    if DONE.load(Ordering::Relaxed) || installed_exe().is_none() {
        return Ok(None);
    }
    let l = latest().await?;
    Ok(is_newer(&l.version, current).then(|| UpdateMeta { version: l.version, current: current.into(), notes: l.notes }))
}

/// Remplace l'exe en cours d'exécution (Windows autorise à renommer un exe lancé).
fn swap_exe(exe: &Path, bytes: &[u8]) -> Result<(), String> {
    let new = exe.with_extension("exe.new");
    let old = exe.with_extension("exe.old");
    std::fs::write(&new, bytes).map_err(|e| e.to_string())?;
    let _ = std::fs::remove_file(&old);
    if let Err(e) = std::fs::rename(exe, &old) {
        let _ = std::fs::remove_file(&new);
        return Err(e.to_string());
    }
    if let Err(e) = std::fs::rename(&new, exe) {
        let _ = std::fs::rename(&old, exe);
        let _ = std::fs::remove_file(&new);
        return Err(e.to_string());
    }
    Ok(())
}

/// Télécharge la nouvelle version, vérifie tout et la met en place. L'appli continue de tourner.
pub async fn install(current: &str, mut progress: impl FnMut(u64, u64)) -> Result<(), String> {
    let exe = installed_exe().ok_or("appli non installée")?;
    if DONE.load(Ordering::Relaxed) {
        return Ok(());
    }
    // on relit latest.json signé : la version et l'empreinte viennent de là, pas de la page
    let l = latest().await?;
    if !is_newer(&l.version, current) {
        return Err("pas de version plus récente".into());
    }
    let sig = fetch_text(&format!("{RAW}pressgo.exe.sig")).await?;
    let bytes = fetch_progress(&format!("{RAW}pressgo.exe"), &mut progress).await?;
    verify(&bytes, &sig, PUBKEY)?;
    if !sha256_hex(&bytes).eq_ignore_ascii_case(l.sha256.trim()) {
        return Err("l'exe ne correspond pas à la version annoncée".into());
    }
    let version = l.version.clone();
    // écriture du fichier et registre : hors du fil asynchrone
    tauri::async_runtime::spawn_blocking(move || {
        swap_exe(&exe, &bytes)?;
        DONE.store(true, Ordering::Relaxed);
        // Paramètres → Applications affiche la bonne version
        let mut c = std::process::Command::new(sys("reg.exe"));
        c.args(["add", r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\PressGo", "/v", "DisplayVersion", "/t", "REG_SZ", "/d", &version, "/f"]);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            c.creation_flags(0x0800_0000);
        }
        let _ = c.output();
        Ok::<(), String>(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Relance l'appli une seconde après sa fermeture. Le chemin passe par une variable d'environnement :
/// aucun caractère du chemin (apostrophes…) ne peut casser la commande.
pub fn relaunch_later() {
    let Ok(exe) = std::env::current_exe() else { return };
    let mut c = std::process::Command::new(sys(r"WindowsPowerShell\v1.0\powershell.exe"));
    c.env("PRESSGO_EXE", &exe);
    c.args(["-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-Command", "Start-Sleep -Milliseconds 1200; Start-Process -FilePath $env:PRESSGO_EXE"]);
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

    #[test]
    fn empreinte() {
        assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }

    #[test]
    fn outils_windows() {
        let p = sys(r"WindowsPowerShell\v1.0\powershell.exe");
        assert!(p.is_absolute());
        if cfg!(windows) {
            assert!(p.is_file() && sys("reg.exe").is_file());
        }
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
