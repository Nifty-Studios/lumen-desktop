//! The device's copy of Lumen's files (opened PDFs and Word documents, images): one file per
//! id in `<app data>/files`. The shared client decides what to keep; this only reads and writes.
//! Plain std::fs, so it works the same on Windows and Linux.

use std::path::PathBuf;
use tauri::ipc::{InvokeBody, Request, Response};

pub struct FilesDir(pub PathBuf);

/// Ids are uuids; anything else is refused so a path can never escape the folder.
fn path_for(dir: &FilesDir, id: &str) -> Result<PathBuf, String> {
    if id.is_empty() || id.len() > 80 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("bad file id".into());
    }
    Ok(dir.0.join(id))
}

/// Keeps the raw request body under the id in the `x-id` header.
#[tauri::command]
pub fn file_put(request: Request<'_>, dir: tauri::State<'_, FilesDir>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected raw bytes".into());
    };
    let id = request.headers().get("x-id").and_then(|v| v.to_str().ok()).ok_or("missing x-id header")?;
    std::fs::create_dir_all(&dir.0).map_err(|e| e.to_string())?;
    std::fs::write(path_for(&dir, id)?, bytes).map_err(|e| e.to_string())
}

/// The file's bytes, or an empty answer when this device doesn't have it.
#[tauri::command]
pub fn file_get(id: String, dir: tauri::State<'_, FilesDir>) -> Result<Response, String> {
    match std::fs::read(path_for(&dir, &id)?) {
        Ok(bytes) => Ok(Response::new(bytes)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Response::new(Vec::new())),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_ids_that_could_leave_the_folder() {
        let dir = FilesDir(PathBuf::from("files"));
        assert!(path_for(&dir, "0193a0b0-0000-7000-8000-000000000001").is_ok());
        for bad in ["", "../x", "a/b", r"a\b", "C:x", "."] {
            assert!(path_for(&dir, bad).is_err(), "{bad}");
        }
    }
}
