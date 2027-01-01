//! Round 10 clean-room build, wave D: the pure parts of the desktop features added in lib.rs, kept free of Tauri types so
//! `cargo test` covers them on any machine.
//!
//! * 301 window options: the stored preferences (close button, tray icon, window frame) and what closing does.
//! * 26  the tray tooltip text (plain text, at most 5 lines and 120 characters).
//! * N8  what opening a local file does: open with the default app, reveal it in its folder, or refuse.
//! * 249 the local API's request checks (Host, Origin, bearer token, rate limit, what a read-only API refuses).
//! * 201 the iCalendar text of a pushed event and the marker check that keeps Trellis away from events it did not make.

use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::path::Path;
use std::time::{Duration, Instant};

/* ---------------------------------------------------------------- 301 window options */

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct WindowPrefs {
    /// "tray" (keep running in the tray, the default), "quit" or "ask".
    pub close: String,
    /// Show the tray icon. When off, closing quits whatever `close` says.
    pub tray: bool,
    /// "system" (native decorations) or "builtin" (frameless with the app's own title bar); read at start-up.
    pub frame: String,
}

impl Default for WindowPrefs {
    fn default() -> Self {
        WindowPrefs {
            close: "tray".into(),
            tray: true,
            frame: "system".into(),
        }
    }
}

impl WindowPrefs {
    /// Unknown values fall back to the defaults (an older or hand-edited desktop.json never breaks the window).
    pub fn normalized(mut self) -> Self {
        if !matches!(self.close.as_str(), "tray" | "quit" | "ask") {
            self.close = "tray".into();
        }
        if !matches!(self.frame.as_str(), "system" | "builtin") {
            self.frame = "system".into();
        }
        self
    }
    /// Apply a change from window_prefs_set; invalid values are refused.
    pub fn apply(&mut self, close: Option<String>, tray: Option<bool>, frame: Option<String>) -> Result<(), String> {
        if let Some(c) = close {
            if !matches!(c.as_str(), "tray" | "quit" | "ask") {
                return Err("close must be tray, quit or ask".into());
            }
            self.close = c;
        }
        if let Some(t) = tray {
            self.tray = t;
        }
        if let Some(f) = frame {
            if !matches!(f.as_str(), "system" | "builtin") {
                return Err("frame must be system or builtin".into());
            }
            self.frame = f;
        }
        Ok(())
    }
}

/// Read the window preferences from desktop.json's `window` value (missing or broken → defaults).
pub fn parse_window_prefs(v: Option<&serde_json::Value>) -> WindowPrefs {
    v.and_then(|x| serde_json::from_value::<WindowPrefs>(x.clone()).ok())
        .unwrap_or_default()
        .normalized()
}

#[derive(Debug, PartialEq, Eq)]
pub enum CloseAction {
    Hide,
    Quit,
    Ask,
}

/// What the main window's close button does.
pub fn close_action(p: &WindowPrefs) -> CloseAction {
    if !p.tray {
        return CloseAction::Quit;
    }
    match p.close.as_str() {
        "quit" => CloseAction::Quit,
        "ask" => CloseAction::Ask,
        _ => CloseAction::Hide,
    }
}

/* ---------------------------------------------------------------- SP-FD08 desktop close warning */

/// How long a quit waits for the page's first answer (`quit_answer`) before it goes ahead anyway: a page that is not loaded
/// yet, or frozen, never keeps Trellis from quitting.
pub const QUIT_ANSWER_MS: u64 = 2000;

/// The page's answer to a quit request (js/platform/native-shell.js createQuitGuard).
#[derive(Debug, PartialEq, Eq)]
pub enum QuitStep {
    /// The day is unfinished: the page asks; show the window and stop the timer.
    Wait,
    /// Quit now (nothing to warn about, or the person said yes).
    Quit,
    /// The person chose to keep Trellis open.
    Stay,
}

/// Parse the page's answer; None for anything else (ignored).
pub fn quit_step(action: &str) -> Option<QuitStep> {
    match action {
        "wait" => Some(QuitStep::Wait),
        "quit" => Some(QuitStep::Quit),
        "stay" => Some(QuitStep::Stay),
        _ => None,
    }
}

/// When the timer of request `id` runs out: quit only while that request is still the current one, the page has not said
/// it is asking, and nothing ended it (a "stay" moves the current id on, a "quit" already quit).
pub fn quit_on_timeout(current: u64, id: u64, waiting: bool, quitting: bool) -> bool {
    current == id && !waiting && !quitting
}

/// Whether the page's answer to request `id` counts: only for the current request while it is open, so the page (or
/// anything running in it) can't quit Trellis, or hold it open, without a quit request from the shell (security review e-sec).
pub fn quit_answer_applies(current: u64, id: u64, open: bool) -> bool {
    open && id != 0 && current == id
}

