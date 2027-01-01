//! Opening local files and running bookmark commands (TOOL-09, step 3, moved from lib.rs unchanged): a bookmark's or an
//! attachment's path is classified by the file itself (native13::classify) and opened, shown in its folder or refused,
//! always behind a native confirmation; a bookmark command runs only after the same confirmation. Loaded by lib.rs
//! (`mod local_open`); its commands are listed there as `local_open::…`. What the question shows is checked first
//! (native13::shown_as_is, command_line). Tests: native13's classify tests and what_a_question_shows,
//! app/test/wave5-big.smoke.js (bookmark_run), app/test/redteam-client.smoke.js RTC-05.

use super::*;

// Super Productivity-style bookmarks (js/wave5-big.js). The web app asks once per bookmark; this shell also shows a native
// confirmation every time, so nothing opens or runs without the person seeing the exact target here.

/// Round 10 (N8): open a local file or folder after checking the actual file, not its label (native13::classify):
/// documents, media and folders open with the default app; programs, scripts, shortcuts, bundles, installers and unknown
/// types are shown in their folder instead; network and device paths are refused. Always behind a native confirmation.
#[cfg(desktop)]
pub(crate) async fn open_local(app: &AppHandle, path: &str, title: &str) -> Result<bool, String> {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    let raw = path.trim().to_string();
    if native13::classify_str(&raw) == OpenKind::Refuse {
        return Err("Network and device paths can't be opened from Trellis. Copy the file to this computer first.".into());
    }
    let expanded = if let Some(rest) = raw.strip_prefix("~/") {
        std::env::var("HOME")
            .or_else(|_| std::env::var("USERPROFILE"))
            .map_or_else(|_| PathBuf::from(&raw), |h| PathBuf::from(h).join(rest))
    } else {
        PathBuf::from(&raw)
    };
    if raw.is_empty() || !expanded.is_absolute() {
        return Err("Use a full path".into());
    }
    if !expanded.exists() {
        return Err("That file or folder doesn't exist on this computer".into());
    }
    let kind = native13::classify(&expanded);
    if kind == OpenKind::Refuse {
        return Err("Network and device paths can't be opened from Trellis. Copy the file to this computer first.".into());
    }
    let shown = std::fs::canonicalize(&expanded).unwrap_or(expanded);
    if !native13::shown_as_is(&shown.to_string_lossy(), 4096) {
        return Err("This path has hidden characters or line breaks, so Trellis can't show you what it would open".into());
    }
    let msg = if kind == OpenKind::Reveal {
        format!(
            "This kind of file can run programs or is of an unknown type, so Trellis will show it in its folder instead of opening it.\n\n{}",
            shown.display()
        )
    } else {
        format!("Open this file or folder?\n\n{}", shown.display())
    };
    let ok = app
        .dialog()
        .message(msg)
        .title(title)
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancel)
        .blocking_show();
    if !ok {
        return Ok(false);
    }
    if kind == OpenKind::Reveal {
        tauri_plugin_opener::reveal_item_in_dir(&shown).map_err(|e| e.to_string())?;
    } else {
        tauri_plugin_opener::open_path(&shown, None::<&str>).map_err(|e| e.to_string())?;
    }
    Ok(true)
}

#[cfg(desktop)]
#[tauri::command]
pub(crate) async fn bookmark_open_path(app: AppHandle, path: String) -> Result<bool, String> {
    open_local(&app, &path, "Trellis bookmark").await
}

/// Round 10 (N8): a task's file link or local attachment path; the same checks as bookmarks.
#[cfg(desktop)]
#[tauri::command]
pub(crate) async fn attachment_open_path(app: AppHandle, path: String) -> Result<bool, String> {
    open_local(&app, &path, "Trellis attachment").await
}

/// Round 10 (N8): what opening this path would do ("open", "reveal" or "refuse"), for the web app's notice.
#[tauri::command]
pub(crate) fn path_open_kind(path: String) -> OpenKind {
    native13::classify(Path::new(path.trim()))
}

#[cfg(desktop)]
#[tauri::command]
pub(crate) async fn bookmark_run(app: AppHandle, program: String, args: Vec<String>) -> Result<bool, String> {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    let program = program.trim().to_string();
    if program.is_empty() || args.len() > 64 {
        return Err("Enter a command".into());
    }
    let Some(shown) = native13::command_line(&program, &args) else {
        return Err("This command is too long or has hidden characters, so Trellis can't show you what it would run".into());
    };
    let ok = app
        .dialog()
        .message(format!("Run this command?\n\n{}\n\nIt runs with your account's permissions.", shown))
        .title("Trellis bookmark")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancel)
        .blocking_show();
    if !ok {
        return Ok(false);
    }
    std::process::Command::new(&program)
        .args(&args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(true)
}

#[cfg(not(desktop))]
#[tauri::command]
pub(crate) fn bookmark_open_path(_path: String) -> Result<bool, String> {
    Err("Not available on this device".into())
}

#[cfg(not(desktop))]
#[tauri::command]
pub(crate) fn attachment_open_path(_path: String) -> Result<bool, String> {
    Err("Not available on this device".into())
}

#[cfg(not(desktop))]
#[tauri::command]
pub(crate) fn bookmark_run(_program: String, _args: Vec<String>) -> Result<bool, String> {
    Err("Not available on this device".into())
}
