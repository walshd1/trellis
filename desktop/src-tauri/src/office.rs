//! Local document conversion with LibreOffice (app CONTRACT.md "Office exports", docs/SECURITY-MODEL.md).
//!
//! The web app writes OpenDocument files itself (app/lib/odf.js). When LibreOffice is installed on this computer, the
//! export dialog also offers "PDF / Word / PowerPoint via LibreOffice": js/platform.js hands the ODF bytes to
//! `office_convert` (raw IPC body, kind and target in headers) and gets the converted file back.
//!
//! The same rules as the sync server's /v1/convert (server/src/convert.js), in Rust:
//!   - the package must be a Trellis-shaped ODF file: a stored `mimetype` first naming the expected kind, stored entries
//!     only, a fixed set of part names (content / styles / meta / manifest, real pictures), and no active or external
//!     content in its XML (DTDs, scripts, event listeners, objects, forms, DDE, linked sections / tables / fonts /
//!     templates, formulas, non-web links or non-package images). The app re-packs its file through the shared
//!     sanitiser before sending it; this re-checks, because any script in the window could call the command;
//!   - soffice runs without a shell, with fixed file names in a fresh private temp directory, a fresh profile
//!     (-env:UserInstallation) whose registry turns macros, active content, link updates and recalculation off, an empty
//!     environment (plus PATH / HOME / TMPDIR, and proxies pointed at a closed local port), and a wall-clock timeout
//!     that kills its whole process group; the directory is removed afterwards, whatever happened.
//! LibreOffice is found at TRELLIS_LIBREOFFICE (an absolute path), on PATH, or in the usual install places.

use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const MAX_IN: usize = 50 * 1024 * 1024;
const MAX_OUT: u64 = 200 * 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(90);

pub fn mime_of(kind: &str) -> Option<&'static str> {
    match kind {
        "odt" => Some("application/vnd.oasis.opendocument.text"),
        "ods" => Some("application/vnd.oasis.opendocument.spreadsheet"),
        "odp" => Some("application/vnd.oasis.opendocument.presentation"),
        _ => None,
    }
}
/// LibreOffice export filter for a kind → target (explicit, so the output never depends on type detection).
pub fn filter(kind: &str, to: &str) -> Option<&'static str> {
    match (kind, to) {
        ("odt", "pdf") => Some("pdf:writer_pdf_Export"),
        ("odt", "docx") => Some("docx:MS Word 2007 XML"),
        ("ods", "pdf") => Some("pdf:calc_pdf_Export"),
        ("ods", "xlsx") => Some("xlsx:Calc MS Excel 2007 XML"),
        ("odp", "pdf") => Some("pdf:impress_pdf_Export"),
        ("odp", "pptx") => Some("pptx:Impress MS PowerPoint 2007 XML"),
        _ => None,
    }
}
fn infilter(kind: &str) -> &'static str {
    match kind {
        "ods" => "calc8",
        "odp" => "impress8",
        _ => "writer8",
    }
}

