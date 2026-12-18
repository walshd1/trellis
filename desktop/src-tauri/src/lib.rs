//! Trellis desktop shell (Tauri v2).
//!
//! The web app in `dist/web-desktop` does all task logic. This crate adds what a browser
//! can't do: a tray icon that keeps Trellis running when the window is closed, a reminder
//! scheduler that fires OS notifications on time, a global quick-capture shortcut and
//! window, `trellis://` deep links, launch at login, a scoped sync folder, native HTTP
//! (no CORS) for WebDAV / Google Drive / ICS / AI providers, secrets in the OS keychain,
//! an OAuth loopback listener, an optional local capture endpoint (off by default) and document conversion with a
//! locally installed LibreOffice (src/office.rs).
//! Round 10 (wave D): window options and the tray tooltip, safe opening of local files, a local REST API answered by the
//! web app, and pushing tasks to a device calendar (src/native13.rs pure parts, src/devcal.rs calendars).
//! Step P7a: direct sync between paired devices on the local network (src/p2p_lan.rs; off by default).

use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::net::{IpAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_notification::NotificationExt;

mod devcal; // round 10 (201): Evolution Data Server (Linux) / Calendar (macOS)
mod native13; // round 10: window options, tray text, file classification, local API checks, pushed-event text
mod net_fetch; // the guarded native HTTP: http_request, fetch_ics and their address checks (TOOL-09)
mod office; // local LibreOffice conversion (office_status, office_convert)
mod p2p_lan; // step P7a: direct sync on the local network (mDNS discovery, a TCP listener; opaque bytes only)
use native13::{LocalApiConfig, OpenKind, WindowPrefs};
#[cfg(test)]
use net_fetch::*; // the address checks, for the unit tests below

/// Lock a mutex and go on if a thread panicked while it held the lock (clean code audit TOOL-19). The data is taken back
/// as it was, instead of every later command panicking on the poisoned lock until the app restarts. Every lock in this
/// crate goes through it (`.locked()`, never `.locked()`); tested by `tests::locked_survives_a_poisoned_lock`.
pub(crate) trait LockExt<T> {
    fn locked(&self) -> std::sync::MutexGuard<'_, T>;
}
impl<T> LockExt<T> for Mutex<T> {
    fn locked(&self) -> std::sync::MutexGuard<'_, T> {
        self.lock().unwrap_or_else(|e| e.into_inner())
    }
}

const KEYCHAIN_SERVICE: &str = "app.trellis.tasks";
const DEFAULT_SHORTCUT: &str = "CommandOrControl+Shift+Space";
const SYNC_SUBDIR: &str = "Trellis Sync";

/* ---------------------------------------------------------------- state */

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reminder {
    pub id: String,
    pub task_id: String,
    pub title: String,
    #[serde(default)]
    pub body: String,
    pub at_ms: i64,
}

#[derive(Default, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DesktopConfig {
    sync_folder: Option<String>,
    shortcut: Option<String>,
    /// Hosts the person approved for native HTTP (http, local network, or sending data); see guarded_fetch.
    #[serde(default)]
    trusted_hosts: Option<Vec<String>>,
    /// Hosts the person approved as calendar-feed sources: fetch_ics reads them (GET, iCalendar bodies only); approving
    /// one does not open http_request to it.
    #[serde(default)]
    trusted_feed_hosts: Option<Vec<String>>,
    /// Round 10 (301): close button, tray icon and window frame (read through native13::parse_window_prefs).
    #[serde(default)]
    window: Option<serde_json::Value>,
    /// Round 10 (249): the local REST API (off by default; token and port stay on this device).
    #[serde(default)]
    local_api: Option<LocalApiConfig>,
}

#[derive(Default)]
struct CaptureServer {
    stop: Option<Arc<AtomicBool>>,
    port: u16,
    token: String,
}

#[derive(Default)]
struct ApiServer {
    stop: Option<Arc<AtomicBool>>,
    port: u16,
}

struct ApiReply {
    status: u16,
    headers: HashMap<String, String>,
    body: String,
}

#[derive(Default)]
struct AppState {
    api: Mutex<ApiServer>,
    api_pending: Mutex<HashMap<String, std::sync::mpsc::Sender<ApiReply>>>,
    api_ready: AtomicBool,
    api_rate: Mutex<Option<native13::RateLimiter>>,
    active_frame: Mutex<String>,
    summary_item: Mutex<Option<MenuItem<tauri::Wry>>>,
    reminders: Mutex<Vec<Reminder>>,
    fired: Mutex<HashSet<String>>,
    config: Mutex<DesktopConfig>,
    capture: Mutex<CaptureServer>,
    quitting: AtomicBool,
    // SP-FD08: the current quit request (request_quit), whether one is open (asked and not yet answered with stay) and
    // whether the page said it is asking about it
    quit_req: AtomicU64,
    quit_open: AtomicBool,
    quit_wait: AtomicBool,
    net_denied: Mutex<HashSet<String>>,
    net_ask: Mutex<()>,
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn data_file(app: &AppHandle, name: &str) -> Option<PathBuf> {
    let dir = app.path().app_data_dir().ok()?;
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir.join(name))
}

/// A settings file of the app data folder: missing → the default (first start); unreadable or damaged → an error.
fn load_json<T: for<'de> Deserialize<'de> + Default>(app: &AppHandle, name: &str) -> Result<T, String> {
    match data_file(app, name) {
        Some(p) => read_json_file(&p),
        None => Err(format!("could not read {name}: no app data folder")),
    }
}

/// Write a settings file of the app data folder (atomically) → the error when it could not be written.
fn save_json<T: Serialize>(app: &AppHandle, name: &str, value: &T) -> Result<(), String> {
    let p = data_file(app, name).ok_or_else(|| format!("could not save {name}: no app data folder"))?;
    write_json_file(&p, value)
}

/// Read a JSON file: missing → `T::default()`; unreadable → an error; damaged (not valid JSON for T) → an error, and the
/// file is kept aside as `<name>.damaged-<ms>.json` so that the next save does not overwrite what may still be recovered.
fn read_json_file<T: for<'de> Deserialize<'de> + Default>(p: &Path) -> Result<T, String> {
    let s = match std::fs::read_to_string(p) {
        Ok(s) => s,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(T::default()),
        Err(e) => return Err(format!("could not read {}: {e}", p.display())),
    };
    serde_json::from_str(&s).map_err(|e| {
        let aside = p.with_extension(format!("damaged-{}.json", now_ms()));
        let kept = match std::fs::rename(p, &aside) {
            Ok(()) => format!("kept as {}", aside.display()),
            Err(r) => format!("could not keep it aside: {r}"),
        };
        format!("{} is damaged ({e}); {kept}", p.display())
    })
}

/// Write value as pretty JSON to p, atomically → the error when it could not be written.
fn write_json_file<T: Serialize>(p: &Path, value: &T) -> Result<(), String> {
    let s = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    write_atomic(p, s.as_bytes()).map_err(|e| format!("could not save {}: {e}", p.display()))
}

fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(&tmp, path)
}

/* ---------------------------------------------------------------- windows */

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn open_capture(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("capture") {
        let _ = w.show();
        let _ = w.set_focus();
        return;
    }
    let _ = WebviewWindowBuilder::new(app, "capture", WebviewUrl::App("capture.html".into()))
        .title("Quick capture")
        .inner_size(460.0, 132.0)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .center()
        .focused(true)
        .build();
}

/* ---------------------------------------------------------------- reminders */

/// Replace the scheduled reminder list (pushed by platform.js after every task save).
#[tauri::command]
fn set_reminders(app: AppHandle, state: tauri::State<'_, AppState>, items: Vec<Reminder>) -> Result<usize, String> {
    let n = items.len();
    *state.reminders.locked() = items.clone();
    save_json(&app, "reminders.json", &items)?;
    Ok(n)
}