/// A new quit request while the page is still asking about the open one: the person chose Quit again, so Trellis quits now
/// (a page that answers "wait" and never asks can't keep Trellis open).
pub fn quit_again_now(open: bool, waiting: bool) -> bool {
    open && waiting
}

/// Launch at login (`--hidden`) starts in the tray only while the tray icon is shown.
pub fn start_hidden(launched_hidden: bool, p: &WindowPrefs) -> bool {
    launched_hidden && p.tray
}

/* ---------------------------------------------------------------- 26 tray tooltip */

/// Text that a dialog can show as it is: at most `max` characters, no line breaks or other controls, and none of the
/// invisible characters that reorder or hide text. Bookmarks sync, so what the person is asked to approve may come from
/// someone else, and it must look like what it is.
pub fn shown_as_is(s: &str, max: usize) -> bool {
    s.chars().count() <= max
        && !s.chars().any(|c| {
            c.is_control()
                || matches!(c, '\u{ad}' | '\u{61c}' | '\u{180e}' | '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{feff}' | '\u{e0000}'..='\u{e007f}')
        })
}

/// The command as one line for the question before it runs, each part that is empty or holds a blank or a quote in quotes
/// (so two arguments don't look like one); None when it can't be shown in full or as it is.
pub fn command_line(program: &str, args: &[String]) -> Option<String> {
    let quote = |s: &str| {
        if s.is_empty() || s.chars().any(|c| c.is_whitespace() || c == '"') {
            format!("\"{}\"", s.replace('"', "\\\""))
        } else {
            s.to_string()
        }
    };
    let line = std::iter::once(program)
        .chain(args.iter().map(String::as_str))
        .map(quote)
        .collect::<Vec<_>>()
        .join(" ");
    shown_as_is(&line, 1000).then_some(line)
}

/// Plain text, no control characters except line breaks, at most 5 lines and 120 characters, cut with "…".
pub fn tray_text(s: &str) -> String {
    let cleaned: String = s.chars().filter(|c| *c == '\n' || !c.is_control()).collect();
    let lines: Vec<&str> = cleaned.split('\n').map(str::trim_end).filter(|l| !l.is_empty()).take(5).collect();
    let joined = if lines.is_empty() { "Trellis".to_string() } else { lines.join("\n") };
    if joined.chars().count() > 120 {
        let mut out: String = joined.chars().take(119).collect();
        out.push('…');
        out
    } else {
        joined
    }
}

/// The first line, for the tray menu's disabled summary item (platforms without tooltips).
pub fn tray_first_line(s: &str) -> String {
    tray_text(s).split('\n').next().unwrap_or("Trellis").to_string()
}

/* ---------------------------------------------------------------- N8 opening local files */

#[derive(Debug, PartialEq, Eq, Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum OpenKind {
    /// Ordinary documents, images, media, text and folders: the default app, after the confirmation.
    Open,
    /// Programs, scripts, shortcuts and links, bundles, installers and unknown types: shown in their folder instead.
    Reveal,
    /// Network and device paths: refused (copy the file to this computer first).
    Refuse,
}

const OPEN_EXT: &[&str] = &[
    "pdf", "txt", "md", "markdown", "rtf", "csv", "tsv", "json", "log", "doc", "docx", "odt", "xls", "xlsx", "ods", "ppt", "pptx", "odp", "pages", "numbers",
    "key", "png", "jpg", "jpeg", "gif", "webp", "heic", "heif", "bmp", "tif", "tiff", "avif", "mp3", "m4a", "aac", "wav", "flac", "ogg", "opus", "mp4", "m4v",
    "mov", "webm", "mkv", "avi", "epub", "ics", "vcf", "zip", "eml",
];
const REVEAL_EXT: &[&str] = &[
    // programs and installers
    "exe",
    "com",
    "scr",
    "pif",
    "msi",
    "msix",
    "msp",
    "appx",
    "appimage",
    "deb",
    "rpm",
    "pkg",
    "mpkg",
    "dmg",
    "app",
    "apk",
    "ipa",
    "jar",
    "run",
    "bin",
    "elf",
    "so",
    "dll",
    "dylib",
    // scripts
    "sh",
    "bash",
    "zsh",
    "fish",
    "csh",
    "ksh",
    "command",
    "tool",
    "bat",
    "cmd",
    "ps1",
    "psm1",
    "vbs",
    "vbe",
    "js",
    "jse",
    "wsf",
    "wsh",
    "hta",
    "py",
    "pyw",
    "rb",
    "pl",
    "php",
    "lua",
    "applescript",
    "scpt",
    "workflow",
    // shortcuts, links and settings files that act
    "lnk",
    "url",
    "webloc",
    "desktop",
    "inetloc",
    "fileloc",
    "reg",
    "inf",
    "cpl",
    "msc",
    "gadget",
    "xll",
    "library-ms",
    "searchms",
    "settingcontent-ms",
    "shortcut",
    // pages that run script when opened
    "html",
    "htm",
    "xhtml",
    "svg",
    "xml",
    "mht",
    "mhtml",
    "chm",
];