const REGISTRY: &str = concat!(
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<oor:items xmlns:oor=\"http://openoffice.org/2001/registry\" xmlns:xs=\"http://www.w3.org/2001/XMLSchema\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\">",
    "<item oor:path=\"/org.openoffice.Office.Common/Security/Scripting\"><prop oor:name=\"DisableMacrosExecution\" oor:op=\"fuse\"><value>true</value></prop></item>",
    "<item oor:path=\"/org.openoffice.Office.Common/Security/Scripting\"><prop oor:name=\"MacroSecurityLevel\" oor:op=\"fuse\"><value>3</value></prop></item>",
    "<item oor:path=\"/org.openoffice.Office.Common/Security/Scripting\"><prop oor:name=\"DisableActiveContent\" oor:op=\"fuse\"><value>true</value></prop></item>",
    "<item oor:path=\"/org.openoffice.Office.Common/Security/Scripting\"><prop oor:name=\"BlockUntrustedRefererLinks\" oor:op=\"fuse\"><value>true</value></prop></item>",
    "<item oor:path=\"/org.openoffice.Office.Writer/Content/Update\"><prop oor:name=\"Link\" oor:op=\"fuse\"><value>0</value></prop></item>",
    "<item oor:path=\"/org.openoffice.Office.Calc/Content/Update\"><prop oor:name=\"Link\" oor:op=\"fuse\"><value>1</value></prop></item>",
    "<item oor:path=\"/org.openoffice.Office.Calc/Formula/Load\"><prop oor:name=\"ODFRecalcMode\" oor:op=\"fuse\"><value>1</value></prop></item>",
    "<item oor:path=\"/org.openoffice.Office.Common/Misc\"><prop oor:name=\"FirstRun\" oor:op=\"fuse\"><value>false</value></prop></item>",
    "<item oor:path=\"/org.openoffice.Office.Jobs/Jobs/org.openoffice.Office.Jobs:Job['UpdateCheck']/Arguments\"><prop oor:name=\"AutoCheckEnabled\" oor:op=\"fuse\"><value>false</value></prop></item>",
    "</oor:items>\n"
);

fn executable(p: &Path) -> bool {
    match std::fs::metadata(p) {
        Ok(m) if m.is_file() => {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                m.permissions().mode() & 0o111 != 0
            }
            #[cfg(not(unix))]
            {
                true
            }
        }
        _ => false,
    }
}
/// soffice: TRELLIS_LIBREOFFICE (absolute), else PATH, else the usual install places.
pub fn find_soffice() -> Option<PathBuf> {
    if let Ok(v) = std::env::var("TRELLIS_LIBREOFFICE") {
        let p = PathBuf::from(v.trim());
        return if p.is_absolute() && executable(&p) { Some(p) } else { None };
    }
    let names: &[&str] = if cfg!(windows) { &["soffice.exe"] } else { &["soffice", "libreoffice"] };
    if let Some(path) = std::env::var_os("PATH") {
        for d in std::env::split_paths(&path).filter(|d| d.is_absolute()) {
            for n in names {
                let p = d.join(n);
                if executable(&p) {
                    return Some(p);
                }
            }
        }
    }
    [
        "/usr/bin/soffice",
        "/usr/lib/libreoffice/program/soffice",
        "/opt/libreoffice/program/soffice",
        "/Applications/LibreOffice.app/Contents/MacOS/soffice",
        "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
        "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
    ]
    .iter()
    .map(PathBuf::from)
    .find(|p| executable(p))
}

