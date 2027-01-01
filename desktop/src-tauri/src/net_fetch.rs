//! The guarded native HTTP of the desktop shell (clean code audit TOOL-09: moved out of src/lib.rs unchanged): the
//! `http_request`, `fetch_ics` and `image_fetch` commands, the address checks behind them (no link-local, metadata or reserved
//! addresses; private and loopback ones only for an approved host; the connection pinned to the checked addresses),
//! the native approval prompt and the redirect and size limits. Loaded by src/lib.rs (`mod net_fetch`); tested by the
//! crate's unit tests in src/lib.rs (`cargo test --lib`) and app/test/redteam-client.smoke.js RTC-05.

use super::*;

/* ---------------------------------------------------------------- native HTTP */
// Red-team fix SUP-04 (mirrored in app/test/redteam-client.smoke.js RTC-05, Rust tests below). `http_request` lets the
// webview reach hosts without CORS (WebDAV, Google Drive, the user's sync server, AI providers, link previews, ICS, issue
// sources), so any script in the page could use it. It is guarded here, not in the page:
//  - https only; plain http only to a host the person approved in a native dialog. No user:pass@ in addresses.
//  - The shell resolves the host itself and checks every address: link-local (169.254/16, fe80::/10, cloud metadata),
//    unspecified, multicast and reserved addresses are never reached; loopback / private / CGNAT / ULA addresses only for
//    an approved host. The connection is pinned to the checked addresses (no DNS rebinding between check and connect).
//  - Every request goes only to a host the person approved once (red-team NAT-01: a data-returning GET to any host was a
//    two-way channel, and an unprompted POST to Google with a caller's own bearer token an upload to someone else's Drive).
//    The one exception is the app's own update check (one exact address). Google sign-in and Drive share one approval
//    (HOST_GROUPS). Calendar feeds (fetch_ics: GET only, the body must be an iCalendar document) need the person to
//    approve the feed's host once as a calendar source ("trustedFeedHosts"); that approval covers fetch_ics only. A feed
//    may then redirect to another public https host without a new prompt (each hop is still checked).
//  - Redirects are followed here (at most 5), each hop checked again; Authorization / cookies are dropped when the origin changes.
//  - The response is capped while it streams (25 MB; calendars 10 MB).
//  - Pictures from other sites come through here too (image_fetch: GET only, the body must be a picture), because an image's
//    address can carry data out as well as any request: the page's own policy (tauri.conf.json img-src) loads none. Their
//    hosts are approved on their own ("trustedImageHosts"), every redirect hop included.
// Approvals are remembered in desktop.json ("trustedHosts", "trustedFeedHosts", "trustedImageHosts"). Only the main window may call these commands (capabilities/).

pub(crate) const HTTP_MAX: usize = 25 * 1024 * 1024;
pub(crate) const ICS_MAX: usize = 10 * 1024 * 1024;
pub(crate) const IMAGE_MAX: usize = 20 * 1024 * 1024;
pub(crate) const MAX_REDIRECTS: usize = 5;
/// Hosts approved together, so one prompt covers a service that spans several (Google sign-in and Drive sync).
pub(crate) const HOST_GROUPS: &[&[&str]] = &[&["oauth2.googleapis.com", "www.googleapis.com"]];
/// Exact addresses the app itself reads (GET / HEAD) without a prompt: the update check in app/js/platform/platform.js.
pub(crate) const BUILTIN_READ_URLS: &[&str] = &["https://api.github.com/repos/walshd1/trellis/releases/latest"];

/// The hosts one approval of `host` covers (itself, plus the rest of its group).
pub(crate) fn host_group(host: &str) -> Vec<String> {
    HOST_GROUPS
        .iter()
        .find(|g| g.contains(&host))
        .map_or_else(|| vec![host.to_string()], |g| g.iter().map(ToString::to_string).collect())
}