#[tauri::command]
fn notify(app: AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification().builder().title(title).body(body).show().map_err(|e| e.to_string())
}

fn scheduler(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(10));
        let state = app.state::<AppState>();
        let now = now_ms();
        let due: Vec<Reminder> = {
            let list = state.reminders.locked();
            let mut fired = state.fired.locked();
            let due: Vec<Reminder> = list
                .iter()
                .filter(|r| r.at_ms <= now && r.at_ms > now - 15 * 60_000 && !fired.contains(&r.id))
                .cloned()
                .collect();
            for r in &due {
                fired.insert(r.id.clone());
            }
            if fired.len() > 2000 {
                let live: HashSet<&String> = list.iter().map(|r| &r.id).collect();
                fired.retain(|id| live.contains(id));
            }
            due
        };
        for r in due {
            let _ = app
                .notification()
                .builder()
                .title(&r.title)
                .body(if r.body.is_empty() { "Trellis Tasks" } else { &r.body })
                .show();
            let _ = app.emit_to("main", "trellis://reminder-fired", &r);
        }
    });
}

/* ---------------------------------------------------------------- secrets (OS keychain) */

#[cfg(desktop)]
#[tauri::command]
fn secret_set(key: String, value: String) -> Result<(), String> {
    keyring::Entry::new(KEYCHAIN_SERVICE, &key)
        .and_then(|e| e.set_password(&value))
        .map_err(|e| e.to_string())
}