/// The type check on the path text alone (used when the file can't be resolved, and after resolving).
pub fn classify_str(path: &str) -> OpenKind {
    let p = path.trim();
    let lower = p.to_ascii_lowercase();
    if p.starts_with("\\\\")
        || p.starts_with("//")
        || lower.starts_with("smb:")
        || lower.starts_with("nfs:")
        || lower.starts_with("afp:")
        || lower.starts_with("ftp:")
        || lower.starts_with("webdav:")
        || lower.starts_with("dav:")
    {
        return OpenKind::Refuse; // UNC and network shares (\\?\UNC\… starts with \\ too)
    }
    if lower.starts_with("/dev/") || lower.starts_with("/proc/") || lower.starts_with("/sys/") || lower.starts_with("\\\\.\\") || lower.starts_with("\\\\?\\") {
        return OpenKind::Refuse;
    }
    let name = p.rsplit(['/', '\\']).next().unwrap_or("");
    let ext = match name.rsplit_once('.') {
        Some((stem, e)) if !stem.is_empty() || name.starts_with('.') => e.to_ascii_lowercase(),
        _ => String::new(),
    };
    if REVEAL_EXT.contains(&ext.as_str()) {
        return OpenKind::Reveal;
    }
    if OPEN_EXT.contains(&ext.as_str()) {
        return OpenKind::Open;
    }
    OpenKind::Reveal // unknown types are never launched
}

/// The type check on the actual file: symlinks resolved first, folders open (bundles are revealed), and on Unix a file
/// with an executable bit is revealed whatever its name.
pub fn classify(path: &Path) -> OpenKind {
    let raw = path.to_string_lossy().to_string();
    if classify_str(&raw) == OpenKind::Refuse {
        return OpenKind::Refuse;
    }
    let real = match std::fs::canonicalize(path) {
        Ok(r) => r,
        Err(_) => return classify_str(&raw),
    };
    let real_s = real.to_string_lossy().to_string();
    if classify_str(&real_s) == OpenKind::Refuse {
        return OpenKind::Refuse;
    }
    let meta = match std::fs::metadata(&real) {
        Ok(m) => m,
        Err(_) => return classify_str(&real_s),
    };
    if meta.is_dir() {
        let lower = real_s.to_ascii_lowercase();
        return if lower.ends_with(".app") || lower.ends_with(".pkg") || lower.ends_with(".bundle") || lower.ends_with(".framework") {
            OpenKind::Reveal
        } else {
            OpenKind::Open
        };
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if meta.permissions().mode() & 0o111 != 0 {
            return OpenKind::Reveal;
        }
    }
    classify_str(&real_s)
}

/* ---------------------------------------------------------------- 249 local API checks */

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct LocalApiConfig {
    pub enabled: bool,
    pub port: u16,
    pub token: String,
    pub allow_changes: bool,
    pub allow_archive: bool,
    pub allow_delete: bool,
    /// One exact web origin allowed to call the API (CORS); empty = none.
    pub origin: String,
}

pub const LOCAL_API_DEFAULT_PORT: u16 = 47_821;
pub const LOCAL_API_MAX_BODY: usize = 1024 * 1024;

impl Default for LocalApiConfig {
    fn default() -> Self {
        LocalApiConfig {
            enabled: false,
            port: LOCAL_API_DEFAULT_PORT,
            token: String::new(),
            allow_changes: false,
            allow_archive: false,
            allow_delete: false,
            origin: String::new(),
        }
    }
}

/// An origin the user may allow: scheme://host[:port], nothing else.
pub fn valid_origin(o: &str) -> bool {
    if o.is_empty() {
        return true;
    }
    match url::Url::parse(o) {
        Ok(u) => {
            (u.scheme() == "http" || u.scheme() == "https")
                && u.host_str().is_some()
                && u.path() == "/"
                && u.query().is_none()
                && u.fragment().is_none()
                && u.username().is_empty()
                && !o.ends_with('/')
                && u.origin().ascii_serialization() == o
        }
        Err(_) => false,
    }
}

/// DNS rebinding defence: the Host header must name the loopback listener exactly.
pub fn host_ok(host: Option<&str>, port: u16) -> bool {
    match host {
        Some(h) => {
            let h = h.trim().to_ascii_lowercase();
            h == format!("127.0.0.1:{port}") || h == format!("localhost:{port}")
        }
        None => false,
    }
}

/// No Origin header, or exactly the one the user allowed.
pub fn origin_ok(origin: Option<&str>, allowed: &str) -> bool {
    match origin {
        None => true,
        Some(o) => !allowed.is_empty() && o == allowed,
    }
}