/// What a request is for: any `http_request` call, or a calendar feed whose body is checked to be an iCalendar document
/// (FeedHop: a redirect hop of a feed whose first address the person approved), or a picture whose body is checked to be one
/// (Image: asks for the host; ImageQuiet: refused instead of asking, for pictures nobody clicked).
#[derive(Debug, PartialEq, Clone, Copy)]
pub(crate) enum Purpose {
    Any,
    Feed,
    FeedHop,
    Image,
    ImageQuiet,
}

impl Purpose {
    fn picture(self) -> bool {
        matches!(self, Purpose::Image | Purpose::ImageQuiet)
    }
}

/// Whether `bytes` are a picture a page can show: PNG, JPEG, GIF, WebP, BMP, AVIF, or an SVG served as one. The answer of any
/// other address never reaches the page through image_fetch.
pub(crate) fn is_picture(bytes: &[u8], content_type: &str) -> bool {
    let at = |i: usize, magic: &[u8]| bytes.get(i..i + magic.len()) == Some(magic);
    at(0, b"\x89PNG\r\n\x1a\n")
        || at(0, b"\xff\xd8\xff")
        || at(0, b"GIF8")
        || (at(0, b"RIFF") && at(8, b"WEBP"))
        || at(0, b"BM")
        || at(4, b"ftypavif")
        || (content_type.to_ascii_lowercase().starts_with("image/svg+xml") && at(0, b"<"))
}

/// Addresses never reached, approved or not. The special-purpose ranges are kept in step with the app's
/// `W10A.hostOk` (js/notes/app-link-previews.js) and the sync server's `safe-fetch.js` (IANA special-purpose registries).
pub(crate) fn ip_never(ip: &IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => {
            let o = v.octets();
            v.is_unspecified()
                || v.is_link_local()
                || v.is_multicast()
                || v.is_broadcast()
                || o[0] == 0
                || o[0] >= 240
                || (o[0] == 192 && o[1] == 0 && (o[2] == 0 || o[2] == 2)) // IETF protocol assignments, TEST-NET-1
                || (o[0] == 192 && o[1] == 88 && o[2] == 99) // deprecated 6to4 relay anycast
                || (o[0] == 198 && o[1] == 51 && o[2] == 100) // TEST-NET-2
                || (o[0] == 203 && o[1] == 0 && o[2] == 113) // TEST-NET-3
                || *v == std::net::Ipv4Addr::new(100, 100, 100, 200)
        }
        IpAddr::V6(v) => {
            if let Some(m) = embedded_v4(v) {
                return ip_never(&IpAddr::V4(m));
            }
            let s = v.segments();
            v.is_unspecified()
                || v.is_multicast()
                || (s[0] & 0xffc0) == 0xfe80
                || (s[0] & 0xffc0) == 0xfec0
                || (s[..6] == [0; 6] && !v.is_loopback()) // deprecated IPv4-compatible ::a.b.c.d
                || (s[..4] == [0; 4] && s[4] == 0xffff && s[5] == 0) // IPv4-translated ::ffff:0:a.b.c.d
                || (s[0] == 0x100 && s[1] == 0 && s[2] == 0 && s[3] < 2) // discard-only 100::/64, dummy 100:0:0:1::/64
                || (s[0] == 0x2001 && s[1] < 0x200) // IETF protocol assignments 2001::/23 (Teredo 2001::/32, benchmarking, ORCHID)
                || (s[0] == 0x2001 && s[1] == 0xdb8) // documentation
                || s[0] == 0x3fff // documentation 3fff::/20
                || s[0] == 0x5f00 // SRv6 SIDs
                || *v == "fd00:ec2::254".parse::<std::net::Ipv6Addr>().unwrap()
        }
    }
}

/// IPv4 inside an IPv6 address (mapped ::ffff:a.b.c.d, NAT64 64:ff9b::/96, 6to4 2002::/16).
pub(crate) fn embedded_v4(v: &std::net::Ipv6Addr) -> Option<std::net::Ipv4Addr> {
    if let Some(m) = v.to_ipv4_mapped() {
        return Some(m);
    }
    let s = v.segments();
    if s[0] == 0x64 && s[1] == 0xff9b && s[2..6] == [0, 0, 0, 0] {
        return Some(std::net::Ipv4Addr::new((s[6] >> 8) as u8, s[6] as u8, (s[7] >> 8) as u8, s[7] as u8));
    }
    if s[0] == 0x2002 {
        return Some(std::net::Ipv4Addr::new((s[1] >> 8) as u8, s[1] as u8, (s[2] >> 8) as u8, s[2] as u8));
    }
    None
}