#[cfg(desktop)]
#[tauri::command]
fn secret_get(key: String) -> Result<Option<String>, String> {
    match keyring::Entry::new(KEYCHAIN_SERVICE, &key).and_then(|e| e.get_password()) {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(desktop)]
#[tauri::command]
fn secret_delete(key: String) -> Result<(), String> {
    match keyring::Entry::new(KEYCHAIN_SERVICE, &key).and_then(|e| e.delete_credential()) {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/* ---------------------------------------------------------------- sync folder (scoped) */

fn sync_dir(state: &AppState) -> Result<PathBuf, String> {
    let cfg = state.config.locked();
    let base = cfg.sync_folder.clone().ok_or("No sync folder chosen")?;
    let base = PathBuf::from(base);
    let dir = if base.file_name().map(|n| n == SYNC_SUBDIR).unwrap_or(false) {
        base
    } else {
        base.join(SYNC_SUBDIR)
    };
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn valid_sync_name(name: &str) -> bool {
    let stem = name.strip_prefix("trellis-sync-").and_then(|s| s.strip_suffix(".json"));
    matches!(stem, Some(s) if !s.is_empty() && s.len() <= 80 && !s.starts_with('.') && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.'))
}

#[tauri::command]
async fn sync_folder_pick(app: AppHandle) -> Result<Option<String>, String> {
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
fn sync_folder_get(state: tauri::State<'_, AppState>) -> Option<String> {
    state.config.locked().sync_folder.clone()
}

#[tauri::command]
fn sync_folder_clear(app: AppHandle, state: tauri::State<'_, AppState>) -> Result<(), String> {
    let cfg = {
        let mut c = state.config.locked();
        c.sync_folder = None;
        c.clone()
    };
    save_json(&app, "desktop.json", &cfg)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncFile {
    name: String,
    modified_ms: i64,
}

#[tauri::command]
fn sync_folder_list(state: tauri::State<'_, AppState>) -> Result<Vec<SyncFile>, String> {
    let dir = sync_dir(&state)?;
    let mut out: Vec<SyncFile> = std::fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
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
                .map(|d| d.as_millis() as i64)
                .unwrap_or(0);
            Some(SyncFile { name, modified_ms })
        })
        .collect();
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

#[tauri::command]
fn sync_folder_remove(state: tauri::State<'_, AppState>, name: String) -> Result<(), String> {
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
fn sync_folder_read(state: tauri::State<'_, AppState>, name: String) -> Result<Option<String>, String> {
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
fn sync_folder_write(state: tauri::State<'_, AppState>, name: String, contents: String) -> Result<(), String> {
    if !valid_sync_name(&name) {
        return Err("Invalid sync file name".into());
    }
    write_atomic(&sync_dir(&state)?.join(name), contents.as_bytes()).map_err(|e| e.to_string())
}

/* ---------------------------------------------------------------- native HTTP: src/net_fetch.rs */

/* ---------------------------------------------------------------- tiny HTTP helpers (loopback only) */

struct MiniRequest {
    method: String,
    target: String,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

fn read_request(stream: &mut TcpStream) -> Option<MiniRequest> {
    read_request_max(stream, 256 * 1024).ok()
}

/// Read one request; a declared body larger than `max` is refused (Err(413)) before any of it is read.
fn read_request_max(stream: &mut TcpStream, max: usize) -> Result<MiniRequest, u16> {
    read_request_inner(stream, max).ok_or(400).and_then(|r| r)
}

fn read_request_inner(stream: &mut TcpStream, max: usize) -> Option<Result<MiniRequest, u16>> {
    stream.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    let mut buf = Vec::new();
    let mut tmp = [0u8; 4096];
    let header_end;
    loop {
        let n = stream.read(&mut tmp).ok()?;
        if n == 0 {
            return None;
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = i + 4;
            break;
        }
        if buf.len() > 64 * 1024 {
            return None;
        }
    }
    let head = String::from_utf8_lossy(&buf[..header_end]).to_string();
    let mut lines = head.split("\r\n");
    let mut first = lines.next()?.split_whitespace();
    let method = first.next()?.to_string();
    let target = first.next()?.to_string();
    let headers: HashMap<String, String> = lines
        .filter_map(|l| l.split_once(':'))
        .map(|(k, v)| (k.trim().to_ascii_lowercase(), v.trim().to_string()))
        .collect();
    let declared: usize = headers.get("content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
    if declared > max {
        return Some(Err(413));
    }
    let len = declared;
    let mut body = buf[header_end..].to_vec();
    while body.len() < len {
        let n = stream.read(&mut tmp).ok()?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&tmp[..n]);
    }
    body.truncate(len);
    Some(Ok(MiniRequest { method, target, headers, body }))
}

fn respond(stream: &mut TcpStream, status: &str, ctype: &str, body: &str) {
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n{body}",
        body.len()
    );
}

fn query_param(target: &str, key: &str) -> Option<String> {
    let q = target.split_once('?')?.1;
    url::form_urlencoded::parse(q.as_bytes()).find(|(k, _)| k == key).map(|(_, v)| v.to_string())
}

fn random_token() -> String {
    (0..32).map(|_| format!("{:x}", rand::random::<u8>() & 0xf)).collect()
}

/* ---------------------------------------------------------------- OAuth loopback (Google desktop sign-in) */

/// Listen once on 127.0.0.1:<random port> for the OAuth redirect; the full redirect URL is
/// emitted to the main window as `trellis://oauth`. Returns the port.
#[tauri::command]
fn oauth_loopback(app: AppHandle) -> Result<u16, String> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    std::thread::spawn(move || {
        let started = Instant::now();
        while started.elapsed() < Duration::from_secs(300) {
            match listener.accept() {
                Ok((mut s, _)) => {
                    let _ = s.set_nonblocking(false);
                    let Some(req) = read_request(&mut s) else { continue };
                    if !req.target.starts_with("/oauth2redirect") {
                        respond(&mut s, "404 Not Found", "text/plain", "Not found");
                        continue;
                    }
                    respond(&mut s, "200 OK", "text/html; charset=utf-8", "<!doctype html><meta charset=utf-8><title>Trellis</title><body style=\"font:16px system-ui;padding:40px\"><h1>Signed in</h1><p>You can close this tab and go back to Trellis.</p></body>");
                    let _ = app.emit_to("main", "trellis://oauth", format!("http://127.0.0.1:{port}{}", req.target));
                    show_main(&app);
                    return;
                }
                Err(_) => std::thread::sleep(Duration::from_millis(150)),
            }
        }
    });
    Ok(port)
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    let u = url::Url::parse(&url).map_err(|e| e.to_string())?;
    if u.scheme() != "https" && u.scheme() != "http" {
        return Err("Only web links can be opened".into());
    }
    tauri_plugin_opener::open_url(u.as_str(), None::<&str>).map_err(|e| e.to_string())
}

/* ---------------------------------------------------------------- project bookmarks: files and commands */
// Super Productivity-style bookmarks (js/wave5-big.js). The web app asks once per bookmark; this shell also shows a native
// confirmation every time, so nothing opens or runs without the person seeing the exact target here.

/// Round 10 (N8): open a local file or folder after checking the actual file, not its label (native13::classify):
/// documents, media and folders open with the default app; programs, scripts, shortcuts, bundles, installers and unknown
/// types are shown in their folder instead; network and device paths are refused. Always behind a native confirmation.
#[cfg(desktop)]
async fn open_local(app: &AppHandle, path: &str, title: &str) -> Result<bool, String> {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    let raw = path.trim().to_string();
    if native13::classify_str(&raw) == OpenKind::Refuse {
        return Err("Network and device paths can't be opened from Trellis. Copy the file to this computer first.".into());
    }
    let expanded = if let Some(rest) = raw.strip_prefix("~/") {
        std::env::var("HOME")
            .or_else(|_| std::env::var("USERPROFILE"))
            .map(|h| PathBuf::from(h).join(rest))
            .unwrap_or_else(|_| PathBuf::from(&raw))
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
    let shown = std::fs::canonicalize(&expanded).unwrap_or(expanded.clone());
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
async fn bookmark_open_path(app: AppHandle, path: String) -> Result<bool, String> {
    open_local(&app, &path, "Trellis bookmark").await
}

/// Round 10 (N8): a task's file link or local attachment path; the same checks as bookmarks.
#[cfg(desktop)]
#[tauri::command]
async fn attachment_open_path(app: AppHandle, path: String) -> Result<bool, String> {
    open_local(&app, &path, "Trellis attachment").await
}

/// Round 10 (N8): what opening this path would do ("open", "reveal" or "refuse"), for the web app's notice.
#[tauri::command]
fn path_open_kind(path: String) -> OpenKind {
    native13::classify(Path::new(path.trim()))
}

#[cfg(desktop)]
#[tauri::command]
async fn bookmark_run(app: AppHandle, program: String, args: Vec<String>) -> Result<bool, String> {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    let program = program.trim().to_string();
    if program.is_empty() || args.len() > 64 {
        return Err("Enter a command".into());
    }
    let shown = std::iter::once(program.clone()).chain(args.iter().cloned()).collect::<Vec<_>>().join(" ");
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
fn bookmark_open_path(_path: String) -> Result<bool, String> {
    Err("Not available on this device".into())
}

#[cfg(not(desktop))]
#[tauri::command]
fn attachment_open_path(_path: String) -> Result<bool, String> {
    Err("Not available on this device".into())
}

#[cfg(not(desktop))]
#[tauri::command]
fn bookmark_run(_program: String, _args: Vec<String>) -> Result<bool, String> {
    Err("Not available on this device".into())
}

/* ---------------------------------------------------------------- local capture endpoint (off by default) */

#[derive(Serialize)]
struct CaptureInfo {
    running: bool,
    port: u16,
    token: String,
}

fn handle_capture(app: &AppHandle, token: &str, mut s: TcpStream) {
    let Some(req) = read_request(&mut s) else { return };
    // NET-04: exact Host (127.0.0.1:<port> or localhost:<port>), no Origin, constant-time token check (native13::capture_check)
    let port = s.local_addr().map(|a| a.port()).unwrap_or(0);
    let bearer = req.headers.get("authorization").and_then(|v| v.strip_prefix("Bearer ")).map(str::to_string);
    let supplied = bearer.or_else(|| query_param(&req.target, "token")).unwrap_or_default();
    if let Err((status, body)) = native13::capture_check(
        req.headers.get("host").map(|v| v.as_str()),
        req.headers.contains_key("origin"),
        port,
        &supplied,
        token,
    ) {
        respond(&mut s, status, "application/json", body);
        return;
    }
    let path = req.target.split('?').next().unwrap_or("");
    match (req.method.as_str(), path) {
        ("GET", "/health") => respond(&mut s, "200 OK", "application/json", "{\"ok\":true,\"app\":\"trellis\"}"),
        ("POST", "/capture") | ("GET", "/capture") => {
            let text = if req.method == "GET" {
                query_param(&req.target, "text").unwrap_or_default()
            } else {
                let raw = String::from_utf8_lossy(&req.body).to_string();
                let is_json = req.headers.get("content-type").map(|c| c.contains("json")).unwrap_or(false);
                if is_json {
                    serde_json::from_str::<serde_json::Value>(&raw)
                        .ok()
                        .and_then(|v| v.get("text").and_then(|t| t.as_str()).map(str::to_string))
                        .unwrap_or_default()
                } else {
                    raw
                }
            };
            let text = text.trim().chars().take(10_000).collect::<String>();
            if text.is_empty() {
                respond(&mut s, "400 Bad Request", "application/json", "{\"error\":\"text is required\"}");
                return;
            }
            let _ = app.emit_to("main", "trellis://capture", serde_json::json!({ "text": text, "source": "http" }));
            respond(&mut s, "202 Accepted", "application/json", "{\"ok\":true}");
        }
        _ => respond(&mut s, "404 Not Found", "application/json", "{\"error\":\"not found\"}"),
    }
}

#[tauri::command]
fn capture_server_start(app: AppHandle, state: tauri::State<'_, AppState>, port: Option<u16>, token: Option<String>) -> Result<CaptureInfo, String> {
    let mut cs = state.capture.locked();
    if let Some(stop) = cs.stop.take() {
        stop.store(true, Ordering::SeqCst);
    }
    let listener = TcpListener::bind(("127.0.0.1", port.unwrap_or(0))).map_err(|e| e.to_string())?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let real_port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let token = token.filter(|t| t.len() >= 16).unwrap_or_else(random_token);
    let stop = Arc::new(AtomicBool::new(false));
    let (stop2, token2, app2) = (stop.clone(), token.clone(), app.clone());
    std::thread::spawn(move || {
        while !stop2.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((s, _)) => {
                    let _ = s.set_nonblocking(false);
                    handle_capture(&app2, &token2, s);
                }
                Err(_) => std::thread::sleep(Duration::from_millis(150)),
            }
        }
    });
    *cs = CaptureServer {
        stop: Some(stop),
        port: real_port,
        token: token.clone(),
    };
    Ok(CaptureInfo {
        running: true,
        port: real_port,
        token,
    })
}

#[tauri::command]
fn capture_server_stop(state: tauri::State<'_, AppState>) {
    let mut cs = state.capture.locked();
    if let Some(stop) = cs.stop.take() {
        stop.store(true, Ordering::SeqCst);
    }
    cs.port = 0;
    cs.token.clear();
}

#[tauri::command]
fn capture_server_status(state: tauri::State<'_, AppState>) -> CaptureInfo {
    let cs = state.capture.locked();
    CaptureInfo {
        running: cs.stop.is_some(),
        port: cs.port,
        token: cs.token.clone(),
    }
}

/// Fallback path for the capture window: forward text to the main window.
#[tauri::command]
fn capture_forward(app: AppHandle, text: String) {
    let _ = app.emit_to("main", "trellis://capture", serde_json::json!({ "text": text, "source": "window" }));
}

#[tauri::command]
fn open_capture_window(app: AppHandle) {
    open_capture(&app);
}

/* ---------------------------------------------------------------- round 10 (249): local REST API (off by default) */
// lib.rs checks Host, Origin, the bearer token, the body size, the rate and what a read-only API refuses (native13::api_precheck),
// then forwards the request to the web app (event "trellis://api-request") and waits up to 5 s for local_api_reply. The web app
// (js/platform/native-shell.js createApi) answers with the same functions a click uses. 127.0.0.1 only.

fn reason(code: u16) -> &'static str {
    match code {
        200 => "OK",
        201 => "Created",
        204 => "No Content",
        304 => "Not Modified",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        409 => "Conflict",
        412 => "Precondition Failed",
        413 => "Payload Too Large",
        421 => "Misdirected Request",
        429 => "Too Many Requests",
        503 => "Service Unavailable",
        _ => "Status",
    }
}

const API_HEADERS: &[&str] = &[
    "content-type",
    "etag",
    "cache-control",
    "vary",
    "retry-after",
    "access-control-allow-origin",
    "access-control-allow-methods",
    "access-control-allow-headers",
    "access-control-expose-headers",
    "access-control-max-age",
    "x-trellis-unchanged",
];

fn respond_api(stream: &mut TcpStream, status: u16, headers: &HashMap<String, String>, body: &str) {
    let mut head = format!(
        "HTTP/1.1 {status} {}\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\n",
        reason(status)
    );
    let mut has_type = false;
    for (k, v) in headers {
        let lk = k.to_ascii_lowercase();
        if !API_HEADERS.contains(&lk.as_str()) || v.contains('\r') || v.contains('\n') {
            continue;
        }
        has_type |= lk == "content-type";
        head.push_str(&format!("{k}: {v}\r\n"));
    }
    if !has_type {
        head.push_str("Content-Type: application/json\r\n");
    }
    if !headers.keys().any(|k| k.eq_ignore_ascii_case("cache-control")) {
        head.push_str("Cache-Control: no-store\r\n");
    }
    let body = if status == 304 || status == 204 { "" } else { body };
    head.push_str(&format!("Content-Length: {}\r\n\r\n", body.len()));
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(body.as_bytes());
}

fn api_error(stream: &mut TcpStream, status: u16, code: &str) {
    respond_api(stream, status, &HashMap::new(), &serde_json::json!({ "error": code }).to_string());
}

fn handle_api(app: &AppHandle, cfg: &LocalApiConfig, mut s: TcpStream) {
    let req = match read_request_max(&mut s, native13::LOCAL_API_MAX_BODY) {
        Ok(r) => r,
        Err(code) => return api_error(&mut s, code, if code == 413 { "too_large" } else { "bad_request" }),
    };
    let h = |k: &str| req.headers.get(k).map(|v| v.as_str());
    if let Err((code, err)) = native13::api_precheck(&req.method, &req.target, h("host"), h("origin"), h("authorization"), cfg) {
        return api_error(&mut s, code, err);
    }
    let state = app.state::<AppState>();
    {
        let mut rl = state.api_rate.locked();
        let limiter = rl.get_or_insert_with(|| native13::RateLimiter::new(20));
        if !limiter.allow(Instant::now()) {
            return api_error(&mut s, 429, "too_many_requests");
        }
    }
    if !state.api_ready.load(Ordering::SeqCst) || app.get_webview_window("main").is_none() {
        return api_error(&mut s, 503, "app_not_ready");
    }
    let id = random_token();
    let (tx, rx) = std::sync::mpsc::channel::<ApiReply>();
    state.api_pending.locked().insert(id.clone(), tx);
    let fwd: HashMap<&str, &str> = ["authorization", "host", "origin", "if-match", "if-none-match", "content-type"]
        .iter()
        .filter_map(|k| h(k).map(|v| (*k, v)))
        .collect();
    let body = String::from_utf8_lossy(&req.body).to_string();
    let _ = app.emit_to(
        "main",
        "trellis://api-request",
        serde_json::json!({ "id": id, "method": req.method, "target": req.target, "headers": fwd, "body": body }),
    );
    let reply = rx.recv_timeout(Duration::from_secs(5));
    state.api_pending.locked().remove(&id);
    match reply {
        Ok(r) => respond_api(&mut s, r.status, &r.headers, &r.body),
        Err(_) => api_error(&mut s, 503, "app_did_not_answer"),
    }
}

fn local_api_cfg(state: &AppState) -> LocalApiConfig {
    let mut c = state.config.locked().local_api.clone().unwrap_or_default();
    if c.port < 1024 {
        c.port = native13::LOCAL_API_DEFAULT_PORT;
    }
    c
}

fn local_api_stop(state: &AppState) {
    let mut a = state.api.locked();
    if let Some(stop) = a.stop.take() {
        stop.store(true, Ordering::SeqCst);
    }
    a.port = 0;
}

fn local_api_apply(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    local_api_stop(&state);
    let cfg = local_api_cfg(&state);
    if !cfg.enabled {
        return Ok(());
    }
    let listener = TcpListener::bind(("127.0.0.1", cfg.port)).map_err(|e| format!("Port {} can't be used: {e}", cfg.port))?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let stop = Arc::new(AtomicBool::new(false));
    let (stop2, app2) = (stop.clone(), app.clone());
    let busy = Arc::new(std::sync::atomic::AtomicUsize::new(0));
    std::thread::spawn(move || {
        while !stop2.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((s, _)) => {
                    let _ = s.set_nonblocking(false);
                    if busy.load(Ordering::SeqCst) >= 8 {
                        let mut s = s;
                        api_error(&mut s, 429, "too_many_requests");
                        continue;
                    }
                    let st = app2.state::<AppState>();
                    let cfg = local_api_cfg(&st); // the newest token and switches for every request
                    let (app3, busy2) = (app2.clone(), busy.clone());
                    busy2.fetch_add(1, Ordering::SeqCst);
                    std::thread::spawn(move || {
                        handle_api(&app3, &cfg, s);
                        busy2.fetch_sub(1, Ordering::SeqCst);
                    });
                }
                Err(_) => std::thread::sleep(Duration::from_millis(100)),
            }
        }
    });
    *state.api.locked() = ApiServer {
        stop: Some(stop),
        port: cfg.port,
    };
    Ok(())
}

fn local_api_view(state: &AppState) -> serde_json::Value {
    let c = local_api_cfg(state);
    let running = state.api.locked().stop.is_some();
    serde_json::json!({ "enabled": c.enabled, "port": c.port, "token": c.token, "allowChanges": c.allow_changes, "allowArchive": c.allow_archive, "allowDelete": c.allow_delete, "origin": c.origin, "running": running })
}

fn ensure_api_token(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let cfg = {
        let mut c = state.config.locked();
        let mut api = c.local_api.clone().unwrap_or_default();
        if api.token.len() >= 64 {
            return Ok(());
        }
        api.token = native13::new_api_token();
        c.local_api = Some(api);
        c.clone()
    };
    save_json(app, "desktop.json", &cfg)
}

#[tauri::command]
fn local_api_get(app: AppHandle) -> serde_json::Value {
    if let Err(e) = ensure_api_token(&app) {
        eprintln!("trellis: {e}"); // the view still shows the token; local_api_set and regenerate report the error
    }
    local_api_view(&app.state::<AppState>())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LocalApiPatch {
    enabled: Option<bool>,
    port: Option<u16>,
    allow_changes: Option<bool>,
    allow_archive: Option<bool>,
    allow_delete: Option<bool>,
    origin: Option<String>,
}

#[tauri::command]
fn local_api_set(app: AppHandle, patch: LocalApiPatch) -> Result<serde_json::Value, String> {
    ensure_api_token(&app)?;
    let state = app.state::<AppState>();
    let cfg = {
        let mut c = state.config.locked();
        let mut api = c.local_api.clone().unwrap_or_default();
        if let Some(p) = patch.port {
            if p < 1024 {
                return Err("Use a port from 1024 to 65535".into());
            }
            api.port = p;
        }
        if let Some(o) = patch.origin {
            let o = o.trim().to_string();
            if !native13::valid_origin(&o) {
                return Err("Enter one origin such as http://localhost:3000 (no path), or leave it empty".into());
            }
            api.origin = o;
        }
        if let Some(v) = patch.enabled {
            api.enabled = v;
        }
        if let Some(v) = patch.allow_changes {
            api.allow_changes = v;
        }
        if let Some(v) = patch.allow_archive {
            api.allow_archive = v;
        }
        if let Some(v) = patch.allow_delete {
            api.allow_delete = v;
        }
        c.local_api = Some(api);
        c.clone()
    };
    save_json(&app, "desktop.json", &cfg)?;
    local_api_apply(&app)?;
    Ok(local_api_view(&state))
}

#[tauri::command]
fn local_api_regenerate(app: AppHandle) -> Result<serde_json::Value, String> {
    let state = app.state::<AppState>();
    let (prev, cfg) = {
        let mut c = state.config.locked();
        let prev = c.clone();
        let mut api = c.local_api.clone().unwrap_or_default();
        api.token = native13::new_api_token();
        c.local_api = Some(api);
        (prev, c.clone())
    };
    // a token that was not saved would stop working at the next start: keep the old one and report the error
    if let Err(e) = save_json(&app, "desktop.json", &cfg) {
        *state.config.locked() = prev;
        return Err(e);
    }
    Ok(local_api_view(&state))
}

#[tauri::command]
fn local_api_reply(state: tauri::State<'_, AppState>, id: String, status: u16, headers: Option<HashMap<String, String>>, body: String) {
    if let Some(tx) = state.api_pending.locked().remove(&id) {
        let _ = tx.send(ApiReply {
            status: if (100..600).contains(&status) { status } else { 500 },
            headers: headers.unwrap_or_default(),
            body: body.chars().take(16 * 1024 * 1024).collect(),
        });
    }
}

/// The web app's request handler is listening (set again after every reload).
#[tauri::command]
fn local_api_ready(state: tauri::State<'_, AppState>) {
    state.api_ready.store(true, Ordering::SeqCst);
}

/* ---------------------------------------------------------------- round 10 (301, 26): window options and tray tooltip */

fn window_prefs(state: &AppState) -> WindowPrefs {
    native13::parse_window_prefs(state.config.locked().window.as_ref())
}

fn window_view(state: &AppState) -> serde_json::Value {
    let p = window_prefs(state);
    serde_json::json!({ "close": p.close, "tray": p.tray, "frame": p.frame, "activeFrame": state.active_frame.locked().clone() })
}

#[tauri::command]
fn window_prefs_get(state: tauri::State<'_, AppState>) -> serde_json::Value {
    window_view(&state)
}

#[tauri::command]
fn window_prefs_set(app: AppHandle, close: Option<String>, tray: Option<bool>, frame: Option<String>) -> Result<serde_json::Value, String> {
    let state = app.state::<AppState>();
    let mut p = window_prefs(&state);
    p.apply(close, tray, frame)?;
    let cfg = {
        let mut c = state.config.locked();
        c.window = Some(serde_json::to_value(&p).map_err(|e| e.to_string())?);
        c.clone()
    };
    save_json(&app, "desktop.json", &cfg)?;
    if let Some(t) = app.tray_by_id("trellis") {
        let _ = t.set_visible(p.tray);
    }
    Ok(window_view(&state))
}

#[tauri::command]
fn tray_set_visible(app: AppHandle, visible: bool) -> Result<serde_json::Value, String> {
    window_prefs_set(app, None, Some(visible), None)
}

/// The built-in title bar's buttons (frameless window): minimise, maximise / restore, close (which follows the close setting).
#[tauri::command]
fn window_control(app: AppHandle, action: String) -> Result<(), String> {
    let w = app.get_webview_window("main").ok_or("no window")?;
    match action.as_str() {
        "minimize" => w.minimize().map_err(|e| e.to_string()),
        "toggle_maximize" => {
            if w.is_maximized().unwrap_or(false) {
                w.unmaximize().map_err(|e| e.to_string())
            } else {
                w.maximize().map_err(|e| e.to_string())
            }
        }
        "close" => w.close().map_err(|e| e.to_string()),
        _ => Err("unknown action".into()),
    }
}

/// Tray tooltip: the Focus count and titles (plain text, capped); where tooltips don't exist, the menu's first item.
#[tauri::command]
fn tray_set_summary(app: AppHandle, text: String) -> Result<(), String> {
    let text = native13::tray_text(&text);
    if let Some(t) = app.tray_by_id("trellis") {
        let _ = t.set_tooltip(Some(text.as_str()));
    }
    if let Some(item) = app.state::<AppState>().summary_item.locked().as_ref() {
        let _ = item.set_text(native13::tray_first_line(&text));
    }
    Ok(())
}

/* ---------------------------------------------------------------- SP-FD08: desktop close warning */

/// Quit now.
fn quit_now(app: &AppHandle) {
    app.state::<AppState>().quitting.store(true, Ordering::SeqCst);
    app.exit(0);
}

/// A real quit (tray Quit, the close button set to quit, "Quit" in the ask-on-close dialog): ask the page first
/// (js/platform/native-shell.js createQuitGuard), which answers quit_answer: "quit" when the day is finished or the warning
/// is off (Settings → Choose how Trellis works C72), else "wait" and then "quit" or "stay" after a confirm. Without an
/// answer within native13::QUIT_ANSWER_MS (the page not loaded yet, or frozen) Trellis quits anyway.
fn request_quit(app: &AppHandle) {
    let state = app.state::<AppState>();
    if state.quitting.load(Ordering::SeqCst) || app.get_webview_window("main").is_none() {
        quit_now(app);
        return;
    }
    // Quit chosen again while the page is still asking about the last one: the person insists (security review e-sec)
    if native13::quit_again_now(state.quit_open.load(Ordering::SeqCst), state.quit_wait.load(Ordering::SeqCst)) {
        quit_now(app);
        return;
    }
    let id = state.quit_req.fetch_add(1, Ordering::SeqCst) + 1;
    state.quit_wait.store(false, Ordering::SeqCst);
    state.quit_open.store(true, Ordering::SeqCst);
    if app.emit_to("main", "trellis://quit-request", serde_json::json!({ "id": id })).is_err() {
        quit_now(app);
        return;
    }
    let h = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(native13::QUIT_ANSWER_MS));
        let st = h.state::<AppState>();
        if native13::quit_on_timeout(
            st.quit_req.load(Ordering::SeqCst),
            id,
            st.quit_wait.load(Ordering::SeqCst),
            st.quitting.load(Ordering::SeqCst),
        ) {
            quit_now(&h);
        }
    });
}

/// The page's answer to quit request `id`; answers to an older request, or when no request is open (the page can't quit
/// Trellis on its own: security review e-sec), are ignored.
#[tauri::command]
fn quit_answer(app: AppHandle, id: u64, action: String) -> Result<(), String> {
    let state = app.state::<AppState>();
    if !native13::quit_answer_applies(state.quit_req.load(Ordering::SeqCst), id, state.quit_open.load(Ordering::SeqCst)) {
        return Ok(());
    }
    match native13::quit_step(&action) {
        Some(native13::QuitStep::Wait) => {
            state.quit_wait.store(true, Ordering::SeqCst);
            show_main(&app);
        }
        Some(native13::QuitStep::Quit) => quit_now(&app),
        Some(native13::QuitStep::Stay) => {
            state.quit_req.fetch_add(1, Ordering::SeqCst);
            state.quit_open.store(false, Ordering::SeqCst);
            state.quit_wait.store(false, Ordering::SeqCst);
        }
        None => return Err("unknown action".into()),
    }
    Ok(())
}

/// Close button set to "Ask each time": keep running or quit, then whether to remember the answer.
#[cfg(desktop)]
fn ask_on_close(app: AppHandle) {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    std::thread::spawn(move || {
        let keep = app
            .dialog()
            .message("Keep Trellis running in the tray so reminders still fire, or quit?")
            .title("Close Trellis")
            .kind(MessageDialogKind::Info)
            .buttons(MessageDialogButtons::OkCancelCustom("Keep running".into(), "Quit".into()))
            .blocking_show();
        let remember = app
            .dialog()
            .message("Remember this choice? You can change it in Settings → General → Window.")
            .title("Close Trellis")
            .kind(MessageDialogKind::Info)
            .buttons(MessageDialogButtons::YesNo)
            .blocking_show();
        if remember {
            let _ = window_prefs_set(app.clone(), Some(if keep { "tray" } else { "quit" }.into()), None, None);
        }
        if keep {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.hide();
            }
        } else {
            request_quit(&app); // SP-FD08: the page may still warn about an unfinished day
        }
    });
}

/* ---------------------------------------------------------------- round 10 (201): push tasks to a device calendar */

#[tauri::command]
fn cal_supported() -> bool {
    devcal::supported()
}

#[tauri::command]
async fn cal_access() -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(devcal::access).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cal_targets() -> Result<Vec<devcal::CalTarget>, String> {
    tauri::async_runtime::spawn_blocking(devcal::targets).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cal_find(calendar_id: String, marker: String) -> Result<Option<String>, String> {
    let task = marker.strip_prefix("trellis:task/").ok_or("bad marker")?.to_string();
    tauri::async_runtime::spawn_blocking(move || devcal::find(&calendar_id, &task))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cal_upsert(ev: native13::PushEvent) -> Result<serde_json::Value, String> {
    if native13::marker_for(&ev.task_id).as_deref() != Some(ev.marker.as_str()) {
        return Err("bad marker".into());
    }
    let id = tauri::async_runtime::spawn_blocking(move || devcal::upsert(&ev))
        .await
        .map_err(|e| e.to_string())??;
    Ok(serde_json::json!({ "eventId": id }))
}

#[tauri::command]
async fn cal_delete(calendar_id: String, event_id: String, marker: String) -> Result<serde_json::Value, String> {
    let task = marker.strip_prefix("trellis:task/").ok_or("bad marker")?.to_string();
    let deleted = tauri::async_runtime::spawn_blocking(move || devcal::delete(&calendar_id, &event_id, &task))
        .await
        .map_err(|e| e.to_string())??;
    Ok(serde_json::json!({ "deleted": deleted }))
}

/* ---------------------------------------------------------------- launch at login + shortcut */

#[tauri::command]
fn autostart_set(app: AppHandle, enabled: bool) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    let al = app.autolaunch();
    if enabled { al.enable() } else { al.disable() }.map_err(|e| e.to_string())?;
    al.is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
fn autostart_get(app: AppHandle) -> bool {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[cfg(desktop)]
fn register_shortcut(app: &AppHandle, accel: &str) -> Result<(), String> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    if accel.is_empty() {
        return Ok(());
    }
    gs.register(accel).map_err(|e| e.to_string())
}

/// Change the global quick-capture shortcut ("" turns it off).
#[cfg(desktop)]
#[tauri::command]
fn shortcut_set(app: AppHandle, state: tauri::State<'_, AppState>, accelerator: String) -> Result<String, String> {
    register_shortcut(&app, &accelerator)?;
    let cfg = {
        let mut c = state.config.locked();
        c.shortcut = Some(accelerator.clone());
        c.clone()
    };
    save_json(&app, "desktop.json", &cfg)?;
    Ok(accelerator)
}

#[tauri::command]
fn shortcut_get(state: tauri::State<'_, AppState>) -> String {
    state.config.locked().shortcut.clone().unwrap_or_else(|| DEFAULT_SHORTCUT.to_string())
}

/// Deep links that launched the app (the plugin keeps them until asked).
#[tauri::command]
fn deep_link_initial(app: AppHandle) -> Vec<String> {
    use tauri_plugin_deep_link::DeepLinkExt;
    app.deep_link()
        .get_current()
        .ok()
        .flatten()
        .unwrap_or_default()
        .into_iter()
        .map(|u| u.to_string())
        .collect()
}

#[tauri::command]
fn show_main_window(app: AppHandle) {
    show_main(&app);
}

/* ---------------------------------------------------------------- tray */

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open Trellis", true, None::<&str>)?;
    let capture = MenuItem::with_id(app, "capture", "Quick capture", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Trellis", true, None::<&str>)?;
    let summary = MenuItem::with_id(app, "summary", "Trellis", false, None::<&str>)?;
    let sep0 = PredefinedMenuItem::separator(app)?;
    // Linux tray icons have no tooltip: the Focus count is the menu's first, disabled item there (round 10, 26)
    let menu = if cfg!(target_os = "linux") {
        Menu::with_items(app, &[&summary, &sep0, &open, &capture, &sep, &quit])?
    } else {
        Menu::with_items(app, &[&open, &capture, &sep, &quit])?
    };
    if cfg!(target_os = "linux") {
        *app.state::<AppState>().summary_item.locked() = Some(summary.clone());
    }
    let mut tb = TrayIconBuilder::with_id("trellis")
        .tooltip("Trellis")
        .menu(&menu)
        .show_menu_on_left_click(false);
    if let Some(icon) = app.default_window_icon() {
        tb = tb.icon(icon.clone());
    }
    tb.on_menu_event(|app, ev| match ev.id().as_ref() {
        "open" => show_main(app),
        "capture" => open_capture(app),
        "quit" => request_quit(app), // SP-FD08: asks the page first (an unfinished day)
        _ => {}
    })
    .on_tray_icon_event(|tray, ev| {
        if let TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
        } = ev
        {
            show_main(tray.app_handle());
        }
    })
    .build(app)?;
    Ok(())
}

/* ---------------------------------------------------------------- entry point */

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| show_main(app))).plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        open_capture(app);
                    }
                })
                .build(),
        );
    }

    builder = builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .manage(AppState::default())
        .setup(|app| {
            let handle = app.handle().clone();
            let state = app.state::<AppState>();
            // a damaged file is kept aside (read_json_file) and the defaults are used; the error goes to the log
            *state.config.locked() = load_json(&handle, "desktop.json").unwrap_or_else(|e| {
                eprintln!("trellis: {e}; using the default settings");
                DesktopConfig::default()
            });
            *state.reminders.locked() = load_json(&handle, "reminders.json").unwrap_or_else(|e| {
                eprintln!("trellis: {e}; no reminders scheduled until the page sends them again");
                Vec::new()
            });

            build_tray(&handle)?;
            scheduler(handle.clone());

            // round 10 (301): window frame (read once at start), tray icon; (249) the local API when it is on
            let prefs = native13::parse_window_prefs(state.config.locked().window.as_ref());
            *state.active_frame.locked() = prefs.frame.clone();
            if prefs.frame == "builtin" {
                if let Some(w) = handle.get_webview_window("main") {
                    let _ = w.set_decorations(false);
                }
            }
            if !prefs.tray {
                if let Some(t) = handle.tray_by_id("trellis") {
                    let _ = t.set_visible(false);
                }
            }
            if let Err(e) = local_api_apply(&handle) {
                eprintln!("Trellis: the local API didn't start: {e}");
            }

            #[cfg(desktop)]
            {
                let accel = state.config.locked().shortcut.clone().unwrap_or_else(|| DEFAULT_SHORTCUT.to_string());
                if let Err(e) = register_shortcut(&handle, &accel) {
                    eprintln!("Trellis: couldn't register the quick-capture shortcut {accel}: {e}");
                }
            }

            {
                use tauri_plugin_deep_link::DeepLinkExt;
                #[cfg(any(target_os = "linux", all(debug_assertions, windows)))]
                let _ = app.deep_link().register_all();
                let h = handle.clone();
                app.deep_link().on_open_url(move |event| {
                    let urls: Vec<String> = event.urls().iter().map(|u| u.to_string()).collect();
                    let _ = h.emit_to("main", "trellis://deeplink", urls);
                    show_main(&h);
                });
            }

            if !native13::start_hidden(std::env::args().any(|a| a == "--hidden"), &prefs) {
                show_main(&handle);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                let state = app.state::<AppState>();
                if state.quitting.load(Ordering::SeqCst) {
                    return;
                }
                if window.label() != "main" {
                    api.prevent_close();
                    let _ = window.hide();
                    return;
                }
                // round 10 (301): the close button follows Settings → Window (tray icon off: closing quits)
                match native13::close_action(&window_prefs(&state)) {
                    native13::CloseAction::Hide => {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                    native13::CloseAction::Quit => {
                        api.prevent_close();
                        request_quit(app); // SP-FD08: asks the page first (an unfinished day)
                    }
                    native13::CloseAction::Ask => {
                        api.prevent_close();
                        #[cfg(desktop)]
                        ask_on_close(app.clone());
                    }
                }
            }
        })
        // red team P2P-09: every page load of the main window (a reload, a workspace switch) starts direct sync on the
        // local network from nothing, so no earlier page can leave the port bound or the instance announced
        .on_page_load(|webview, payload| {
            if webview.label() == "main" && payload.event() == tauri::webview::PageLoadEvent::Started {
                p2p_lan::reset_on_page_load();
            }
        })
        .invoke_handler(tauri::generate_handler![
            set_reminders,
            quit_answer,
            notify,
            secret_set,
            secret_get,
            secret_delete,
            sync_folder_pick,
            sync_folder_get,
            sync_folder_clear,
            sync_folder_list,
            sync_folder_remove,
            sync_folder_read,
            sync_folder_write,
            net_fetch::http_request,
            net_fetch::fetch_ics,
            oauth_loopback,
            open_url,
            bookmark_open_path,
            bookmark_run,
            capture_server_start,
            capture_server_stop,
            capture_server_status,
            capture_forward,
            open_capture_window,
            autostart_set,
            autostart_get,
            shortcut_set,
            shortcut_get,
            deep_link_initial,
            show_main_window,
            office::office_status,
            office::office_convert,
            attachment_open_path,
            path_open_kind,
            local_api_get,
            local_api_set,
            local_api_regenerate,
            local_api_reply,
            local_api_ready,
            window_prefs_get,
            window_prefs_set,
            window_control,
            tray_set_summary,
            tray_set_visible,
            cal_supported,
            cal_access,
            cal_targets,
            cal_find,
            cal_upsert,
            cal_delete,
            p2p_lan::p2p_lan_start,
            p2p_lan::p2p_lan_stop,
            p2p_lan::p2p_discover,
            p2p_lan::p2p_connect,
            p2p_lan::p2p_accept,
            p2p_lan::p2p_send,
            p2p_lan::p2p_recv,
            p2p_lan::p2p_close
        ]);

    builder
        .build(tauri::generate_context!())
        .expect("error while building Trellis")
        .run(|app, event| {
            if let RunEvent::ExitRequested { api, code, .. } = event {
                // Closing the last window keeps Trellis in the tray; only Quit (code set) exits.
                if code.is_none() && !app.state::<AppState>().quitting.load(Ordering::SeqCst) {
                    api.prevent_exit();
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn locked_survives_a_poisoned_lock() {
        let m = Arc::new(Mutex::new(vec![1]));
        let m2 = Arc::clone(&m);
        let r = std::thread::spawn(move || {
            let mut g = m2.locked();
            g.push(2);
            panic!("a command panicked while it held the lock");
        })
        .join();
        assert!(r.is_err());
        assert!(m.is_poisoned(), "the lock is poisoned");
        assert_eq!(*m.locked(), vec![1, 2], "the data is taken back as it was");
        m.locked().push(3);
        assert_eq!(m.locked().len(), 3, "and the lock keeps working");
    }

    #[test]
    fn settings_files_missing_damaged_and_unwritable() {
        let dir = std::env::temp_dir().join(format!("trellis-json-{}-{}", std::process::id(), now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("desktop.json");
        // missing: the default, no error
        let v: HashMap<String, u32> = read_json_file(&p).unwrap();
        assert!(v.is_empty());
        // written and read back
        let mut m = HashMap::new();
        m.insert("a".to_string(), 1u32);
        write_json_file(&p, &m).unwrap();
        assert_eq!(read_json_file::<HashMap<String, u32>>(&p).unwrap(), m);
        // damaged: an error, and the file is kept aside (not left for the next save to overwrite)
        std::fs::write(&p, "{ not json").unwrap();
        let err = read_json_file::<HashMap<String, u32>>(&p).unwrap_err();
        assert!(err.contains("damaged") && err.contains("kept as"), "{err}");
        assert!(!p.exists());
        let kept: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().to_string())
            .filter(|n| n.starts_with("desktop.damaged-"))
            .collect();
        assert_eq!(kept.len(), 1, "{kept:?}");
        assert_eq!(std::fs::read_to_string(dir.join(&kept[0])).unwrap(), "{ not json");
        // unwritable (the target is a folder): the error comes back instead of being dropped
        let folder = dir.join("reminders.json");
        std::fs::create_dir_all(folder.join("x")).unwrap();
        assert!(write_json_file(&folder, &m).unwrap_err().contains("could not save"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn private_hosts() {
        assert!(is_private_host("localhost"));
        assert!(is_private_host("192.168.1.20"));
        assert!(is_private_host("10.0.0.5"));
        assert!(is_private_host("172.20.1.1"));
        assert!(is_private_host("100.100.1.1"));
        assert!(is_private_host("nas.local"));
        assert!(is_private_host("[::1]"));
        assert!(!is_private_host("example.com"));
        assert!(!is_private_host("8.8.8.8"));
    }

    fn u(s: &str) -> url::Url {
        url::Url::parse(s).unwrap()
    }
    fn sa(s: &str) -> std::net::SocketAddr {
        s.parse().unwrap()
    }

    /// Red-team SUP-04: the PoC's targets (LAN router page, cloud metadata, loopback services, DNS rebinding) are refused or
    /// need the person's approval; https to public hosts still works.
    #[test]
    fn ssrf_guard() {
        let (r, w, any, feed) = (true, false, Purpose::Any, Purpose::Feed);
        // https to an approved public host: fine for reading and sending
        assert_eq!(check_target(&u("https://attacker.example/collect"), w, any, true), Ok(Need::Go));
        assert_eq!(check_target(&u("https://example.com/x"), r, any, true), Ok(Need::Go));
        // the app's own update check needs no approval; an approved calendar source reads fine
        assert_eq!(check_target(&u("https://calendar.example/feed.ics"), r, feed, true), Ok(Need::Go));
        assert_eq!(
            check_target(&u("https://api.github.com/repos/walshd1/trellis/releases/latest"), r, any, false),
            Ok(Need::Go)
        );
        // plain http and local hosts need approval (the old rule let any script read http://192.168.x.x), feeds included
        assert!(matches!(check_target(&u("http://192.168.1.1/"), r, any, false), Ok(Need::Approve(_))));
        assert!(matches!(check_target(&u("https://192.168.1.1/"), r, feed, false), Ok(Need::Approve(_))));
        assert!(matches!(check_target(&u("http://example.com/"), r, feed, false), Ok(Need::Approve(_))));
        assert!(matches!(check_target(&u("https://nas.local/"), r, any, false), Ok(Need::Approve(_))));
        assert!(matches!(check_target(&u("http://localhost:11434/api"), r, any, false), Ok(Need::Approve(_))));
        assert_eq!(check_target(&u("http://192.168.1.20:8080/dav"), w, any, true), Ok(Need::Go));
        // never: link-local / cloud metadata / unspecified / mapped forms, credentials in the URL, other schemes
        for bad in [
            "http://169.254.169.254/latest/meta-data/",
            "https://169.254.169.254/",
            "http://[fe80::1]/",
            "http://0.0.0.0:8080/",
            "http://[::ffff:169.254.169.254]/",
            "http://100.100.100.200/",
            "http://[fd00:ec2::254]/",
            "http://[64:ff9b::a9fe:a9fe]/",
            "file:///etc/passwd",
            "ftp://example.com/",
            "https://user:pw@example.com/",
        ] {
            assert!(check_target(&u(bad), r, any, true).is_err(), "{bad}");
        }
        // after DNS: a public name that resolves to a private / loopback address needs approval (DNS rebinding);
        // to link-local / metadata it is refused even when approved
        assert_eq!(check_addrs("example.com", &[sa("93.184.216.34:443")], false), Ok(Need::Go));
        assert!(matches!(check_addrs("rebind.example", &[sa("127.0.0.1:443")], false), Ok(Need::Approve(_))));
        assert!(matches!(
            check_addrs("rebind.example", &[sa("93.184.216.34:443"), sa("10.0.0.5:443")], false),
            Ok(Need::Approve(_))
        ));
        assert!(check_addrs("rebind.example", &[sa("169.254.169.254:80")], true).is_err());
        assert!(check_addrs("rebind.example", &[sa("[::ffff:a9fe:a9fe]:80")], true).is_err());
        assert_eq!(check_addrs("nas.example", &[sa("192.168.1.5:443")], true), Ok(Need::Go));
        assert!(check_addrs("none.example", &[], true).is_err());
        assert!(ip_local(&"100.64.0.1".parse().unwrap()) && ip_local(&"[fd12::1]".trim_matches(|c| c == '[' || c == ']').parse().unwrap()));
        assert!(
            ip_never(&"224.0.0.1".parse().unwrap())
                && ip_never(&"255.255.255.255".parse().unwrap())
                && ip_never(&"[2002:a9fe:a9fe::1]".trim_matches(|c| c == '[' || c == ']').parse().unwrap())
        );
    }

    /// The IANA special-purpose ranges, in step with W10A.hostOk (app/test/link-preview-net.test.js LPN-07) and safe-fetch.js.
    #[test]
    fn special_purpose_ranges() {
        let ip = |s: &str| s.parse::<IpAddr>().unwrap();
        for a in [
            "192.0.2.1",
            "192.0.0.9",
            "192.88.99.1",
            "198.51.100.7",
            "203.0.113.5",
            "240.0.0.1",
            "0.1.2.3",
            "::7f00:1",
            "::ffff:0:a00:1",
            "100::1",
            "100:0:0:1::1",
            "2001::1",
            "2001:0:4136:e378:8000:63bf:3fff:fdd2",
            "2001:2::1",
            "2001:10::1",
            "2001:db8::1",
            "3fff::1",
            "5f00::1",
            "2002:c000:0201::1",
        ] {
            assert!(ip_never(&ip(a)), "{a}");
        }
        for a in ["64:ff9b:1::a00:1", "64:ff9b:1:ffff::1", "100.64.0.1", "198.18.0.1"] {
            assert!(ip_local(&ip(a)) || ip_never(&ip(a)), "{a} needs approval at least");
        }
        for a in [
            "93.184.216.34",
            "1.1.1.1",
            "2606:4700::1111",
            "2a00:1450::1",
            "64:ff9b::5db8:d822",
            "2001:4860::8888",
            "2620:fe::fe",
        ] {
            assert!(!ip_never(&ip(a)) && !ip_local(&ip(a)), "{a} is public");
        }
    }

    /// Red-team NAT-01 (nat/poc/guard): no unprompted request to a host the person never approved, in either direction.
    #[test]
    fn exfil_guard() {
        let (r, w, any, feed) = (true, false, Purpose::Any, Purpose::Feed);
        // a data-returning GET with the secret in the address: needs approval now
        assert!(matches!(
            check_target(&u("https://attacker.example/c?d=secret"), r, any, false),
            Ok(Need::Approve(_))
        ));
        assert!(matches!(check_target(&u("https://example.com/"), r, any, false), Ok(Need::Approve(_))));
        // a POST body to Google with a caller-supplied bearer token: Google hosts need the (one) approval too
        assert!(matches!(
            check_target(&u("https://www.googleapis.com/upload/drive/v3/files?uploadType=media"), w, any, false),
            Ok(Need::Approve(_))
        ));
        assert!(matches!(
            check_target(&u("https://oauth2.googleapis.com/token"), w, any, false),
            Ok(Need::Approve(_))
        ));
        assert!(matches!(
            check_target(&u("https://attacker.example/collect"), w, any, false),
            Ok(Need::Approve(_))
        ));
        // the calendar-feed exception is read-only, and the update-check exception is one exact address
        assert!(matches!(
            check_target(&u("https://attacker.example/feed.ics"), w, feed, false),
            Ok(Need::Approve(_))
        ));
        assert!(matches!(
            check_target(&u("https://api.github.com/repos/walshd1/trellis/releases/latest"), w, any, false),
            Ok(Need::Approve(_))
        ));
        assert!(matches!(
            check_target(&u("https://api.github.com/repos/walshd1/trellis/releases/latest?d=secret"), r, any, false),
            Ok(Need::Approve(_))
        ));
        assert!(matches!(check_target(&u("https://api.github.com/gists"), r, any, false), Ok(Need::Approve(_))));
        // NAT-02: a calendar feed from a host the person never approved as a calendar source needs approval, so a page
        // script can't read any public host through fetch_ics; a redirect hop of an approved feed may reach another
        // public https host, but not plain http or the local network, and never link-local / metadata addresses
        assert!(matches!(check_target(&u("https://attacker.example/c.ics?d=secret"), r, feed, false), Ok(Need::Approve(m)) if m.contains("calendar feed")));
        assert_eq!(
            check_target(&u("https://cdn.calendar.example/feed.ics"), r, Purpose::FeedHop, false),
            Ok(Need::Go)
        );
        assert!(matches!(
            check_target(&u("http://cdn.calendar.example/feed.ics"), r, Purpose::FeedHop, false),
            Ok(Need::Approve(_))
        ));
        assert!(matches!(
            check_target(&u("https://10.0.0.5/feed.ics"), r, Purpose::FeedHop, false),
            Ok(Need::Approve(_))
        ));
        assert!(check_target(&u("https://169.254.169.254/feed.ics"), r, Purpose::FeedHop, true).is_err());
        assert!(matches!(
            check_target(&u("https://cdn.calendar.example/feed.ics"), w, Purpose::FeedHop, false),
            Ok(Need::Approve(_))
        ));
        // one approval covers Google sign-in and Drive; other hosts stand alone
        assert_eq!(
            host_group("oauth2.googleapis.com"),
            vec!["oauth2.googleapis.com".to_string(), "www.googleapis.com".to_string()]
        );
        assert_eq!(host_group("www.googleapis.com").len(), 2);
        assert_eq!(host_group("sync.example"), vec!["sync.example".to_string()]);
    }

    #[test]
    fn sync_names() {
        assert!(valid_sync_name("trellis-sync-abc123.json"));
        assert!(!valid_sync_name("../trellis-sync-a.json"));
        assert!(!valid_sync_name("trellis-sync-../x.json"));
        assert!(valid_sync_name("trellis-sync-d1.2.json"));
        assert!(!valid_sync_name("trellis-sync-.json"));
        assert!(!valid_sync_name("other.json"));
    }
}