/// Constant-time comparison of the bearer token (the configured token is at least 32 random bytes, hex).
pub fn token_ok(authorization: Option<&str>, expected: &str) -> bool {
    let supplied = match authorization.and_then(|a| a.strip_prefix("Bearer ").or_else(|| a.strip_prefix("bearer "))) {
        Some(s) => s.trim(),
        None => return false,
    };
    if expected.len() < 64 {
        return false;
    }
    let (a, b) = (supplied.as_bytes(), expected.as_bytes());
    let mut diff = (a.len() ^ b.len()) as u32;
    for (i, &y) in b.iter().enumerate() {
        diff |= (a.get(i).copied().unwrap_or(0) ^ y) as u32;
    }
    diff == 0
}

/// Constant-time equality of two secrets; an empty expected value never matches.
pub fn ct_eq(supplied: &str, expected: &str) -> bool {
    let (a, b) = (supplied.as_bytes(), expected.as_bytes());
    let mut diff = (a.len() ^ b.len()) as u32;
    for (i, &y) in b.iter().enumerate() {
        diff |= (a.get(i).copied().unwrap_or(0) ^ y) as u32;
    }
    diff == 0 && !b.is_empty()
}

/// The local capture endpoint's checks (NET-04): the Host header names the listener exactly (a prefix such as
/// "127.0.0.1.attacker.example" was accepted, which DNS rebinding can use), no Origin header (no web page), and the token
/// compared in constant time. → (status line, JSON error) when refused.
pub fn capture_check(host: Option<&str>, has_origin: bool, port: u16, supplied: &str, token: &str) -> Result<(), (&'static str, &'static str)> {
    if !host_ok(host, port) || has_origin {
        return Err(("403 Forbidden", "{\"error\":\"forbidden\"}"));
    }
    if !ct_eq(supplied, token) {
        return Err(("401 Unauthorized", "{\"error\":\"bad token\"}"));
    }
    Ok(())
}

/// At most `max` requests per second.
pub struct RateLimiter {
    hits: VecDeque<Instant>,
    max: usize,
}

impl RateLimiter {
    pub fn new(max: usize) -> Self {
        RateLimiter { hits: VecDeque::new(), max }
    }
    pub fn allow(&mut self, now: Instant) -> bool {
        while let Some(t) = self.hits.front() {
            if now.duration_since(*t) >= Duration::from_secs(1) {
                self.hits.pop_front();
            } else {
                break;
            }
        }
        if self.hits.len() >= self.max {
            return false;
        }
        self.hits.push_back(now);
        true
    }
}

/// What the shell refuses before a request reaches the app: (status, error code).
pub fn api_precheck(
    method: &str,
    path: &str,
    host: Option<&str>,
    origin: Option<&str>,
    authorization: Option<&str>,
    cfg: &LocalApiConfig,
) -> Result<(), (u16, &'static str)> {
    if !host_ok(host, cfg.port) {
        return Err((421, "misdirected"));
    }
    if !origin_ok(origin, &cfg.origin) {
        return Err((403, "origin_not_allowed"));
    }
    if method == "OPTIONS" {
        return Ok(()); // the app answers the CORS preflight (allowed origin only, checked above)
    }
    if !token_ok(authorization, &cfg.token) {
        return Err((401, "unauthorized"));
    }
    let write = !(method == "GET" || method == "HEAD");
    if write && !cfg.allow_changes {
        return Err((403, "read_only"));
    }
    let p = path.split('?').next().unwrap_or("");
    if method == "DELETE" && !cfg.allow_delete {
        return Err((403, "delete_not_allowed"));
    }
    if method == "POST" && p.ends_with("/archive") && !cfg.allow_archive {
        return Err((403, "archive_not_allowed"));
    }
    Ok(())
}

/// A fresh API token: 32 random bytes as 64 hex characters.
pub fn new_api_token() -> String {
    let mut b = [0u8; 32];
    rand::fill(&mut b[..]); // the thread-local CSPRNG (rand 0.10)
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/* ---------------------------------------------------------------- 201 pushed events */

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PushEvent {
    pub calendar_id: String,
    #[serde(default)]
    pub event_id: Option<String>,
    pub task_id: String,
    pub title: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub location: String,
    pub all_day: bool,
    /// "YYYY-MM-DD" (all day) or "YYYY-MM-DDTHH:MM" (local wall time)
    pub start: String,
    pub end: String,
    pub marker: String,
}

/// The marker every pushed event carries: `trellis:task/<id>` (task ids are letters, digits, - and _).
pub fn marker_for(task_id: &str) -> Option<String> {
    if task_id.is_empty() || task_id.len() > 80 || !task_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return None;
    }
    Some(format!("trellis:task/{task_id}"))
}