/// The local network and this computer: allowed only for an approved host.
pub(crate) fn ip_local(ip: &IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => {
            let o = v.octets();
            v.is_loopback() || v.is_private() || (o[0] == 100 && (64..128).contains(&o[1])) || (o[0] == 198 && (o[1] == 18 || o[1] == 19))
        }
        IpAddr::V6(v) => {
            if let Some(m) = embedded_v4(v) {
                return ip_local(&IpAddr::V4(m));
            }
            let s = v.segments();
            v.is_loopback() || (s[0] & 0xfe00) == 0xfc00 || (s[0] == 0x64 && s[1] == 0xff9b && s[2] == 1)
            // ULA, local-use NAT64 64:ff9b:1::/48
        }
    }
}

pub(crate) fn is_private_host(host: &str) -> bool {
    let h = host.trim_start_matches('[').trim_end_matches(']').to_ascii_lowercase();
    if h == "localhost" || h.ends_with(".localhost") || h.ends_with(".local") || h.ends_with(".lan") || h.ends_with(".home.arpa") || h.ends_with(".internal") {
        return true;
    }
    match h.parse::<IpAddr>() {
        Ok(ip) => ip_local(&ip) || ip_never(&ip),
        Err(_) => false,
    }
}

/// What a request needs before it may go out.
#[derive(Debug, PartialEq)]
pub(crate) enum Need {
    Go,
    Approve(String),
}

pub(crate) fn host_of(u: &url::Url) -> Result<String, String> {
    let h = u.host_str().ok_or("The address has no host.")?;
    Ok(h.trim_start_matches('[').trim_end_matches(']').trim_end_matches('.').to_ascii_lowercase())
}

/// Checks that need no DNS: scheme, credentials, literal addresses, local names, unapproved hosts.
pub(crate) fn check_target(u: &url::Url, reads: bool, purpose: Purpose, approved: bool) -> Result<Need, String> {
    if !u.username().is_empty() || u.password().is_some() {
        return Err("Addresses with a user name or password are not fetched.".into());
    }
    let host = host_of(u)?;
    if host.is_empty() {
        return Err("The address has no host.".into());
    }
    if let Ok(ip) = host.parse::<IpAddr>() {
        if ip_never(&ip) {
            return Err(format!("Trellis doesn't connect to {host} (a link-local, metadata or reserved address)."));
        }
    }
    let mut need = Need::Go;
    match u.scheme() {
        "https" => {}
        "http" => {
            if !approved {
                need = Need::Approve(format!("Trellis wants to connect to {host} over plain http (unencrypted)."));
            }
        }
        s => return Err(format!("Unsupported URL scheme: {s}")),
    }
    if need == Need::Go && !approved && is_private_host(&host) {
        need = Need::Approve(format!("Trellis wants to connect to {host} on your local network or this computer."));
    }
    if need == Need::Go && !approved {
        let builtin = reads && (purpose == Purpose::FeedHop || BUILTIN_READ_URLS.contains(&u.as_str()));
        if !builtin {
            need = Need::Approve(if purpose.picture() {
                format!("Trellis wants to show pictures from {host}. That site then sees when they are shown.")
            } else if purpose != Purpose::Any {
                format!("Trellis wants to read a calendar feed from {host}.")
            } else if reads {
                format!("Trellis wants to fetch data from {host}.")
            } else {
                format!("Trellis wants to send data to {host}.")
            });
        }
    }
    Ok(need)
}