fn u16le(b: &[u8], i: usize) -> Option<usize> {
    b.get(i..i + 2).map(|s| u16::from_le_bytes([s[0], s[1]]) as usize)
}
fn u32le(b: &[u8], i: usize) -> Option<usize> {
    b.get(i..i + 4).map(|s| u32::from_le_bytes([s[0], s[1], s[2], s[3]]) as usize)
}
/// Markup that is active or points outside the package: element names (a tag starting with it) and attribute names
/// (a space before it inside a tag). Only markup is checked, never text, so a note that mentions "script:" still converts.
const FORBIDDEN: &[&str] = &[
    "!DOCTYPE", "!ENTITY", "office:scripts", "script:", "office:event-listeners", "presentation:event-listener", "presentation:sound", "draw:object",
    "draw:plugin", "draw:applet", "draw:floating-frame", "office:dde-source", "text:dde-connection", "table:dde-link", "text:section-source",
    "table:table-source", "table:cell-range-source", "office:forms", "form:", "table:formula", "meta:template", "meta:auto-reload",
    "svg:font-face-uri", "svg:font-face-src", "text:execute-macro", "text:script", "text:database-", "table:database-source", "table:data-pilot",
];
fn picture_name(n: &str) -> bool {
    let Some(rest) = n.strip_prefix("Pictures/") else { return false };
    let ok_chars = !rest.is_empty() && rest.len() <= 124 && rest.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-');
    let lower = rest.to_ascii_lowercase();
    ok_chars && [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"].iter().any(|e| lower.ends_with(e))
}
/// The markup of an XML text: what lies between each `<` and its `>` (quote-aware), comments and CDATA skipped.
fn tags(xml: &str) -> Result<Vec<&str>, String> {
    let (b, mut out, mut i) = (xml.as_bytes(), Vec::new(), 0usize);
    while let Some(o) = xml[i..].find('<') {
        let s = i + o + 1;
        if xml[s..].starts_with("!--") {
            i = s + xml[s..].find("-->").ok_or("malformed XML in the document")? + 3;
            continue;
        }
        if xml[s..].starts_with("![CDATA[") {
            i = s + xml[s..].find("]]>").ok_or("malformed XML in the document")? + 3;
            continue;
        }
        let (mut j, mut q) = (s, 0u8);
        while j < b.len() {
            let c = b[j];
            if q != 0 {
                if c == q { q = 0; }
            } else if c == b'"' || c == b'\'' {
                q = c;
            } else if c == b'>' {
                break;
            }
            j += 1;
        }
        if j >= b.len() {
            return Err("malformed XML in the document".into());
        }
        out.push(&xml[s..j]);
        i = j + 1;
    }
    Ok(out)
}
/// Attribute values of `name` in one tag.
fn attr_values<'a>(tag: &'a str, name: &str) -> Vec<&'a str> {
    let mut out = Vec::new();
    let mut from = 0;
    let pat = format!("{name}=");
    while let Some(i) = tag[from..].find(&pat) {
        let at = from + i;
        let preceded = at > 0 && tag.as_bytes()[at - 1].is_ascii_whitespace();
        let vs = at + pat.len();
        let q = tag.as_bytes().get(vs).copied().unwrap_or(b'"');
        match tag[vs + 1..].find(q as char) {
            Some(e) if preceded && (q == b'"' || q == b'\'') => { out.push(&tag[vs + 1..vs + 1 + e]); from = vs + 1 + e; }
            _ => from = vs,
        }
    }
    out
}
/// Active / external markup, and every xlink:href: web / mail links only on text:a / draw:a, anything else must name a
/// picture in the package.
fn check_markup(xml: &str, names: &[String]) -> Result<(), String> {
    for t in tags(xml)? {
        let t = t.trim_start_matches('/');
        if let Some(bad) = FORBIDDEN.iter().find(|f| t.starts_with(**f) || t.contains(&format!(" {f}")) || t.contains(&format!("\n{f}")) || t.contains(&format!("\t{f}"))) {
            return Err(format!("the document has active or linked content ({bad})"));
        }
        let el = t.split(|c: char| c.is_whitespace() || c == '/').next().unwrap_or("");
        for v in attr_values(t, "xlink:href") {
            let v = v.replace("&amp;", "&");
            let link = el == "text:a" || el == "draw:a";
            let web = v.starts_with("https://") || v.starts_with("http://") || v.starts_with("mailto:") || v.starts_with('#');
            let internal = picture_name(&v) && names.iter().any(|n| n == &v);
            if !(internal || (link && web)) {
                return Err(format!("the document refers to something outside it ({el})"));
            }
        }
    }
    Ok(())
}
/// Structural checks on an ODF package before LibreOffice opens it (see the module header). Pure.
pub fn check_package(b: &[u8], kind: &str) -> Result<(), String> {
    let mime = mime_of(kind).ok_or("only text, spreadsheet and presentation documents can be converted")?;
    if b.len() > MAX_IN {
        return Err("the document is too large to convert".into());
    }
    if b.len() < 64 || &b[0..4] != b"PK\x03\x04" || u16le(b, 8) != Some(0) || u16le(b, 28) != Some(0) || &b[30..38] != b"mimetype" {
        return Err("not an OpenDocument file".into());
    }
    if b.get(38..38 + mime.len()) != Some(mime.as_bytes()) {
        return Err("the document is not the expected kind".into());
    }
    let eocd = (0..=b.len().saturating_sub(22)).rev().find(|&i| &b[i..i + 4] == b"PK\x05\x06").ok_or("the document's ZIP directory is damaged")?;
    let count = u16le(b, eocd + 10).ok_or("damaged")?;
    let mut p = u32le(b, eocd + 16).ok_or("damaged")?;
    if count > 500 {
        return Err("the document has too many parts".into());
    }
    let mut entries: Vec<(String, usize, usize)> = Vec::new();
    for _ in 0..count {
        if b.get(p..p + 4) != Some(b"PK\x01\x02") {
            return Err("the document's ZIP directory is damaged".into());
        }
        let flags = u16le(b, p + 8).ok_or("damaged")?;
        let method = u16le(b, p + 10).ok_or("damaged")?;
        let size = u32le(b, p + 24).ok_or("damaged")?;
        let (nl, xl, cl) = (u16le(b, p + 28).ok_or("damaged")?, u16le(b, p + 30).ok_or("damaged")?, u16le(b, p + 32).ok_or("damaged")?);
        let off = u32le(b, p + 42).ok_or("damaged")?;
        let name = std::str::from_utf8(b.get(p + 46..p + 46 + nl).ok_or("damaged")?).map_err(|_| "bad part name")?.to_string();
        p += 46 + nl + xl + cl;
        if flags & 1 != 0 || method != 0 {
            return Err("the document has encrypted or compressed parts (Trellis writes stored ODF files)".into());
        }
        let allowed = ["mimetype", "content.xml", "styles.xml", "meta.xml", "META-INF/manifest.xml"].contains(&name.as_str()) || picture_name(&name);
        if !allowed {
            return Err(format!("the document has a part Trellis doesn't convert: {}", name.chars().take(80).collect::<String>()));
        }
        if b.get(off..off + 4) != Some(b"PK\x03\x04") {
            return Err("the document's ZIP entries are damaged".into());
        }
        let start = off + 30 + u16le(b, off + 26).ok_or("damaged")? + u16le(b, off + 28).ok_or("damaged")?;
        if start + size > b.len() {
            return Err("the document's ZIP entries are damaged".into());
        }
        entries.push((name, start, size));
    }
    if entries.first().map(|e| e.0.as_str()) != Some("mimetype") || !entries.iter().any(|e| e.0 == "content.xml") {
        return Err("not an OpenDocument file".into());
    }
    let names: Vec<String> = entries.iter().map(|e| e.0.clone()).collect();
    for (name, start, size) in &entries {
        if !name.ends_with(".xml") || name.starts_with("META-INF/") {
            continue;
        }
        let xml = std::str::from_utf8(&b[*start..*start + *size]).map_err(|_| format!("{name} is not UTF-8 text"))?;
        check_markup(xml, &names)?;
    }
    Ok(())
}

