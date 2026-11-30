// Intègre l'installateur PressGo (NSIS, fabriqué par « npx tauri build » dans ../..) dans l'exécutable.
// PG_SETUP = chemin de PressGo_x.y.z_x64-setup.exe ; PG_VERSION = x.y.z (fournis par fabriquer.ps1)
fn main() {
    println!("cargo:rerun-if-env-changed=PG_SETUP");
    println!("cargo:rerun-if-env-changed=PG_VERSION");
    let src = std::env::var("PG_SETUP").expect("PG_SETUP : chemin de l'installateur PressGo à intégrer");
    println!("cargo:rerun-if-changed={src}");
    let out = std::path::PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("setup.exe");
    std::fs::copy(&src, &out).expect("copie de l'installateur impossible");
    // Petit installateur officiel de WebView2 (Microsoft), intégré pour les rares PC où il manque.
    // PG_WEBVIEW2 = chemin de MicrosoftEdgeWebview2Setup.exe (téléchargé par GitHub Actions). Absent : fichier vide,
    // l'installateur le télécharge alors lui-même en cas de besoin.
    println!("cargo:rerun-if-env-changed=PG_WEBVIEW2");
    let wv = std::path::PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("webview2.exe");
    match std::env::var("PG_WEBVIEW2") {
        Ok(p) if !p.is_empty() => {
            println!("cargo:rerun-if-changed={p}");
            std::fs::copy(&p, &wv).expect("copie de l'installateur WebView2 impossible");
        }
        _ => std::fs::write(&wv, b"").expect("écriture impossible"),
    }
    let version = std::env::var("PG_VERSION").unwrap_or_else(|_| "0.0.0".into());
    println!("cargo:rustc-env=PG_VERSION={version}");
    tauri_build::build()
}