/// Checks on the resolved addresses.
pub(crate) fn check_addrs(host: &str, addrs: &[std::net::SocketAddr], approved: bool) -> Result<Need, String> {
    if addrs.is_empty() {
        return Err(format!("{host} could not be resolved."));
    }
    let mut need = Need::Go;
    for a in addrs {
        let ip = a.ip();
        if ip_never(&ip) {
            return Err(format!(
                "Trellis doesn't connect to {host}: it points to a link-local, metadata or reserved address ({ip})."
            ));
        }
        if ip_local(&ip) && !approved {
            need = Need::Approve(format!("{host} points to your local network or this computer ({ip})."));
        }
    }
    Ok(need)
}

pub(crate) async fn resolve(u: &url::Url) -> Result<Vec<std::net::SocketAddr>, String> {
    use std::net::ToSocketAddrs;
    let host = host_of(u)?;
    let port = u.port_or_known_default().ok_or("The address has no port.")?;
    if let Ok(ip) = host.parse::<IpAddr>() {
        return Ok(vec![std::net::SocketAddr::new(ip, port)]);
    }
    tauri::async_runtime::spawn_blocking(move || (host.as_str(), port).to_socket_addrs().map(Iterator::collect::<Vec<_>>))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("DNS: {e}"))
}

/// Whether the person approved `host` (for a feed or a picture: as a general host, or for that purpose).
pub(crate) fn host_approved(app: &AppHandle, host: &str, purpose: Purpose) -> bool {
    let st = app.state::<AppState>();
    let cfg = st.config.locked();
    let has = |l: &Option<Vec<String>>| l.as_ref().is_some_and(|v| v.iter().any(|h| h == host));
    has(&cfg.trusted_hosts)
        || match purpose {
            Purpose::Any => false,
            Purpose::Feed | Purpose::FeedHop => has(&cfg.trusted_feed_hosts),
            Purpose::Image | Purpose::ImageQuiet => has(&cfg.trusted_image_hosts),
        }
}

/// Native dialog: only the person can approve a host; a script can't click it.
pub(crate) async fn approve_host(app: &AppHandle, host: &str, reason: &str, purpose: Purpose) -> Result<bool, String> {
    let st = app.state::<AppState>();
    if purpose == Purpose::ImageQuiet || st.net_denied.locked().contains(host) {
        return Ok(false);
    }
    let a = app.clone();
    let names = if purpose != Purpose::Any { vec![host.to_string()] } else { host_group(host) };
    let msg = if purpose.picture() {
        format!("{reason}\n\nAllow pictures from {host}?")
    } else if purpose != Purpose::Any {
        format!("{reason}\n\nAllow Trellis to read calendar feeds from {host}? Only allow calendars you subscribed to yourself.")
    } else {
        format!("{reason}\n\nAllow Trellis to use {}? Only allow addresses you set up yourself (your sync server, WebDAV folder, Google Drive, AI endpoint, calendar or issue tracker).", names.join(", "))
    };
    let ok = tauri::async_runtime::spawn_blocking(move || {
        use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
        let st = a.state::<AppState>();
        let _one = st.net_ask.locked(); // one prompt at a time
        a.dialog()
            .message(msg)
            .title("Trellis network access")
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancel)
            .blocking_show()
    })
    .await
    .map_err(|e| e.to_string())?;
    if ok {
        let cfg = {
            let mut c = st.config.locked();
            let list = match purpose {
                Purpose::Any => &mut c.trusted_hosts,
                Purpose::Feed | Purpose::FeedHop => &mut c.trusted_feed_hosts,
                Purpose::Image | Purpose::ImageQuiet => &mut c.trusted_image_hosts,
            }
            .get_or_insert_with(Vec::new);
            for h in names {
                if !list.contains(&h) {
                    list.push(h);
                }
            }
            c.clone()
        };
        save_json(app, "desktop.json", &cfg)?;
    } else {
        st.net_denied.locked().insert(host.to_string());
    }
    Ok(ok)
}

/// The address with a host name's trailing dot taken off ("example.com." is "example.com"). The checks and the pinned
/// addresses are keyed on the name without the dot; left in the address, the client looked the dotted name up a second
/// time, after the check, and connected to whatever that answer was.
pub(crate) fn without_trailing_dot(u: &mut url::Url) -> Result<(), String> {
    let h = match u.host_str() {
        Some(h) if h.ends_with('.') => h.trim_end_matches('.').to_string(),
        _ => return Ok(()),
    };
    if h.is_empty() {
        return Err("The address has no host.".into());
    }
    u.set_host(Some(&h)).map_err(|e| format!("Bad host: {e}"))
}