/// Does this event text (iCalendar, URL or notes) carry the task's marker? Events without it are never changed.
pub fn has_marker(event_text: &str, task_id: &str) -> bool {
    let Some(m) = marker_for(task_id) else { return false };
    // iCalendar folds long lines (CRLF + space): unfold before looking
    let text = event_text.replace("\r\n ", "").replace("\n ", "");
    let mut from = 0;
    while let Some(i) = text[from..].find(m.as_str()) {
        let end = from + i + m.len();
        let next = text[end..].chars().next();
        if !matches!(next, Some(c) if c.is_ascii_alphanumeric() || c == '-' || c == '_') {
            return true;
        }
        from = end;
    }
    false
}

/// The deterministic UID of a task's pushed event (so another device of the same person finds and adopts it).
pub fn event_uid(task_id: &str) -> String {
    format!("trellis-{task_id}@trellis.app")
}

fn ics_text(s: &str) -> String {
    s.replace('\\', "\\\\")
        .replace(';', "\\;")
        .replace(',', "\\,")
        .replace("\r\n", "\\n")
        .replace('\n', "\\n")
        .replace('\r', "")
}

fn fold(line: &str) -> String {
    let mut out = String::new();
    let mut n = 0;
    for c in line.chars() {
        let w = c.len_utf8();
        if n + w > 74 {
            out.push_str("\r\n ");
            n = 1;
        }
        out.push(c);
        n += w;
    }
    out
}

fn ics_date(s: &str) -> Option<String> {
    let b = s.as_bytes();
    if s.len() == 10 && b[4] == b'-' && b[7] == b'-' && s.chars().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit()) {
        return Some(s.replace('-', ""));
    }
    None
}

fn ics_stamp(s: &str) -> Option<String> {
    if s.len() == 16 && s.as_bytes()[10] == b'T' {
        let d = ics_date(&s[..10])?;
        let t = &s[11..];
        if t.len() == 5 && t.as_bytes()[2] == b':' && t.chars().enumerate().all(|(i, c)| i == 2 || c.is_ascii_digit()) {
            return Some(format!("{d}T{}00", t.replace(':', "")));
        }
    }
    None
}