#[cfg(unix)]
fn kill_tree(pid: u32) {
    let _ = Command::new("kill").args(["-KILL", "--", &format!("-{pid}")]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
}
#[cfg(windows)]
fn kill_tree(pid: u32) {
    let _ = Command::new("taskkill").args(["/PID", &pid.to_string(), "/T", "/F"]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
}

/// Convert (blocking): a private directory under `root` (the OS temp directory), soffice with a fresh profile, a timeout,
/// cleanup. `bin`, `root` and `timeout` are parameters for the tests.
pub fn run(bin: &Path, root: &Path, bytes: &[u8], kind: &str, to: &str, timeout: Duration) -> Result<Vec<u8>, String> {
    let fil = filter(kind, to).ok_or("that conversion isn't available")?;
    let work = root.join(format!("trellis-convert-{:016x}", rand::random::<u64>()));
    std::fs::create_dir(&work).map_err(|e| e.to_string())?; // fails if it exists: never reuse a directory
    let result = (|| -> Result<Vec<u8>, String> {
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&work, std::fs::Permissions::from_mode(0o700)).map_err(|e| e.to_string())?;
        }
        let profile = work.join("profile");
        let out = work.join("out");
        std::fs::create_dir_all(profile.join("user")).map_err(|e| e.to_string())?;
        std::fs::create_dir(&out).map_err(|e| e.to_string())?;
        std::fs::write(profile.join("user").join("registrymodifications.xcu"), REGISTRY).map_err(|e| e.to_string())?;
        let input = work.join(format!("input.{kind}")); // fixed name
        std::fs::write(&input, bytes).map_err(|e| e.to_string())?;
        let profile_url = url::Url::from_directory_path(&profile).map_err(|_| "bad temp path".to_string())?;
        let mut cmd = Command::new(bin);
        cmd.args(["--headless", "--invisible", "--nologo", "--nodefault", "--nofirststartwizard", "--norestore", "--nolockcheck"])
            .arg(format!("-env:UserInstallation={}", profile_url.as_str().trim_end_matches('/')))
            .arg(format!("--infilter={}", infilter(kind)))
            .args(["--convert-to", fil, "--outdir"])
            .arg(&out)
            .arg(&input)
            .current_dir(&work)
            .env_clear()
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        let dead = "http://127.0.0.1:9";
        let mut env: HashMap<&str, std::ffi::OsString> = HashMap::new();
        for k in ["HOME", "TMPDIR", "TMP", "TEMP"] {
            env.insert(k, work.clone().into_os_string());
        }
        for k in ["http_proxy", "https_proxy", "HTTP_PROXY", "HTTPS_PROXY", "all_proxy", "ALL_PROXY"] {
            env.insert(k, dead.into());
        }
        if cfg!(windows) {
            for k in ["SystemRoot", "windir", "PATH", "ProgramFiles"] {
                if let Some(v) = std::env::var_os(k) {
                    env.insert(k, v);
                }
            }
        } else {
            let dir = bin.parent().map(|d| d.to_string_lossy().to_string()).unwrap_or_default();
            env.insert("PATH", format!("{dir}:/usr/bin:/bin").into());
            env.insert("LANG", "C.UTF-8".into());
            env.insert("SAL_USE_VCLPLUGIN", "svp".into());
        }
        cmd.envs(env);
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            cmd.process_group(0); // its own group: the timeout kills soffice, oosplash and soffice.bin together
        }
        let mut child = cmd.spawn().map_err(|e| format!("LibreOffice didn't start: {e}"))?;
        let pid = child.id();
        let t0 = Instant::now();
        let status = loop {
            match child.try_wait() {
                Ok(Some(s)) => break s,
                Ok(None) if t0.elapsed() > timeout => {
                    kill_tree(pid);
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err("LibreOffice took too long to convert the document".into());
                }
                Ok(None) => std::thread::sleep(Duration::from_millis(100)),
                Err(e) => return Err(e.to_string()),
            }
        };
        kill_tree(pid); // soffice.bin can outlive the launcher
        let file = out.join(format!("input.{to}"));
        let meta = std::fs::symlink_metadata(&file).map_err(|_| format!("LibreOffice could not convert this document ({status})"))?;
        if !meta.is_file() || meta.len() == 0 {
            return Err("LibreOffice could not convert this document".into());
        }
        if meta.len() > MAX_OUT {
            return Err("the converted file is too large".into());
        }
        std::fs::read(&file).map_err(|e| e.to_string())
    })();
    let _ = std::fs::remove_dir_all(&work);
    result
}

