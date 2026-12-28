//! The sync folder (TOOL-09, step 3, moved from lib.rs unchanged): the folder the person picks once, the `trellis-sync`
//! folder inside it and the `trellis-sync-*.json` files the web app lists, reads, writes and removes there, by name only
//! (`valid_sync_name`), never by path. Loaded by lib.rs (`mod sync_folder`); its commands are listed there as
//! `sync_folder::…`. Tests: the `valid_sync_name` test in lib.rs, app/test/redteam-client.smoke.js RTC-05.

use super::*;

pub(crate) fn sync_dir(state: &AppState) -> Result<PathBuf, String> {
    // the config lock is not held over the directory creation below
    let base = state.config.locked().sync_folder.clone().ok_or("No sync folder chosen")?;
    let base = PathBuf::from(base);
    let dir = if base.file_name().is_some_and(|n| n == SYNC_SUBDIR) {
        base
    } else {
        base.join(SYNC_SUBDIR)
    };
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

pub(crate) fn valid_sync_name(name: &str) -> bool {
    let stem = name.strip_prefix("trellis-sync-").and_then(|s| s.strip_suffix(".json"));
    matches!(stem, Some(s) if !s.is_empty() && s.len() <= 80 && !s.starts_with('.') && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.'))
}

#[tauri::command]
pub(crate) async fn sync_folder_pick(app: AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = app.dialog().file().set_title("Choose a folder for Trellis sync").blocking_pick_folder();
    let Some(path) = picked else { return Ok(None) };
    let path = path.into_path().map_err(|e| e.to_string())?;
    let s = path.to_string_lossy().to_string();
    let state = app.state::<AppState>();
    let cfg = {
        let mut c = state.config.locked();
        c.sync_folder = Some(s.clone());
        c.clone()
    };
    save_json(&app, "desktop.json", &cfg)?;
    Ok(Some(s))
}

#[tauri::command]
pub(crate) fn sync_folder_get(state: tauri::State<'_, AppState>) -> Option<String> {
    state.config.locked().sync_folder.clone()
}

#[tauri::command]
pub(crate) fn sync_folder_clear(app: AppHandle, state: tauri::State<'_, AppState>) -> Result<(), String> {
    let cfg = {
        let mut c = state.config.locked();
        c.sync_folder = None;
        c.clone()
    };
    save_json(&app, "desktop.json", &cfg)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SyncFile {
    name: String,
    modified_ms: i64,
}

#[tauri::command]
pub(crate) fn sync_folder_list(state: tauri::State<'_, AppState>) -> Result<Vec<SyncFile>, String> {
    let dir = sync_dir(&state)?;
    let mut out: Vec<SyncFile> = std::fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            if !valid_sync_name(&name) {
                return None;
            }
            let modified_ms = e
                .metadata()
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map_or(0, |d| d.as_millis() as i64);
            Some(SyncFile { name, modified_ms })
        })
        .collect();
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

#[tauri::command]
pub(crate) fn sync_folder_remove(state: tauri::State<'_, AppState>, name: String) -> Result<(), String> {
    if !valid_sync_name(&name) {
        return Err("Invalid sync file name".into());
    }
    let p = sync_dir(&state)?.join(name);
    match std::fs::remove_file(p) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub(crate) fn sync_folder_read(state: tauri::State<'_, AppState>, name: String) -> Result<Option<String>, String> {
    if !valid_sync_name(&name) {
        return Err("Invalid sync file name".into());
    }
    let p = sync_dir(&state)?.join(name);
    if !p.exists() {
        return Ok(None);
    }
    std::fs::read_to_string(p).map(Some).map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn sync_folder_write(state: tauri::State<'_, AppState>, name: String, contents: String) -> Result<(), String> {
    if !valid_sync_name(&name) {
        return Err("Invalid sync file name".into());
    }
    write_atomic(&sync_dir(&state)?.join(name), contents.as_bytes()).map_err(|e| e.to_string())
}