/// The next day of a YYYY-MM-DD date (an all-day DTEND is exclusive).
fn next_day(s: &str) -> Option<String> {
    let y: i32 = s.get(0..4)?.parse().ok()?;
    let m: u32 = s.get(5..7)?.parse().ok()?;
    let d: u32 = s.get(8..10)?.parse().ok()?;
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    let days = [31, if leap { 29 } else { 28 }, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if !(1..=12).contains(&m) || d == 0 || d > days[(m - 1) as usize] {
        return None;
    }
    let (y, m, d) = if d < days[(m - 1) as usize] {
        (y, m, d + 1)
    } else if m < 12 {
        (y, m + 1, 1)
    } else {
        (y + 1, 1, 1)
    };
    Some(format!("{y:04}{m:02}{d:02}"))
}

/// One VEVENT (floating local times; all-day as DATE values) with the marker in URL, X-TRELLIS-TASK and the notes.
pub fn vevent(ev: &PushEvent, dtstamp_utc: &str) -> Result<String, String> {
    let marker = marker_for(&ev.task_id).ok_or("bad task id")?;
    let (ds, de) = if ev.all_day {
        let s = ics_date(&ev.start[..ev.start.len().min(10)]).ok_or("bad start date")?;
        let e = next_day(&ev.end[..ev.end.len().min(10)]).ok_or("bad end date")?;
        (format!("DTSTART;VALUE=DATE:{s}"), format!("DTEND;VALUE=DATE:{e}"))
    } else {
        (
            format!("DTSTART:{}", ics_stamp(&ev.start).ok_or("bad start time")?),
            format!("DTEND:{}", ics_stamp(&ev.end).ok_or("bad end time")?),
        )
    };
    let notes = if ev.notes.trim().is_empty() {
        marker.clone()
    } else {
        format!("{}\n\n{}", ev.notes.trim_end(), marker)
    };
    let mut lines = vec![
        "BEGIN:VEVENT".to_string(),
        format!("UID:{}", event_uid(&ev.task_id)),
        format!("DTSTAMP:{dtstamp_utc}"),
        ds,
        de,
        format!("SUMMARY:{}", ics_text(&ev.title.chars().take(500).collect::<String>())),
        format!("DESCRIPTION:{}", ics_text(&notes.chars().take(8000).collect::<String>())),
        format!("URL:{marker}"),
        format!("X-TRELLIS-TASK:{}", ev.task_id),
    ];
    if !ev.location.trim().is_empty() {
        lines.push(format!("LOCATION:{}", ics_text(&ev.location.chars().take(500).collect::<String>())));
    }
    lines.push("END:VEVENT".into());
    Ok(lines.iter().map(|l| fold(l)).collect::<Vec<_>>().join("\r\n"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_a_question_shows() {
        let args = |a: &[&str]| a.iter().map(ToString::to_string).collect::<Vec<_>>();
        assert_eq!(
            command_line("code", &args(&["-n", "/home/me/my notes"])).as_deref(),
            Some("code -n \"/home/me/my notes\"")
        );
        assert_eq!(
            command_line("sh", &args(&["-c", "say \"hi\"", ""])).as_deref(),
            Some("sh -c \"say \\\"hi\\\"\" \"\"")
        );
        // what would hide or reorder a part of it, or push it out of the window, is not shown but refused
        for bad in ["a\nb", "a\tb", "photo\u{202e}gpj.sh", "a\u{200b}b", "a\u{2028}b", "a\u{2066}b", "a\u{e0041}"] {
            assert_eq!(command_line("open", &args(&[bad])), None, "{bad:?}");
            assert!(!shown_as_is(bad, 100), "{bad:?}");
        }
        assert_eq!(command_line("open", &args(&["x".repeat(1000).as_str()])), None);
        assert!(shown_as_is("/home/me/Übersicht 日本.pdf", 100));
    }

    #[test]
    fn quit_steps() {
        assert_eq!(quit_step("wait"), Some(QuitStep::Wait));
        assert_eq!(quit_step("quit"), Some(QuitStep::Quit));
        assert_eq!(quit_step("stay"), Some(QuitStep::Stay));
        assert_eq!(quit_step("QUIT"), None);
        assert_eq!(quit_step(""), None);
        // the timer quits only for the current, unanswered request
        assert!(quit_on_timeout(3, 3, false, false));
        assert!(!quit_on_timeout(4, 3, false, false), "a stay (or a newer request) moved the id on");
        assert!(!quit_on_timeout(3, 3, true, false), "the page is asking");
        assert!(!quit_on_timeout(3, 3, false, true), "already quitting");
        // e-sec: answers count only for an open request; a second Quit while the page asks quits
        assert!(quit_answer_applies(3, 3, true));
        assert!(!quit_answer_applies(0, 0, false), "no request yet: the page can't quit Trellis");
        assert!(!quit_answer_applies(4, 4, false), "after a stay: no open request");
        assert!(!quit_answer_applies(4, 3, true), "an older request");
        assert!(quit_again_now(true, true));
        assert!(!quit_again_now(true, false) && !quit_again_now(false, false));
    }

    #[test]
    fn window_prefs_parse() {
        assert_eq!(parse_window_prefs(None), WindowPrefs::default());
        let v = serde_json::json!({"close": "quit", "tray": false, "frame": "builtin"});
        let p = parse_window_prefs(Some(&v));
        assert_eq!(
            p,
            WindowPrefs {
                close: "quit".into(),
                tray: false,
                frame: "builtin".into()
            }
        );
        let bad = serde_json::json!({"close": "explode", "frame": 7});
        assert_eq!(
            parse_window_prefs(Some(&bad)),
            WindowPrefs::default(),
            "a broken value falls back to the defaults"
        );
        let partial = serde_json::json!({"close": "ask"});
        assert_eq!(
            parse_window_prefs(Some(&partial)),
            WindowPrefs {
                close: "ask".into(),
                tray: true,
                frame: "system".into()
            }
        );
        let mut q = WindowPrefs::default();
        assert!(q.apply(Some("quit".into()), None, None).is_ok());
        assert_eq!(q.close, "quit");
        assert!(q.apply(Some("nope".into()), None, None).is_err());
        assert!(q.apply(None, None, Some("glass".into())).is_err());
        // the config file round-trips next to sync_folder
        let s = serde_json::to_string(&q).unwrap();
        assert_eq!(serde_json::from_str::<WindowPrefs>(&s).unwrap(), q);
    }

    #[test]
    fn close_and_start() {
        let mut p = WindowPrefs::default();
        assert_eq!(close_action(&p), CloseAction::Hide);
        p.close = "ask".into();
        assert_eq!(close_action(&p), CloseAction::Ask);
        p.close = "quit".into();
        assert_eq!(close_action(&p), CloseAction::Quit);
        p.close = "tray".into();
        p.tray = false;
        assert_eq!(close_action(&p), CloseAction::Quit, "no tray icon: closing quits");
        assert!(!start_hidden(true, &p), "no tray icon: launch at login opens the window");
        p.tray = true;
        assert!(start_hidden(true, &p));
        assert!(!start_hidden(false, &p));
    }

    #[test]
    fn tray_tooltip() {
        assert_eq!(
            tray_text("Trellis · 3 in Today's Focus\n• A\n• B\n• C"),
            "Trellis · 3 in Today's Focus\n• A\n• B\n• C"
        );
        let long = (0..9).map(|i| format!("line {i}")).collect::<Vec<_>>().join("\n");
        assert_eq!(tray_text(&long).lines().count(), 5);
        let wide = "x".repeat(300);
        let t = tray_text(&wide);
        assert_eq!(t.chars().count(), 120);
        assert!(t.ends_with('…'));
        assert_eq!(tray_text("a\u{0007}b\tc"), "abc", "control characters are dropped");
        assert_eq!(tray_first_line("one\ntwo"), "one");
        assert_eq!(tray_text(""), "Trellis");
    }

    #[test]
    fn classify_paths() {
        assert_eq!(classify(Path::new("/tmp/a.sh")), OpenKind::Reveal);
        assert_eq!(classify(Path::new("/tmp/a.pdf")), OpenKind::Open);
        assert_eq!(classify(Path::new("\\\\srv\\x")), OpenKind::Refuse);
        assert_eq!(classify_str("smb://nas/share/a.pdf"), OpenKind::Refuse);
        assert_eq!(classify_str("nfs://nas/a.pdf"), OpenKind::Refuse);
        assert_eq!(classify_str("/dev/sda"), OpenKind::Refuse);
        assert_eq!(classify_str("C:\\Users\\a\\Setup.EXE"), OpenKind::Reveal);
        assert_eq!(classify_str("/home/a/report.final.docx"), OpenKind::Open);
        assert_eq!(classify_str("/home/a/page.html"), OpenKind::Reveal);
        assert_eq!(classify_str("/home/a/Notes.lnk"), OpenKind::Reveal);
        assert_eq!(classify_str("/home/a/README"), OpenKind::Reveal, "unknown types are not launched");
        assert_eq!(classify_str("/home/a/photo.JPG"), OpenKind::Open);
    }

    #[cfg(unix)]
    #[test]
    fn classify_actual_file() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("trellis-n8-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let doc = dir.join("notes.txt");
        std::fs::write(&doc, "hi").unwrap();
        assert_eq!(classify(&doc), OpenKind::Open);
        // the label lies: an executable called .txt is revealed
        std::fs::set_permissions(&doc, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(classify(&doc), OpenKind::Reveal);
        // a symlink named .pdf pointing at a script is judged by its target
        let script = dir.join("run.sh");
        std::fs::write(&script, "#!/bin/sh").unwrap();
        std::fs::set_permissions(&script, std::fs::Permissions::from_mode(0o644)).unwrap();
        let link = dir.join("innocent.pdf");
        let _ = std::fs::remove_file(&link);
        std::os::unix::fs::symlink(&script, &link).unwrap();
        assert_eq!(classify(&link), OpenKind::Reveal);
        assert_eq!(classify(&dir), OpenKind::Open, "folders open");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn local_api_checks() {
        let tok = new_api_token();
        assert_eq!(tok.len(), 64);
        let cfg = LocalApiConfig {
            enabled: true,
            port: 47821,
            token: tok.clone(),
            ..Default::default()
        };
        let auth = format!("Bearer {tok}");
        assert!(host_ok(Some("127.0.0.1:47821"), 47821));
        assert!(host_ok(Some("localhost:47821"), 47821));
        assert!(!host_ok(Some("evil.example:47821"), 47821), "DNS rebinding");
        assert!(!host_ok(Some("127.0.0.1"), 47821));
        assert!(!host_ok(None, 47821));
        assert!(token_ok(Some(&auth), &tok));
        assert!(!token_ok(Some("Bearer nope"), &tok));
        assert!(!token_ok(Some(&format!("Bearer {tok}x")), &tok));
        assert!(!token_ok(None, &tok));
        assert!(!token_ok(Some("Bearer short"), "short"), "a short configured token is never accepted");
        assert_eq!(api_precheck("GET", "/tasks", Some("127.0.0.1:47821"), None, Some(&auth), &cfg), Ok(()));
        assert_eq!(
            api_precheck("GET", "/tasks", Some("127.0.0.1:47821"), None, None, &cfg),
            Err((401, "unauthorized"))
        );
        assert_eq!(
            api_precheck("GET", "/tasks", Some("attacker:47821"), None, Some(&auth), &cfg),
            Err((421, "misdirected"))
        );
        assert_eq!(
            api_precheck("GET", "/tasks", Some("127.0.0.1:47821"), Some("https://evil.example"), Some(&auth), &cfg),
            Err((403, "origin_not_allowed"))
        );
        assert_eq!(
            api_precheck("POST", "/tasks", Some("127.0.0.1:47821"), None, Some(&auth), &cfg),
            Err((403, "read_only"))
        );
        let rw = LocalApiConfig {
            allow_changes: true,
            origin: "http://localhost:3000".into(),
            ..cfg
        };
        assert_eq!(api_precheck("POST", "/tasks", Some("127.0.0.1:47821"), None, Some(&auth), &rw), Ok(()));
        assert_eq!(
            api_precheck("DELETE", "/tasks/a", Some("127.0.0.1:47821"), None, Some(&auth), &rw),
            Err((403, "delete_not_allowed"))
        );
        assert_eq!(
            api_precheck("POST", "/tasks/a/archive", Some("127.0.0.1:47821"), None, Some(&auth), &rw),
            Err((403, "archive_not_allowed"))
        );
        assert_eq!(
            api_precheck("GET", "/tasks", Some("127.0.0.1:47821"), Some("http://localhost:3000"), Some(&auth), &rw),
            Ok(())
        );
        assert!(valid_origin("http://localhost:3000") && valid_origin("https://example.org") && valid_origin(""));
        assert!(
            !valid_origin("http://localhost:3000/") && !valid_origin("javascript:alert(1)") && !valid_origin("https://a.example/path") && !valid_origin("*")
        );
        let mut rl = RateLimiter::new(20);
        let t0 = Instant::now();
        assert!((0..20).all(|_| rl.allow(t0)));
        assert!(!rl.allow(t0), "the 21st request in a second is refused");
        assert!(rl.allow(t0 + Duration::from_millis(1001)));
    }

    /// NET-04: the capture endpoint (lib.rs handle_capture) checked the Host header by prefix and the token with `!=`.
    #[test]
    fn capture_endpoint_checks() {
        let tok = "0123456789abcdef0123456789abcdef";
        assert_eq!(capture_check(Some("127.0.0.1:5000"), false, 5000, tok, tok), Ok(()));
        assert_eq!(capture_check(Some("localhost:5000"), false, 5000, tok, tok), Ok(()));
        for h in [
            "127.0.0.1.attacker.example:5000",
            "localhost.attacker.example:5000",
            "127.0.0.1:5001",
            "127.0.0.1",
        ] {
            assert_eq!(
                capture_check(Some(h), false, 5000, tok, tok),
                Err(("403 Forbidden", "{\"error\":\"forbidden\"}")),
                "{h}"
            );
        }
        assert!(capture_check(None, false, 5000, tok, tok).is_err());
        assert!(
            capture_check(Some("127.0.0.1:5000"), true, 5000, tok, tok).is_err(),
            "a web page (Origin) is refused"
        );
        assert_eq!(
            capture_check(Some("127.0.0.1:5000"), false, 5000, "nope", tok),
            Err(("401 Unauthorized", "{\"error\":\"bad token\"}"))
        );
        assert!(capture_check(Some("127.0.0.1:5000"), false, 5000, &format!("{tok}x"), tok).is_err());
        assert!(
            capture_check(Some("127.0.0.1:5000"), false, 5000, "", "").is_err(),
            "an empty token never matches"
        );
        assert!(ct_eq(tok, tok) && !ct_eq("", tok) && !ct_eq(&tok[..31], tok));
    }

    /// The shared calendar-marker vectors (also run against the macOS script's JavaScript by
    /// app/test/native-contract.test.js).
    #[test]
    fn marker_vectors() {
        let v: serde_json::Value = serde_json::from_str(include_str!("../../../app/test/fixtures/native-contract/calendar-marker.json")).unwrap();
        let cases = v["cases"].as_array().unwrap();
        assert!(cases.len() >= 10);
        for c in cases {
            let (name, id, text, ours) = (
                c["name"].as_str().unwrap(),
                c["taskId"].as_str().unwrap(),
                c["text"].as_str().unwrap(),
                c["ours"].as_bool().unwrap(),
            );
            assert_eq!(has_marker(text, id), ours, "{name}");
        }
    }

    #[test]
    fn pushed_event_text() {
        let ev = PushEvent {
            calendar_id: "c".into(),
            event_id: None,
            task_id: "t1".into(),
            title: "Call Ann, re: quote".into(),
            notes: "Line 1\nLine 2".into(),
            location: "Office".into(),
            all_day: false,
            start: "2026-11-18T10:00".into(),
            end: "2026-11-18T10:45".into(),
            marker: "trellis:task/t1".into(),
        };
        let v = vevent(&ev, "20261117T100000Z").unwrap();
        assert!(v.contains("DTSTART:20261118T100000") && v.contains("DTEND:20261118T104500"));
        assert!(v.contains("SUMMARY:Call Ann\\, re: quote"));
        assert!(v.contains("URL:trellis:task/t1") && v.contains("UID:trellis-t1@trellis.app"));
        assert!(has_marker(&v, "t1"));
        assert!(
            !has_marker("BEGIN:VEVENT\r\nSUMMARY:Call Ann, re: quote\r\nEND:VEVENT", "t1"),
            "same title, no marker: not ours"
        );
        assert!(!has_marker(&v, "t2"));
        let day = PushEvent {
            all_day: true,
            start: "2026-12-31".into(),
            end: "2026-12-31".into(),
            ..ev.clone()
        };
        let d = vevent(&day, "20261117T100000Z").unwrap();
        assert!(d.contains("DTSTART;VALUE=DATE:20261231") && d.contains("DTEND;VALUE=DATE:20270101"));
        assert!(marker_for("../x").is_none());
        let bad = PushEvent {
            start: "tomorrow".into(),
            ..ev
        };
        assert!(vevent(&bad, "20261117T100000Z").is_err());
    }
}