/// Headers that carry a credential: dropped when a redirect leads to another origin. The same names as the sync
/// server drops (server/src/safe-fetch.js), plus the API-key headers the desktop app's own callers send.
pub(crate) fn is_credential_header(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "authorization"
            | "cookie"
            | "proxy-authorization"
            | "private-token"
            | "x-api-key"
            | "x-goog-api-key"
            | "api-key"
            | "x-redmine-api-key"
            | "x-bugzilla-api-key"
            | "shortcut-token"
            | "x-trellis-device"
            | "x-auth-token"
    )
}

pub(crate) const DROP_HEADERS: &[&str] = &[
    "host",
    "connection",
    "keep-alive",
    "proxy-authorization",
    "proxy-connection",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
    "content-length",
];

pub(crate) struct Fetched {
    status: u16,
    headers: HashMap<String, String>,
    bytes: Vec<u8>,
}

/// The guarded fetch behind http_request and fetch_ics.
#[allow(clippy::too_many_arguments)] // one call per command; the parameters are the command's own
pub(crate) async fn guarded_fetch(
    app: &AppHandle,
    method: &str,
    url: &str,
    headers: HashMap<String, String>,
    body: Option<String>,
    timeout: u64,
    cap: usize,
    purpose: Purpose,
) -> Result<Fetched, String> {
    let mut m = reqwest::Method::from_bytes(method.to_ascii_uppercase().as_bytes()).map_err(|e| e.to_string())?;
    let mut u = url::Url::parse(url).map_err(|e| format!("Invalid URL: {e}"))?;
    let mut hdrs: Vec<(String, String)> = headers
        .into_iter()
        .filter(|(k, _)| !DROP_HEADERS.contains(&k.to_ascii_lowercase().as_str()))
        .collect();
    let mut body = body;
    let mut purpose = purpose;
    for _hop in 0..=MAX_REDIRECTS {
        let reads = m == reqwest::Method::GET || m == reqwest::Method::HEAD;
        without_trailing_dot(&mut u)?;
        let host = host_of(&u)?;
        let approved = host_approved(app, &host, purpose);
        let need = check_target(&u, reads, purpose, approved)?;
        let addrs = resolve(&u).await?;
        let need2 = check_addrs(&host, &addrs, approved)?;
        let ask = match (need, need2) {
            (Need::Approve(r), _) | (_, Need::Approve(r)) => Some(r),
            _ => None,
        };
        if let Some(reason) = ask {
            if !approve_host(app, &host, &reason, purpose).await? {
                return Err(format!("Network access to {host} was not allowed."));
            }
        }
        let mut cb = reqwest::Client::builder()
            .timeout(Duration::from_secs(timeout))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent(concat!("Trellis/", env!("CARGO_PKG_VERSION")));
        if host.parse::<IpAddr>().is_err() {
            cb = cb.resolve_to_addrs(&host, &addrs);
        }
        let client = cb.build().map_err(|e| e.to_string())?;
        let mut req = client.request(m.clone(), u.clone());
        for (k, v) in &hdrs {
            req = req.header(k.as_str(), v.as_str());
        }
        if let Some(b) = &body {
            req = req.body(b.clone());
        }
        let mut res = req.send().await.map_err(|e| e.to_string())?;
        let status = res.status().as_u16();
        if matches!(status, 301 | 302 | 303 | 307 | 308) {
            let loc = res
                .headers()
                .get("location")
                .and_then(|v| v.to_str().ok())
                .ok_or("Redirect without a location.")?
                .to_string();
            let next = u.join(&loc).map_err(|e| format!("Bad redirect: {e}"))?;
            if next.origin() != u.origin() {
                hdrs.retain(|(k, _)| !is_credential_header(k));
            }
            if status == 303 || ((status == 301 || status == 302) && m == reqwest::Method::POST) {
                m = reqwest::Method::GET;
                body = None;
            }
            u = next;
            if purpose == Purpose::Feed {
                purpose = Purpose::FeedHop;
            }
            continue;
        }
        if res.content_length().unwrap_or(0) as usize > cap {
            return Err("Response too large".into());
        }
        let headers = res
            .headers()
            .iter()
            .map(|(k, v)| (k.as_str().to_string(), v.to_str().unwrap_or("").to_string()))
            .collect();
        let mut bytes: Vec<u8> = Vec::new();
        while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
            if bytes.len() + chunk.len() > cap {
                return Err("Response too large".into());
            }
            bytes.extend_from_slice(&chunk);
        }
        return Ok(Fetched { status, headers, bytes });
    }
    Err("Too many redirects.".into())
}

