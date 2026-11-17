//! Trellis desktop shell (Tauri v2).
//!
//! The web app in `dist/web-desktop` does all task logic. This crate adds what a browser
//! can't do: a tray icon that keeps Trellis running when the window is closed, a reminder
//! scheduler that fires OS notifications on time, a global quick-capture shortcut and
//! window, `trellis://` deep links, launch at login, a scoped sync folder, native HTTP
//! (no CORS) for WebDAV / Google Drive / ICS / AI providers, secrets in the OS keychain,
//! an OAuth loopback listener and an optional local capture endpoint (off by default).

use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::net::{IpAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_notification::NotificationExt;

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
}

#[derive(Default)]
struct CaptureServer {
    stop: Option<Arc<AtomicBool>>,
    port: u16,
    token: String,
}

#[derive(Default)]
struct AppState {
    reminders: Mutex<Vec<Reminder>>,
    fired: Mutex<HashSet<String>>,
    config: Mutex<DesktopConfig>,
    capture: Mutex<CaptureServer>,
    quitting: AtomicBool,
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn data_file(app: &AppHandle, name: &str) -> Option<PathBuf> {
    let dir = app.path().app_data_dir().ok()?;
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir.join(name))
}

fn load_json<T: for<'de> Deserialize<'de> + Default>(app: &AppHandle, name: &str) -> T {
    data_file(app, name)
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_json<T: Serialize>(app: &AppHandle, name: &str, value: &T) {
    if let Some(p) = data_file(app, name) {
        if let Ok(s) = serde_json::to_string_pretty(value) {
            let _ = write_atomic(&p, s.as_bytes());
        }
    }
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
fn set_reminders(app: AppHandle, state: tauri::State<'_, AppState>, items: Vec<Reminder>) -> usize {
    let n = items.len();
    *state.reminders.lock().unwrap() = items.clone();
    save_json(&app, "reminders.json", &items);
    n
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
            let list = state.reminders.lock().unwrap();
            let mut fired = state.fired.lock().unwrap();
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
    keyring::Entry::new(KEYCHAIN_SERVICE, &key).and_then(|e| e.set_password(&value)).map_err(|e| e.to_string())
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
    let cfg = state.config.lock().unwrap();
    let base = cfg.sync_folder.clone().ok_or("No sync folder chosen")?;
    let base = PathBuf::from(base);
    let dir = if base.file_name().map(|n| n == SYNC_SUBDIR).unwrap_or(false) { base } else { base.join(SYNC_SUBDIR) };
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
        let mut c = state.config.lock().unwrap();
        c.sync_folder = Some(s.clone());
        c.clone()
    };
    save_json(&app, "desktop.json", &cfg);
    Ok(Some(s))
}

#[tauri::command]
fn sync_folder_get(state: tauri::State<'_, AppState>) -> Option<String> {
    state.config.lock().unwrap().sync_folder.clone()
}

#[tauri::command]
fn sync_folder_clear(app: AppHandle, state: tauri::State<'_, AppState>) {
    let cfg = {
        let mut c = state.config.lock().unwrap();
        c.sync_folder = None;
        c.clone()
    };
    save_json(&app, "desktop.json", &cfg);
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

/* ---------------------------------------------------------------- native HTTP */

fn is_private_host(host: &str) -> bool {
    let h = host.trim_start_matches('[').trim_end_matches(']').to_ascii_lowercase();
    if h == "localhost" || h.ends_with(".localhost") || h.ends_with(".local") || h.ends_with(".lan") || h.ends_with(".home.arpa") {
        return true;
    }
    match h.parse::<IpAddr>() {
        Ok(IpAddr::V4(ip)) => {
            let o = ip.octets();
            ip.is_loopback() || ip.is_private() || ip.is_link_local() || (o[0] == 100 && (64..128).contains(&o[1]))
        }
        Ok(IpAddr::V6(ip)) => ip.is_loopback() || (ip.segments()[0] & 0xfe00) == 0xfc00 || (ip.segments()[0] & 0xffc0) == 0xfe80,
        Err(_) => false,
    }
}

/// Plain HTTP is only allowed to the local network (same rule as the web code).
fn check_url(raw: &str) -> Result<url::Url, String> {
    let u = url::Url::parse(raw).map_err(|e| format!("Invalid URL: {e}"))?;
    match u.scheme() {
        "https" => Ok(u),
        "http" if u.host_str().map(is_private_host).unwrap_or(false) => Ok(u),
        "http" => Err("Use an https:// address. Plain http is only allowed on your local network.".into()),
        s => Err(format!("Unsupported URL scheme: {s}")),
    }
}

#[derive(Serialize)]
struct HttpResponse {
    status: u16,
    headers: HashMap<String, String>,
    body: String,
}

#[tauri::command]
async fn http_request(method: String, url: String, headers: Option<HashMap<String, String>>, body: Option<String>) -> Result<HttpResponse, String> {
    let u = check_url(&url)?;
    let m = reqwest::Method::from_bytes(method.to_ascii_uppercase().as_bytes()).map_err(|e| e.to_string())?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(45))
        .user_agent(concat!("Trellis/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| e.to_string())?;
    let mut req = client.request(m, u);
    for (k, v) in headers.unwrap_or_default() {
        req = req.header(k, v);
    }
    if let Some(b) = body {
        req = req.body(b);
    }
    let res = req.send().await.map_err(|e| e.to_string())?;
    let status = res.status().as_u16();
    let headers = res
        .headers()
        .iter()
        .map(|(k, v)| (k.as_str().to_string(), v.to_str().unwrap_or("").to_string()))
        .collect();
    let bytes = res.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() > 25 * 1024 * 1024 {
        return Err("Response too large".into());
    }
    Ok(HttpResponse { status, headers, body: String::from_utf8_lossy(&bytes).to_string() })
}

/// Calendar feed (iCal URL) for the web page's calendar subscriptions (app js/wave6-data.js): many calendar hosts
/// send no CORS headers, so the webview cannot read them; the shell fetches them natively. GET only, https (webcal://
/// is read as https://) or plain http on the local network, 20 s, 10 MB, and the body must be an iCalendar document.
#[tauri::command]
async fn fetch_ics(url: String) -> Result<String, String> {
    let raw = if url.to_ascii_lowercase().starts_with("webcal://") { format!("https://{}", &url[9..]) } else { url };
    let u = check_url(&raw)?;
    if !u.username().is_empty() || u.password().is_some() {
        return Err("Addresses with a user name or password are not fetched.".into());
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::limited(3))
        .user_agent(concat!("Trellis/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| e.to_string())?;
    let res = client.get(u).header("Accept", "text/calendar, text/plain;q=0.8, */*;q=0.5").send().await.map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("HTTP {}", res.status().as_u16()));
    }
    if res.content_length().unwrap_or(0) > 10 * 1024 * 1024 {
        return Err("The calendar is too large.".into());
    }
    let bytes = res.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() > 10 * 1024 * 1024 {
        return Err("The calendar is too large.".into());
    }
    let text = String::from_utf8_lossy(&bytes).to_string();
    if !text.chars().take(2000).collect::<String>().to_ascii_uppercase().contains("BEGIN:VCALENDAR") {
        return Err("That address did not return a calendar (.ics).".into());
    }
    Ok(text)
}

/* ---------------------------------------------------------------- tiny HTTP helpers (loopback only) */

struct MiniRequest {
    method: String,
    target: String,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

fn read_request(stream: &mut TcpStream) -> Option<MiniRequest> {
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
    let len: usize = headers.get("content-length").and_then(|v| v.parse().ok()).unwrap_or(0).min(256 * 1024);
    let mut body = buf[header_end..].to_vec();
    while body.len() < len {
        let n = stream.read(&mut tmp).ok()?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&tmp[..n]);
    }
    body.truncate(len);
    Some(MiniRequest { method, target, headers, body })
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
    use rand::Rng;
    let mut rng = rand::thread_rng();
    (0..32).map(|_| format!("{:x}", rng.gen::<u8>() & 0xf)).collect()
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

#[cfg(desktop)]
#[tauri::command]
async fn bookmark_open_path(app: AppHandle, path: String) -> Result<bool, String> {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    let raw = path.trim().to_string();
    let expanded = if let Some(rest) = raw.strip_prefix("~/") {
        std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")).map(|h| PathBuf::from(h).join(rest)).unwrap_or_else(|_| PathBuf::from(&raw))
    } else {
        PathBuf::from(&raw)
    };
    if raw.is_empty() || !expanded.is_absolute() {
        return Err("Use a full path".into());
    }
    if !expanded.exists() {
        return Err("That file or folder doesn't exist on this computer".into());
    }
    let ok = app
        .dialog()
        .message(format!("Open this file or folder?\n\n{}", expanded.display()))
        .title("Trellis bookmark")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancel)
        .blocking_show();
    if !ok {
        return Ok(false);
    }
    tauri_plugin_opener::open_path(&expanded, None::<&str>).map_err(|e| e.to_string())?;
    Ok(true)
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
    let host_ok = req.headers.get("host").map(|h| h.starts_with("127.0.0.1") || h.starts_with("localhost")).unwrap_or(false);
    if !host_ok || req.headers.contains_key("origin") {
        respond(&mut s, "403 Forbidden", "application/json", "{\"error\":\"forbidden\"}");
        return;
    }
    let bearer = req.headers.get("authorization").and_then(|v| v.strip_prefix("Bearer ")).map(str::to_string);
    let supplied = bearer.or_else(|| query_param(&req.target, "token")).unwrap_or_default();
    if supplied != token {
        respond(&mut s, "401 Unauthorized", "application/json", "{\"error\":\"bad token\"}");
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
                    serde_json::from_str::<serde_json::Value>(&raw).ok().and_then(|v| v.get("text").and_then(|t| t.as_str()).map(str::to_string)).unwrap_or_default()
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
    let mut cs = state.capture.lock().unwrap();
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
    *cs = CaptureServer { stop: Some(stop), port: real_port, token: token.clone() };
    Ok(CaptureInfo { running: true, port: real_port, token })
}

#[tauri::command]
fn capture_server_stop(state: tauri::State<'_, AppState>) {
    let mut cs = state.capture.lock().unwrap();
    if let Some(stop) = cs.stop.take() {
        stop.store(true, Ordering::SeqCst);
    }
    cs.port = 0;
    cs.token.clear();
}

#[tauri::command]
fn capture_server_status(state: tauri::State<'_, AppState>) -> CaptureInfo {
    let cs = state.capture.lock().unwrap();
    CaptureInfo { running: cs.stop.is_some(), port: cs.port, token: cs.token.clone() }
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
        let mut c = state.config.lock().unwrap();
        c.shortcut = Some(accelerator.clone());
        c.clone()
    };
    save_json(&app, "desktop.json", &cfg);
    Ok(accelerator)
}

#[tauri::command]
fn shortcut_get(state: tauri::State<'_, AppState>) -> String {
    state.config.lock().unwrap().shortcut.clone().unwrap_or_else(|| DEFAULT_SHORTCUT.to_string())
}

/// Deep links that launched the app (the plugin keeps them until asked).
#[tauri::command]
fn deep_link_initial(app: AppHandle) -> Vec<String> {
    use tauri_plugin_deep_link::DeepLinkExt;
    app.deep_link().get_current().ok().flatten().unwrap_or_default().into_iter().map(|u| u.to_string()).collect()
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
    let menu = Menu::with_items(app, &[&open, &capture, &sep, &quit])?;
    let mut tb = TrayIconBuilder::with_id("trellis").tooltip("Trellis").menu(&menu).show_menu_on_left_click(false);
    if let Some(icon) = app.default_window_icon() {
        tb = tb.icon(icon.clone());
    }
    tb.on_menu_event(|app, ev| match ev.id().as_ref() {
        "open" => show_main(app),
        "capture" => open_capture(app),
        "quit" => {
            app.state::<AppState>().quitting.store(true, Ordering::SeqCst);
            app.exit(0);
        }
        _ => {}
    })
    .on_tray_icon_event(|tray, ev| {
        if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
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
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| show_main(app)))
            .plugin(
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
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
        .manage(AppState::default())
        .setup(|app| {
            let handle = app.handle().clone();
            let state = app.state::<AppState>();
            *state.config.lock().unwrap() = load_json(&handle, "desktop.json");
            *state.reminders.lock().unwrap() = load_json(&handle, "reminders.json");

            build_tray(&handle)?;
            scheduler(handle.clone());

            #[cfg(desktop)]
            {
                let accel = state.config.lock().unwrap().shortcut.clone().unwrap_or_else(|| DEFAULT_SHORTCUT.to_string());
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

            if !std::env::args().any(|a| a == "--hidden") {
                show_main(&handle);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let quitting = window.app_handle().state::<AppState>().quitting.load(Ordering::SeqCst);
                if !quitting {
                    // Close-to-tray: keep running so reminders still fire.
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            set_reminders,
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
            http_request,
            fetch_ics,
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
            show_main_window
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
        assert!(check_url("http://example.com/x").is_err());
        assert!(check_url("https://example.com/x").is_ok());
        assert!(check_url("http://192.168.0.2:8080/dav").is_ok());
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
