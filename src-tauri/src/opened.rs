//! Files opened with Lumen from the system ("Open with", a double click once Lumen is the
//! chosen app): their paths arrive as arguments, on the first launch or on a second launch that
//! hands over to the running Lumen (single-instance). They wait here until the webview takes them
//! and asks what to do with each one (read it or edit it), as when a file is opened from inside.
//!
//! Only the paths handed over this way can be read back, so the webview can't read other files.

use std::collections::HashSet;
use std::path::Path;
use std::sync::Mutex;
use tauri::ipc::Response;
use tauri::{AppHandle, Emitter, Manager};

/// The kinds Lumen opens (the installer offers it for these).
const KINDS: [&str; 3] = ["pdf", "docx", "epub"];

#[derive(Default)]
pub struct Opened {
    waiting: Mutex<Vec<String>>,
    allowed: Mutex<HashSet<String>>,
}

/// The arguments that are files Lumen opens.
fn files_in<I: IntoIterator<Item = String>>(args: I) -> Vec<String> {
    args.into_iter()
        .skip(1)
        .filter(|a| !a.starts_with("--"))
        .filter(|a| {
            let p = Path::new(a);
            p.is_file()
                && p.extension()
                    .and_then(|e| e.to_str())
                    .is_some_and(|e| KINDS.contains(&e.to_ascii_lowercase().as_str()))
        })
        .collect()
}

/// Queues the files in these arguments; tells the webview when there are new ones.
pub fn receive<I: IntoIterator<Item = String>>(app: &AppHandle, args: I) {
    let files = files_in(args);
    if files.is_empty() {
        return;
    }
    let state = app.state::<Opened>();
    state.allowed.lock().unwrap().extend(files.iter().cloned());
    state.waiting.lock().unwrap().extend(files);
    let _ = app.emit("files-opened", ());
}

/// The files waiting to be opened (each is given once).
#[tauri::command]
pub fn opened_take(state: tauri::State<'_, Opened>) -> Vec<String> {
    std::mem::take(&mut *state.waiting.lock().unwrap())
}

/// The bytes of a file handed over by the system.
#[tauri::command]
pub fn opened_read(state: tauri::State<'_, Opened>, path: String) -> Result<Response, String> {
    if !state.allowed.lock().unwrap().contains(&path) {
        return Err("That file wasn't opened with Lumen.".into());
    }
    std::fs::read(&path).map(Response::new).map_err(|e| format!("Could not read {path}: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_only_files_lumen_opens() {
        let dir = std::env::temp_dir().join(format!("lumen-opened-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let book = dir.join("Book.EPUB");
        let note = dir.join("note.txt");
        std::fs::write(&book, b"x").unwrap();
        std::fs::write(&note, b"x").unwrap();
        let args = vec![
            "lumen.exe".to_string(),
            "--hidden".to_string(),
            book.to_string_lossy().into_owned(),
            note.to_string_lossy().into_owned(),
            dir.join("missing.pdf").to_string_lossy().into_owned(),
        ];
        assert_eq!(files_in(args), vec![book.to_string_lossy().into_owned()]);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