#[derive(Serialize)]
pub(crate) struct HttpResponse {
    status: u16,
    headers: HashMap<String, String>,
    body: String,
}

#[tauri::command]
pub(crate) async fn http_request(
    app: AppHandle,
    method: String,
    url: String,
    headers: Option<HashMap<String, String>>,
    body: Option<String>,
    secret: Option<crate::held_secrets::SecretUse>,
) -> Result<HttpResponse, String> {
    let mut headers = headers.unwrap_or_default();
    if let Some(s) = &secret {
        let (name, value) = crate::held_secrets::header(&app, &url, s).await?;
        headers.retain(|k, _| !k.eq_ignore_ascii_case(&name));
        headers.insert(name, value);
    }
    let f = guarded_fetch(&app, &method, &url, headers, body, 45, HTTP_MAX, Purpose::Any).await?;
    Ok(HttpResponse {
        status: f.status,
        headers: f.headers,
        body: String::from_utf8_lossy(&f.bytes).to_string(),
    })
}

/// Calendar feed (iCal URL) for the web page's calendar subscriptions (app js/wave6-data.js): many calendar hosts
/// send no CORS headers, so the webview cannot read them; the shell fetches them natively. GET only (webcal:// is read
/// as https://), the same guard as http_request, 20 s, 10 MB, and the body must be an iCalendar document. The feed's host
/// must be one the person approved as a calendar source (native dialog on first use; see check_target).
#[tauri::command]
pub(crate) async fn fetch_ics(app: AppHandle, url: String) -> Result<String, String> {
    let raw = if url.to_ascii_lowercase().starts_with("webcal://") {
        format!("https://{}", &url[9..])
    } else {
        url
    };
    let mut h = HashMap::new();
    h.insert("Accept".to_string(), "text/calendar, text/plain;q=0.8, */*;q=0.5".to_string());
    let f = guarded_fetch(&app, "GET", &raw, h, None, 20, ICS_MAX, Purpose::Feed).await?;
    if !(200..300).contains(&f.status) {
        return Err(format!("HTTP {}", f.status));
    }
    let text = String::from_utf8_lossy(&f.bytes).to_string();
    if !text.chars().take(2000).collect::<String>().to_ascii_uppercase().contains("BEGIN:VCALENDAR") {
        return Err("That address did not return a calendar (.ics).".into());
    }
    Ok(text)
}

/// A picture from another site, for app/js/platform/desktop-images.js. `ask`: the person clicked it, so an unapproved host
/// is asked for; otherwise it is refused and the page shows the picture as not loaded.
#[tauri::command]
pub(crate) async fn image_fetch(app: AppHandle, url: String, ask: bool) -> Result<tauri::ipc::Response, String> {
    let mut h = HashMap::new();
    h.insert("Accept".to_string(), "image/*".to_string());
    let purpose = if ask { Purpose::Image } else { Purpose::ImageQuiet };
    let f = guarded_fetch(&app, "GET", &url, h, None, 30, IMAGE_MAX, purpose).await?;
    if !(200..300).contains(&f.status) {
        return Err(format!("HTTP {}", f.status));
    }
    if !is_picture(&f.bytes, f.headers.get("content-type").map_or("", String::as_str)) {
        return Err("That address did not return a picture.".into());
    }
    Ok(tauri::ipc::Response::new(f.bytes))
}