#[derive(Serialize)]
pub struct OfficeStatus {
    available: bool,
    formats: HashMap<&'static str, Vec<&'static str>>,
}

/// Is LibreOffice here? The export dialog asks before it offers "… via LibreOffice".
#[tauri::command]
pub fn office_status() -> OfficeStatus {
    let available = find_soffice().is_some();
    let mut formats = HashMap::new();
    if available {
        formats.insert("odt", vec!["pdf", "docx"]);
        formats.insert("ods", vec!["pdf", "xlsx"]);
        formats.insert("odp", vec!["pdf", "pptx"]);
    }
    OfficeStatus { available, formats }
}

/// Convert the ODF bytes in the request body; headers x-trellis-kind (odt|ods|odp) and x-trellis-to (pdf|docx|xlsx|pptx).
#[tauri::command]
pub async fn office_convert(request: tauri::ipc::Request<'_>) -> Result<tauri::ipc::Response, String> {
    let h = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or("").to_ascii_lowercase();
    let (kind, to) = (h("x-trellis-kind"), h("x-trellis-to"));
    if filter(&kind, &to).is_none() {
        return Err("that conversion isn't available".into());
    }
    let bytes = match request.body() {
        tauri::ipc::InvokeBody::Raw(b) => b.clone(),
        _ => return Err("expected the document's bytes".into()),
    };
    check_package(&bytes, &kind)?;
    let bin = find_soffice().ok_or("LibreOffice isn't installed on this computer")?;
    let out = tauri::async_runtime::spawn_blocking(move || run(&bin, &std::env::temp_dir(), &bytes, &kind, &to, TIMEOUT)).await.map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(out))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A stored ZIP (CRCs are not checked by check_package).
    fn zip(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let (mut out, mut central) = (Vec::new(), Vec::new());
        for (name, data) in entries {
            let off = out.len() as u32;
            let mut head = Vec::new();
            head.extend_from_slice(&20u16.to_le_bytes());
            head.extend_from_slice(&0u16.to_le_bytes());
            head.extend_from_slice(&0u16.to_le_bytes());
            head.extend_from_slice(&[0, 0, 0x21, 0]);
            head.extend_from_slice(&0u32.to_le_bytes());
            head.extend_from_slice(&(data.len() as u32).to_le_bytes());
            head.extend_from_slice(&(data.len() as u32).to_le_bytes());
            head.extend_from_slice(&(name.len() as u16).to_le_bytes());
            head.extend_from_slice(&0u16.to_le_bytes());
            out.extend_from_slice(b"PK\x03\x04");
            out.extend_from_slice(&head);
            out.extend_from_slice(name.as_bytes());
            out.extend_from_slice(data);
            central.extend_from_slice(b"PK\x01\x02");
            central.extend_from_slice(&20u16.to_le_bytes());
            central.extend_from_slice(&head);
            central.extend_from_slice(&[0; 10]); // comment length, disk, internal and external attributes
            central.extend_from_slice(&off.to_le_bytes());
            central.extend_from_slice(name.as_bytes());
        }
        let cd = out.len() as u32;
        let n = entries.len() as u16;
        out.extend_from_slice(&central);
        out.extend_from_slice(b"PK\x05\x06\0\0\0\0");
        out.extend_from_slice(&n.to_le_bytes());
        out.extend_from_slice(&n.to_le_bytes());
        out.extend_from_slice(&(central.len() as u32).to_le_bytes());
        out.extend_from_slice(&cd.to_le_bytes());
        out.extend_from_slice(&[0, 0]);
        out
    }
    const MIME: &[u8] = b"application/vnd.oasis.opendocument.text";
    fn odt(content: &str) -> Vec<u8> {
        zip(&[("mimetype", MIME), ("content.xml", content.as_bytes()), ("styles.xml", b"<office:document-styles/>"), ("Pictures/a.png", b"\x89PNG"), ("META-INF/manifest.xml", b"<m/>")])
    }

    #[test]
    fn accepts_trellis_packages() {
        let ok = r#"<office:document-content><text:p>Hi <text:a xlink:href="https://example.com/?a=1&amp;b=2">x</text:a><draw:frame><draw:image xlink:href="Pictures/a.png"/></draw:frame></text:p></office:document-content>"#;
        assert_eq!(check_package(&odt(ok), "odt"), Ok(()));
        let words = r#"<office:document-content><text:p>Movie script: draft. table:formula and xlink:href="https://x" are just words; <!-- a comment with <draw:object> --></text:p></office:document-content>"#;
        assert_eq!(check_package(&odt(words), "odt"), Ok(()), "text and comments are not markup");
        assert!(check_package(&odt(ok), "ods").is_err(), "the kind must match the mimetype");
    }

    #[test]
    fn refuses_active_external_and_odd_packages() {
        for bad in [
            r#"<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "a">]><x>&a;</x>"#,
            r#"<x><office:scripts><office:event-listeners><script:event-listener xlink:href="vnd.sun.star.script:X"/></office:event-listeners></office:scripts></x>"#,
            r#"<x><draw:frame><draw:image xlink:href="https://tracker.example/p.png"/></draw:frame></x>"#,
            r#"<x><draw:frame><draw:image xlink:href="Pictures/missing.png"/></draw:frame></x>"#,
            r#"<x><text:a xlink:href="file:///etc/passwd">x</text:a></x>"#,
            r#"<x><text:section><text:section-source xlink:href="https://e.example/x.odt"/></text:section></x>"#,
            r#"<x><table:table-cell table:formula="of:=WEBSERVICE(&quot;https://e.example&quot;)"/></x>"#,
            r#"<x><draw:object xlink:href="./Object 1"/></x>"#,
        ] {
            assert!(check_package(&odt(bad), "odt").is_err(), "{bad}");
        }
        let macro_part = zip(&[("mimetype", MIME), ("content.xml", b"<x/>"), ("Basic/Standard/Module1.xml", b"<x/>")]);
        assert!(check_package(&macro_part, "odt").unwrap_err().contains("Basic/"));
        let traversal = zip(&[("mimetype", MIME), ("content.xml", b"<x/>"), ("Pictures/../../evil.png", b"x")]);
        assert!(check_package(&traversal, "odt").is_err());
        let not_first = zip(&[("content.xml", b"<x/>"), ("mimetype", MIME)]);
        assert!(check_package(&not_first, "odt").is_err());
        let mut deflated = odt("<x/>");
        let cd = (0..deflated.len() - 4).rev().find(|&i| &deflated[i..i + 4] == b"PK\x01\x02").unwrap();
        deflated[cd + 10] = 8; // a compressed entry
        assert!(check_package(&deflated, "odt").is_err());
        assert!(check_package(b"%PDF-1.4 not a zip at all, padded to more than sixty-four bytes...........", "odt").is_err());
    }

    #[test]
    fn filters_and_profile() {
        assert_eq!(filter("odt", "pdf"), Some("pdf:writer_pdf_Export"));
        assert_eq!(filter("odp", "pptx"), Some("pptx:Impress MS PowerPoint 2007 XML"));
        assert_eq!(filter("odt", "xlsx"), None);
        assert_eq!(filter("odt", "exe"), None);
        assert!(REGISTRY.contains("DisableMacrosExecution\" oor:op=\"fuse\"><value>true") && REGISTRY.contains("MacroSecurityLevel\" oor:op=\"fuse\"><value>3"));
    }

    #[cfg(unix)]
    fn fake(script: &str) -> PathBuf {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("trellis-fake-soffice-{:016x}", rand::random::<u64>()));
        std::fs::create_dir(&dir).unwrap();
        let p = dir.join("soffice");
        std::fs::write(&p, format!("#!/bin/sh\n{script}\n")).unwrap();
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
        p
    }
    #[cfg(unix)]
    fn leftovers(root: &Path) -> usize {
        std::fs::read_dir(root).unwrap().count()
    }

    /// The fake soffice checks its own command line and environment, then writes out/input.pdf.
    #[cfg(unix)]
    #[test]
    fn runs_soffice_isolated_and_cleans_up() {
        let bin = fake(r#"
case " $* " in *" --headless "*) ;; *) exit 9;; esac
case " $* " in *" --norestore "*) ;; *) exit 9;; esac
case " $* " in *" --nolockcheck "*) ;; *) exit 9;; esac
case " $* " in *" -env:UserInstallation=file://"*) ;; *) exit 9;; esac
[ "$http_proxy" = "http://127.0.0.1:9" ] || exit 8
[ -z "$TRELLIS_SECRET_TEST" ] || exit 7
for last; do :; done
[ "$(basename "$last")" = "input.odt" ] || exit 6
grep -q DisableMacrosExecution "$HOME/profile/user/registrymodifications.xcu" || exit 5
out=""; prev=""; for a; do [ "$prev" = "--outdir" ] && out="$a"; prev="$a"; done
printf '%%PDF-fake' > "$out/input.pdf""#);
        std::env::set_var("TRELLIS_SECRET_TEST", "leak");
        let root = bin.parent().unwrap().join("tmp");
        std::fs::create_dir(&root).unwrap();
        let r = run(&bin, &root, b"PK...", "odt", "pdf", Duration::from_secs(20));
        std::env::remove_var("TRELLIS_SECRET_TEST");
        assert_eq!(r, Ok(b"%PDF-fake".to_vec()));
        assert_eq!(leftovers(&root), 0, "the run directory is removed");
        let _ = std::fs::remove_dir_all(bin.parent().unwrap());
    }

    /// With LibreOffice installed (CI images usually lack it), a real conversion of a minimal Trellis-shaped ODT.
    #[test]
    fn real_libreoffice_when_installed() {
        let Some(bin) = find_soffice() else { return };
        let content = r#"<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.3"><office:body><office:text><text:p>Hello from Trellis</text:p></office:text></office:body></office:document-content>"#;
        let manifest = r#"<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>"#;
        let pkg = zip(&[("mimetype", MIME), ("content.xml", content.as_bytes()), ("META-INF/manifest.xml", manifest.as_bytes())]);
        assert_eq!(check_package(&pkg, "odt"), Ok(()));
        let root = std::env::temp_dir().join(format!("trellis-real-lo-{:016x}", rand::random::<u64>()));
        std::fs::create_dir(&root).unwrap();
        let out = run(&bin, &root, &pkg, "odt", "pdf", Duration::from_secs(120));
        let left = std::fs::read_dir(&root).unwrap().count();
        let _ = std::fs::remove_dir_all(&root);
        assert!(out.as_ref().map(|b| b.starts_with(b"%PDF-")).unwrap_or(false), "{:?}", out.as_ref().err());
        assert_eq!(left, 0);
    }

    #[cfg(unix)]
    #[test]
    fn timeout_kills_and_cleans_up() {
        let bin = fake("sleep 30 & sleep 30");
        let root = bin.parent().unwrap().join("tmp");
        std::fs::create_dir(&root).unwrap();
        let t0 = Instant::now();
        let r = run(&bin, &root, b"PK", "odt", "pdf", Duration::from_millis(600));
        assert!(r.unwrap_err().contains("too long"));
        assert!(t0.elapsed() < Duration::from_secs(10));
        assert_eq!(leftovers(&root), 0);
        let fail = fake("exit 3");
        assert!(run(&fail, &root, b"PK", "odt", "pdf", Duration::from_secs(5)).unwrap_err().contains("could not convert"));
        assert_eq!(leftovers(&root), 0);
        let _ = std::fs::remove_dir_all(bin.parent().unwrap());
        let _ = std::fs::remove_dir_all(fail.parent().unwrap());
    }
}
