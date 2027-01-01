//! The loopback servers of the desktop shell (clean code audit TOOL-09: moved out of src/lib.rs unchanged): the small
//! HTTP reader and writer they share (bounded request size, loopback only), the OAuth loopback for Google desktop
//! sign-in, the local capture endpoint and the local REST API (both off by default, token-checked, rate-limited).
//! Loaded by src/lib.rs (`mod loopback`); tested by the crate's unit tests in src/lib.rs and src/native13.rs
//! (`cargo test --lib`).

use super::*;

/* ---------------------------------------------------------------- tiny HTTP helpers (loopback only) */

pub(crate) struct MiniRequest {
    method: String,
    target: String,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

pub(crate) fn read_request(stream: &mut TcpStream) -> Option<MiniRequest> {
    read_request_max(stream, 256 * 1024).ok()
}

/// Read one request; a declared body larger than `max` is refused (Err(413)) before any of it is read.
pub(crate) fn read_request_max(stream: &mut TcpStream, max: usize) -> Result<MiniRequest, u16> {
    read_request_inner(stream, max).ok_or(400).and_then(|r| r)
}

pub(crate) fn read_request_inner(stream: &mut TcpStream, max: usize) -> Option<Result<MiniRequest, u16>> {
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

pub(crate) fn respond(stream: &mut TcpStream, status: &str, ctype: &str, body: &str) {
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n{body}",
        body.len()
    );
}

pub(crate) fn query_param(target: &str, key: &str) -> Option<String> {
    let q = target.split_once('?')?.1;
    url::form_urlencoded::parse(q.as_bytes()).find(|(k, _)| k == key).map(|(_, v)| v.to_string())
}

pub(crate) fn random_token() -> String {
    (0..32).map(|_| format!("{:x}", rand::random::<u8>() & 0xf)).collect()
}

/* ---------------------------------------------------------------- OAuth loopback (Google desktop sign-in) */

/// Listen once on 127.0.0.1:<random port> for the OAuth redirect; the full redirect URL is
/// emitted to the main window as `trellis://oauth`. Returns the port.
#[tauri::command]
pub(crate) fn oauth_loopback(app: AppHandle) -> Result<u16, String> {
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
pub(crate) fn open_url(url: String) -> Result<(), String> {
    let u = url::Url::parse(&url).map_err(|e| e.to_string())?;
    if u.scheme() != "https" && u.scheme() != "http" {
        return Err("Only web links can be opened".into());
    }
    tauri_plugin_opener::open_url(u.as_str(), None::<&str>).map_err(|e| e.to_string())
}

/* ---------------------------------------------------------------- local capture endpoint (off by default) */

#[derive(Serialize)]
pub(crate) struct CaptureInfo {
    running: bool,
    port: u16,
    token: String,
}

pub(crate) fn handle_capture(app: &AppHandle, token: &str, mut s: TcpStream) {
    let Some(req) = read_request(&mut s) else { return };
    // NET-04: exact Host (127.0.0.1:<port> or localhost:<port>), no Origin, constant-time token check (native13::capture_check)
    let port = s.local_addr().map_or(0, |a| a.port());
    let bearer = req.headers.get("authorization").and_then(|v| v.strip_prefix("Bearer ")).map(str::to_string);
    let supplied = bearer.or_else(|| query_param(&req.target, "token")).unwrap_or_default();
    if let Err((status, body)) = native13::capture_check(
        req.headers.get("host").map(String::as_str),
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
                let is_json = req.headers.get("content-type").is_some_and(|c| c.contains("json"));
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
pub(crate) fn capture_server_start(app: AppHandle, state: tauri::State<'_, AppState>, port: Option<u16>, token: Option<String>) -> Result<CaptureInfo, String> {
    let mut cs = state.capture.locked();
    if let Some(stop) = cs.stop.take() {
        stop.store(true, Ordering::SeqCst);
    }
    let listener = TcpListener::bind(("127.0.0.1", port.unwrap_or(0))).map_err(|e| e.to_string())?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let real_port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let token = token.filter(|t| t.len() >= 16).unwrap_or_else(random_token);
    let stop = Arc::new(AtomicBool::new(false));
    let (stop2, token2, app2) = (stop.clone(), token.clone(), app);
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
pub(crate) fn capture_server_stop(state: tauri::State<'_, AppState>) {
    let mut cs = state.capture.locked();
    if let Some(stop) = cs.stop.take() {
        stop.store(true, Ordering::SeqCst);
    }
    cs.port = 0;
    cs.token.clear();
}

#[tauri::command]
pub(crate) fn capture_server_status(state: tauri::State<'_, AppState>) -> CaptureInfo {
    let cs = state.capture.locked();
    CaptureInfo {
        running: cs.stop.is_some(),
        port: cs.port,
        token: cs.token.clone(),
    }
}

/// The capture window's only way to the main window (capabilities/capture.json): its text, as long as the web app takes.
#[tauri::command]
pub(crate) fn capture_forward(app: AppHandle, text: String) -> Result<(), String> {
    if text.chars().count() > 65536 {
        return Err("That text is too long for a quick capture".into());
    }
    app.emit_to("main", "trellis://capture", serde_json::json!({ "text": text, "source": "window" }))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn open_capture_window(app: AppHandle) {
    open_capture(&app);
}

/* ---------------------------------------------------------------- round 10 (249): local REST API (off by default) */
// lib.rs checks Host, Origin, the bearer token, the body size, the rate and what a read-only API refuses (native13::api_precheck),
// then forwards the request to the web app (event "trellis://api-request") and waits up to 5 s for local_api_reply. The web app
// (js/platform/native-shell.js createApi) answers with the same functions a click uses. 127.0.0.1 only.

pub(crate) fn reason(code: u16) -> &'static str {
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

pub(crate) const API_HEADERS: &[&str] = &[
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

pub(crate) fn respond_api(stream: &mut TcpStream, status: u16, headers: &HashMap<String, String>, body: &str) {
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

pub(crate) fn api_error(stream: &mut TcpStream, status: u16, code: &str) {
    respond_api(stream, status, &HashMap::new(), &serde_json::json!({ "error": code }).to_string());
}

pub(crate) fn handle_api(app: &AppHandle, cfg: &LocalApiConfig, mut s: TcpStream) {
    let req = match read_request_max(&mut s, native13::LOCAL_API_MAX_BODY) {
        Ok(r) => r,
        Err(code) => return api_error(&mut s, code, if code == 413 { "too_large" } else { "bad_request" }),
    };
    let h = |k: &str| req.headers.get(k).map(String::as_str);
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

pub(crate) fn local_api_cfg(state: &AppState) -> LocalApiConfig {
    let mut c = state.config.locked().local_api.clone().unwrap_or_default();
    if c.port < 1024 {
        c.port = native13::LOCAL_API_DEFAULT_PORT;
    }
    c
}

pub(crate) fn local_api_stop(state: &AppState) {
    let mut a = state.api.locked();
    if let Some(stop) = a.stop.take() {
        stop.store(true, Ordering::SeqCst);
    }
    a.port = 0;
}

pub(crate) fn local_api_apply(app: &AppHandle) -> Result<(), String> {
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

pub(crate) fn local_api_view(state: &AppState) -> serde_json::Value {
    let c = local_api_cfg(state);
    let running = state.api.locked().stop.is_some();
    serde_json::json!({ "enabled": c.enabled, "port": c.port, "token": c.token, "allowChanges": c.allow_changes, "allowArchive": c.allow_archive, "allowDelete": c.allow_delete, "origin": c.origin, "running": running })
}

pub(crate) fn ensure_api_token(app: &AppHandle) -> Result<(), String> {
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
pub(crate) fn local_api_get(app: AppHandle) -> serde_json::Value {
    if let Err(e) = ensure_api_token(&app) {
        eprintln!("trellis: {e}"); // the view still shows the token; local_api_set and regenerate report the error
    }
    local_api_view(&app.state::<AppState>())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LocalApiPatch {
    enabled: Option<bool>,
    port: Option<u16>,
    allow_changes: Option<bool>,
    allow_archive: Option<bool>,
    allow_delete: Option<bool>,
    origin: Option<String>,
}

#[tauri::command]
pub(crate) fn local_api_set(app: AppHandle, patch: LocalApiPatch) -> Result<serde_json::Value, String> {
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
pub(crate) fn local_api_regenerate(app: AppHandle) -> Result<serde_json::Value, String> {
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
pub(crate) fn local_api_reply(state: tauri::State<'_, AppState>, id: String, status: u16, headers: Option<HashMap<String, String>>, body: String) {
    let tx = state.api_pending.locked().remove(&id);
    if let Some(tx) = tx {
        let _ = tx.send(ApiReply {
            status: if (100..600).contains(&status) { status } else { 500 },
            headers: headers.unwrap_or_default(),
            body: body.chars().take(16 * 1024 * 1024).collect(),
        });
    }
}

/// The web app's request handler is listening (set again after every reload).
#[tauri::command]
pub(crate) fn local_api_ready(state: tauri::State<'_, AppState>) {
    state.api_ready.store(true, Ordering::SeqCst);
}
