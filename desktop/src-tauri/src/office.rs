//! Local document conversion with LibreOffice (app CONTRACT.md "Office exports", docs/SECURITY-MODEL.md).
//!
//! The web app writes OpenDocument files itself (app/lib/odf.js). When LibreOffice is installed on this computer, the
//! export dialog also offers "PDF / Word / PowerPoint via LibreOffice": js/platform/platform.js hands the ODF bytes to
//! `office_convert` (raw IPC body, kind and target in headers) and gets the converted file back.
//!
//! The same rules as the sync server's /v1/convert (server/src/convert.js), in Rust:
//!   - the package must be a Trellis-shaped ODF file: a stored `mimetype` first naming the expected kind, stored entries
//!     only, a fixed set of part names (content / styles / meta / manifest, real pictures), and no active or external
//!     content in its XML (DTDs, scripts, event listeners, objects, forms, DDE, linked sections / tables / fonts /
//!     templates, formulas, non-web links or non-package images). The checks are namespace-aware (red team R7-01): names
//!     are resolved through the in-scope xmlns declarations, and aliased or re-bound prefixes (xmlns:xl = xlink,
//!     xmlns:draw = another URI), default namespaces, near-miss namespace URIs and namespaces the Trellis writers don't use
//!     are refused; every URI-valued attribute must name a package picture (or, on links, the web). The app re-packs its
//!     file through the shared sanitiser before sending it; this re-checks, because any script in the window could call
//!     the command;
//!   - soffice runs without a shell, with fixed file names in a fresh private temp directory, a fresh profile
//!     (-env:UserInstallation) whose registry turns macros, active content, link updates and recalculation off, an empty
//!     environment (plus PATH / HOME / TMPDIR, and proxies pointed at a closed local port), and a wall-clock timeout
//!     that kills its whole process group; the directory is removed afterwards, whatever happened.
//!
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
    // as server/src/convert.js: no trusted location, LibreOffice's own proxy at a closed port, and no http / https /
    // WebDAV / CMIS content providers, so nothing in a document can be fetched (file:// stays: the input needs it)
    "<item oor:path=\"/org.openoffice.Office.Common/Security/Scripting\"><prop oor:name=\"SecureURL\" oor:op=\"fuse\"><value/></prop></item>",
    "<item oor:path=\"/org.openoffice.Inet/Settings\"><prop oor:name=\"ooInetProxyType\" oor:op=\"fuse\"><value>2</value></prop></item>",
    "<item oor:path=\"/org.openoffice.Inet/Settings\"><prop oor:name=\"ooInetHTTPProxyName\" oor:op=\"fuse\"><value>127.0.0.1</value></prop></item>",
    "<item oor:path=\"/org.openoffice.Inet/Settings\"><prop oor:name=\"ooInetHTTPProxyPort\" oor:op=\"fuse\"><value>9</value></prop></item>",
    "<item oor:path=\"/org.openoffice.Inet/Settings\"><prop oor:name=\"ooInetHTTPSProxyName\" oor:op=\"fuse\"><value>127.0.0.1</value></prop></item>",
    "<item oor:path=\"/org.openoffice.Inet/Settings\"><prop oor:name=\"ooInetHTTPSProxyPort\" oor:op=\"fuse\"><value>9</value></prop></item>",
    "<item oor:path=\"/org.openoffice.ucb.Configuration/ContentProviders/Local/SecondaryKeys/Office/ProviderData\"><node oor:name=\"Provider3\" oor:op=\"remove\"/></item>",
    "<item oor:path=\"/org.openoffice.ucb.Configuration/ContentProviders/Local/SecondaryKeys/Office/ProviderData\"><node oor:name=\"Provider4\" oor:op=\"remove\"/></item>",
    "<item oor:path=\"/org.openoffice.ucb.Configuration/ContentProviders/Local/SecondaryKeys/Office/ProviderData\"><node oor:name=\"Provider4a\" oor:op=\"remove\"/></item>",
    "<item oor:path=\"/org.openoffice.ucb.Configuration/ContentProviders/Local/SecondaryKeys/Office/ProviderData\"><node oor:name=\"Provider12\" oor:op=\"remove\"/></item>",
    "<item oor:path=\"/org.openoffice.ucb.Configuration/ContentProviders/Local/SecondaryKeys/Office/ProviderData\"><node oor:name=\"Provider12a\" oor:op=\"remove\"/></item>",
    "<item oor:path=\"/org.openoffice.ucb.Configuration/ContentProviders/Local/SecondaryKeys/Office/ProviderData\"><node oor:name=\"Provider12b\" oor:op=\"remove\"/></item>",
    "<item oor:path=\"/org.openoffice.ucb.Configuration/ContentProviders/Local/SecondaryKeys/Office/ProviderData\"><node oor:name=\"Provider43\" oor:op=\"remove\"/></item>",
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
    "!DOCTYPE",
    "!ENTITY",
    "office:scripts",
    "script:",
    "office:event-listeners",
    "presentation:event-listener",
    "presentation:sound",
    "draw:object",
    "draw:plugin",
    "draw:applet",
    "draw:floating-frame",
    "office:dde-source",
    "text:dde-connection",
    "table:dde-link",
    "text:section-source",
    "table:table-source",
    "table:cell-range-source",
    "office:forms",
    "form:",
    "table:formula",
    "meta:template",
    "meta:auto-reload",
    "svg:font-face-uri",
    "svg:font-face-src",
    "text:execute-macro",
    "text:script",
    "text:database-",
    "table:database-source",
    "table:data-pilot",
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
                if c == q {
                    q = 0;
                }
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
/* Namespace-aware re-validation (red team R7-01): the same rules as TrellisOdf.clean() (app/lib/odf.js), but refusing instead
of stripping, because the app always sends clean()'s output. Every element and attribute name is resolved to {namespace
URI, local name} through the in-scope xmlns declarations and checked by that resolved name (written with the canonical
prefix). A package is refused when it binds a known namespace to another prefix (xmlns:xl = xlink), binds a canonical
prefix to another URI, declares a near-miss of a known URI, a default namespace, an undeclared prefix or any namespace
the Trellis writers don't use. */
const XML_NS: &str = "http://www.w3.org/XML/1998/namespace";
/// Canonical prefix → namespace URI for every namespace LibreOffice knows in ODF parts (keep in step with odf.js KNOWN_NS).
const KNOWN_NS: &[(&str, &str)] = &[
    ("office", "urn:oasis:names:tc:opendocument:xmlns:office:1.0"),
    ("style", "urn:oasis:names:tc:opendocument:xmlns:style:1.0"),
    ("text", "urn:oasis:names:tc:opendocument:xmlns:text:1.0"),
    ("table", "urn:oasis:names:tc:opendocument:xmlns:table:1.0"),
    ("draw", "urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"),
    ("fo", "urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"),
    ("xlink", "http://www.w3.org/1999/xlink"),
    ("dc", "http://purl.org/dc/elements/1.1/"),
    ("meta", "urn:oasis:names:tc:opendocument:xmlns:meta:1.0"),
    ("number", "urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0"),
    ("svg", "urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"),
    ("presentation", "urn:oasis:names:tc:opendocument:xmlns:presentation:1.0"),
    ("manifest", "urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"),
    ("chart", "urn:oasis:names:tc:opendocument:xmlns:chart:1.0"),
    ("dr3d", "urn:oasis:names:tc:opendocument:xmlns:dr3d:1.0"),
    ("form", "urn:oasis:names:tc:opendocument:xmlns:form:1.0"),
    ("script", "urn:oasis:names:tc:opendocument:xmlns:script:1.0"),
    ("smil", "urn:oasis:names:tc:opendocument:xmlns:smil-compatible:1.0"),
    ("anim", "urn:oasis:names:tc:opendocument:xmlns:animation:1.0"),
    ("config", "urn:oasis:names:tc:opendocument:xmlns:config:1.0"),
    ("db", "urn:oasis:names:tc:opendocument:xmlns:database:1.0"),
    ("of", "urn:oasis:names:tc:opendocument:xmlns:of:1.2"),
    ("dsig", "urn:oasis:names:tc:opendocument:xmlns:digitalsignature:1.0"),
    ("math", "http://www.w3.org/1998/Math/MathML"),
    ("dom", "http://www.w3.org/2001/xml-events"),
    ("xforms", "http://www.w3.org/2002/xforms"),
    ("xsd", "http://www.w3.org/2001/XMLSchema"),
    ("xsi", "http://www.w3.org/2001/XMLSchema-instance"),
    ("xhtml", "http://www.w3.org/1999/xhtml"),
    ("grddl", "http://www.w3.org/2003/g/data-view#"),
    ("css3t", "http://www.w3.org/TR/css3-text/"),
    ("ooo", "http://openoffice.org/2004/office"),
    ("ooow", "http://openoffice.org/2004/writer"),
    ("oooc", "http://openoffice.org/2004/calc"),
    ("rpt", "http://openoffice.org/2005/report"),
    ("officeooo", "http://openoffice.org/2009/office"),
    ("tableooo", "http://openoffice.org/2009/table"),
    ("drawooo", "http://openoffice.org/2010/draw"),
    ("calcext", "urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0"),
    ("loext", "urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0"),
    ("field", "urn:openoffice:names:experimental:ooo-ms-interop:xmlns:field:1.0"),
    ("formx", "urn:openoffice:names:experimental:ooxml-odf-interop:xmlns:form:1.0"),
    ("pkg", "http://docs.oasis-open.org/ns/office/1.2/meta/pkg#"),
    ("odf", "http://docs.oasis-open.org/ns/office/1.2/meta/odf#"),
    ("xml", XML_NS),
];
/// The namespaces the Trellis writers use; anything else means the package didn't come through clean().
const KEEP_NS: &[&str] = &[
    "office",
    "style",
    "text",
    "table",
    "draw",
    "fo",
    "xlink",
    "dc",
    "meta",
    "number",
    "svg",
    "presentation",
];
/// Elements (resolved, canonical prefix) that are active or load something.
const FORBIDDEN_EL: &[&str] = &[
    "office:scripts",
    "office:script",
    "office:event-listeners",
    "presentation:event-listener",
    "presentation:sound",
    "text:script",
    "text:execute-macro",
    "office:dde-source",
    "text:dde-connection-decls",
    "text:dde-connection-decl",
    "text:dde-connection",
    "table:dde-links",
    "table:dde-link",
    "table:dde-source",
    "text:section-source",
    "table:table-source",
    "table:cell-range-source",
    "office:forms",
    "draw:control",
    "draw:object",
    "draw:object-ole",
    "draw:applet",
    "draw:plugin",
    "draw:floating-frame",
    "svg:font-face-uri",
    "svg:font-face-src",
    "svg:definition-src",
    "text:database-display",
    "text:database-next",
    "text:database-row-select",
    "text:database-row-number",
    "text:database-name",
    "table:database-source-sql",
    "table:database-source-table",
    "table:database-source-query",
    "table:data-pilot-tables",
    "table:source-service",
    "table:source-cell-range",
    "table:named-expressions",
    "table:content-validations",
    "table:consolidation",
    "office:binary-data",
    "meta:template",
    "meta:auto-reload",
];
fn prefix_of(uri: &str) -> Option<&'static str> {
    KNOWN_NS.iter().find(|(_, u)| *u == uri).map(|(p, _)| *p)
}
fn uri_of(prefix: &str) -> Option<&'static str> {
    KNOWN_NS.iter().find(|(p, _)| *p == prefix).map(|(_, u)| *u)
}
/// A URI that looks like an office / W3C namespace without being one exactly (LibreOffice maps some back to the real one).
fn near_known(uri: &str) -> bool {
    let u = uri.trim().to_ascii_lowercase();
    if [
        "urn:oasis:names:tc:opendocument:",
        "urn:org:documentfoundation:",
        "urn:openoffice:",
        "urn:schemas-microsoft-com:",
    ]
    .iter()
    .any(|p| u.starts_with(p))
    {
        return true;
    }
    let rest = u.strip_prefix("http://").or_else(|| u.strip_prefix("https://"));
    let Some(rest) = rest else { return false };
    let host = rest.split(['/', '#', '?', ':']).next().unwrap_or("");
    [
        "openoffice.org",
        "w3.org",
        "oasis-open.org",
        "sun.com",
        "libreoffice.org",
        "documentfoundation.org",
        "purl.org",
    ]
    .iter()
    .any(|d| host == *d || host.ends_with(&format!(".{d}")))
}
/// An attribute value as the XML parser sees it: literal tabs / newlines as spaces, the five entities and character
/// references decoded; anything else is refused.
fn decode_attr(raw: &str) -> Result<String, String> {
    let mut out = String::with_capacity(raw.len());
    let mut rest = raw;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i].replace(['\t', '\n', '\r'], " "));
        let after = &rest[i + 1..];
        let end = after.find(';').ok_or("malformed XML in the document")?;
        let r = &after[..end];
        let ch = match r {
            "amp" => '&',
            "lt" => '<',
            "gt" => '>',
            "quot" => '"',
            "apos" => '\'',
            _ => {
                let cp = if let Some(h) = r.strip_prefix("#x").or_else(|| r.strip_prefix("#X")) {
                    u32::from_str_radix(h, 16).ok()
                } else if let Some(d) = r.strip_prefix('#') {
                    d.parse::<u32>().ok()
                } else {
                    None
                };
                let c = cp.and_then(char::from_u32).ok_or("the document uses an undeclared entity")?;
                if (c as u32) < 0x20 && !matches!(c, '\t' | '\n' | '\r') {
                    return Err("malformed XML in the document".into());
                }
                c
            }
        };
        out.push(ch);
        rest = &after[end + 1..];
    }
    out.push_str(&rest.replace(['\t', '\n', '\r'], " "));
    Ok(out)
}
/// A start tag: its name, attributes (raw name, decoded value) and whether it closes itself.
type Tag<'a> = (&'a str, Vec<(&'a str, String)>, bool);
/// One start tag: its name, attributes (raw name, decoded value) and whether it closes itself.
fn parse_tag(t: &str) -> Result<Tag<'_>, String> {
    let bad = || "malformed XML in the document".to_string();
    let name_end = t.find(|c: char| c.is_whitespace() || c == '/').unwrap_or(t.len());
    let name = &t[..name_end];
    let mut rest = t[name_end..].trim_start();
    let mut attrs = Vec::new();
    loop {
        if rest.is_empty() {
            return Ok((name, attrs, false));
        }
        if rest == "/" {
            return Ok((name, attrs, true));
        }
        let eq = rest.find('=').ok_or_else(bad)?;
        let an = rest[..eq].trim_end();
        if an.is_empty() || an.contains(|c: char| c.is_whitespace() || c == '/' || c == '"' || c == '\'') {
            return Err(bad());
        }
        let v = rest[eq + 1..].trim_start();
        let q = v.chars().next().ok_or_else(bad)?;
        if q != '"' && q != '\'' {
            return Err(bad());
        }
        let close = v[1..].find(q).ok_or_else(bad)?;
        attrs.push((an, decode_attr(&v[1..1 + close])?));
        let after = &v[1 + close + 1..];
        if !after.is_empty() && !after.starts_with(|c: char| c.is_whitespace()) && after != "/" {
            return Err(bad());
        }
        rest = after.trim_start();
    }
}
/// style:condition / text:condition values that are not formulas (number formats, list levels).
fn safe_condition(v: &str) -> bool {
    let v = v.trim();
    let Some(p) = v.find("()") else { return false };
    if ![
        "value",
        "list-level",
        "outline-level",
        "table-header",
        "table",
        "text-box",
        "section",
        "footnote",
        "endnote",
        "header",
        "footer",
    ]
    .contains(&&v[..p])
    {
        return false;
    }
    let rest = v[p + 2..].trim_start();
    if rest.is_empty() {
        return true;
    }
    let op_len = ["<=", ">=", "!=", "<", ">", "="].iter().find(|o| rest.starts_with(**o)).map(|o| o.len());
    let Some(n) = op_len else { return false };
    let num = rest[n..].trim();
    let num = num.strip_prefix('-').unwrap_or(num);
    !num.is_empty() && num.chars().all(|c| c.is_ascii_digit() || c == '.') && num.matches('.').count() <= 1 && !num.starts_with('.') && !num.ends_with('.')
}
fn has_scheme(v: &str) -> bool {
    let s: String = v.chars().filter(|c| !c.is_whitespace() && !c.is_control()).collect();
    match s.find(':') {
        Some(i) if i > 0 => {
            let sch = &s[..i];
            sch.chars().next().map(|c| c.is_ascii_alphabetic()).unwrap_or(false)
                && sch.chars().all(|c| c.is_ascii_alphanumeric() || c == '+' || c == '.' || c == '-')
        }
        _ => false,
    }
}
/// A URL or an office-internal scheme anywhere in a value (file:, vnd.sun.star.*, macro:, private:, .uno: …).
fn office_scheme(v: &str) -> bool {
    let l = v.to_ascii_lowercase();
    if l.contains("://") || l.contains("vnd.sun.star.") || l.contains("vnd.libreoffice.") {
        return true;
    }
    let words = [
        "file", "private", "macro", ".uno", "slot", "service", "smb", "ftp", "ftps", "sftp", "webdav", "webdavs", "dav", "davs", "cmis", "jar", "data", "ldap",
        "ssh", "telnet", "gopher", "news", "nntp",
    ];
    let b = l.as_bytes();
    for w in words {
        let mut from = 0;
        while let Some(i) = l[from..].find(w) {
            let at = from + i;
            let boundary = at == 0 || matches!(b[at - 1], b' ' | b'\'' | b'"' | b'(' | b',' | b';' | b'\t');
            let tail = l[at + w.len()..].trim_start();
            if boundary && tail.starts_with(':') {
                return true;
            }
            from = at + w.len();
        }
    }
    false
}
fn safe_href(v: &str, names: &[String], link: bool) -> bool {
    let t = v.trim();
    if t.is_empty() || t.chars().any(|c| c.is_control()) {
        return false;
    }
    let p = t.strip_prefix("./").unwrap_or(t);
    let internal = !t.contains(char::is_whitespace)
        && !has_scheme(t)
        && !t.contains("..")
        && !t.contains('\\')
        && !t.contains('%')
        && picture_name(p)
        && names.iter().any(|n| n == p);
    let squashed: String = t.chars().filter(|c| !c.is_whitespace()).collect();
    let lower = squashed.to_ascii_lowercase();
    internal
        || (link
            && (lower.starts_with("http://")
                || lower.starts_with("https://")
                || lower.starts_with("mailto:")
                || (t.starts_with('#') && !t.contains(char::is_whitespace))))
}
/// Active / external markup (see the comment above): Ok when the XML is what clean() writes.
fn check_markup(xml: &str, names: &[String]) -> Result<(), String> {
    let base = xml.as_ptr() as usize;
    let mut scopes: Vec<HashMap<String, String>> = vec![HashMap::from([("xml".to_string(), XML_NS.to_string())])];
    let mut open: Vec<String> = Vec::new();
    for t in tags(xml)? {
        if let Some(bad) = FORBIDDEN.iter().find(|f| {
            let t = t.trim_start_matches('/');
            t.starts_with(**f) || t.contains(&format!(" {f}")) || t.contains(&format!("\n{f}")) || t.contains(&format!("\t{f}"))
        }) {
            return Err(format!("the document has active or linked content ({bad})"));
        }
        if let Some(pi) = t.strip_prefix('?') {
            let is_decl = pi.starts_with("xml") && pi[3..].starts_with(|c: char| c.is_whitespace() || c == '?');
            let at = t.as_ptr() as usize - base - 1;
            let lower = pi.to_ascii_lowercase();
            let enc_ok = !lower.contains("encoding") || lower.contains("encoding=\"utf-8\"") || lower.contains("encoding='utf-8'");
            if is_decl && at == 0 && pi.ends_with('?') && enc_ok {
                continue;
            }
            return Err("the document has a processing instruction or a non-UTF-8 XML declaration".into());
        }
        if t.starts_with('!') {
            return Err("the document has a DTD or a declaration".into());
        }
        if let Some(name) = t.strip_prefix('/') {
            if open.pop().as_deref() != Some(name.trim_end()) {
                return Err("malformed XML in the document".into());
            }
            scopes.pop();
            continue;
        }
        let (name, attrs, self_closing) = parse_tag(t)?;
        // declarations first
        let mut scope = scopes.last().cloned().unwrap_or_default();
        let mut declared: Vec<&str> = Vec::new();
        for (an, v) in &attrs {
            let prefix = if *an == "xmlns" { Some("") } else { an.strip_prefix("xmlns:") };
            let Some(prefix) = prefix else { continue };
            if declared.contains(&prefix) {
                return Err("malformed XML in the document (a repeated declaration)".into());
            }
            declared.push(prefix);
            if prefix.is_empty() {
                return Err("the document declares a default namespace".into());
            }
            if prefix == "xmlns" || v.is_empty() || prefix.contains(':') {
                return Err("the document has an invalid namespace declaration".into());
            }
            if let Some(u) = uri_of(prefix) {
                if u != v {
                    return Err(format!("the document binds the “{prefix}” prefix to another namespace"));
                }
            }
            match prefix_of(v) {
                Some(p) if p != prefix => return Err(format!("the document binds a known namespace to the alias “{prefix}”")),
                None if near_known(v) => return Err("the document declares a non-standard form of a known namespace".into()),
                None => return Err("the document uses a namespace Trellis doesn't write".into()),
                Some(p) if p != "xml" && !KEEP_NS.contains(&p) => return Err(format!("the document uses the {p} namespace")),
                _ => {}
            }
            scope.insert(prefix.to_string(), v.clone());
        }
        let resolve = |qn: &str, attr: bool| -> Result<(String, String), String> {
            let mut parts = qn.split(':');
            let (p, l) = (parts.next().unwrap_or(""), parts.next());
            let Some(l) = l else {
                return Err(format!(
                    "the document has an {} without a namespace ({qn})",
                    if attr { "attribute" } else { "element" }
                ));
            };
            if parts.next().is_some() || p.is_empty() || l.is_empty() {
                return Err("malformed XML in the document".into());
            }
            let uri = scope.get(p).ok_or_else(|| format!("the document uses an undeclared namespace prefix ({p})"))?;
            let cp = prefix_of(uri).ok_or("the document uses a namespace Trellis doesn't write")?;
            Ok((cp.to_string(), l.to_string()))
        };
        let (ep, el) = resolve(name, false)?;
        let ecn = format!("{ep}:{el}");
        if FORBIDDEN_EL.contains(&ecn.as_str()) {
            return Err(format!("the document has active or linked content ({ecn})"));
        }
        let link = ecn == "text:a" || ecn == "draw:a";
        let mut seen: Vec<String> = Vec::new();
        for (an, v) in &attrs {
            if *an == "xmlns" || an.starts_with("xmlns:") {
                continue;
            }
            let (ap, al) = resolve(an, true)?;
            let acn = format!("{ap}:{al}");
            if seen.contains(&acn) {
                return Err("malformed XML in the document (a repeated attribute)".into());
            }
            seen.push(acn.clone());
            let refuse = || -> Result<(), String> { Err(format!("the document refers to something outside it or has active content ({ecn} {acn})")) };
            if ap == "xml" {
                if ["id", "lang", "space"].contains(&al.as_str()) {
                    continue;
                }
                return refuse();
            }
            if al == "formula" || al == "expression" || al.starts_with("dde-") || acn == "office:target-frame-name" || acn == "draw:engine" {
                return refuse();
            }
            if al == "condition" {
                if safe_condition(v) {
                    continue;
                }
                return refuse();
            }
            if al == "href" {
                if safe_href(v, names, link) {
                    continue;
                }
                return refuse();
            }
            if acn == "text:url" {
                let l = v.trim().to_ascii_lowercase();
                if (l.starts_with("http://") || l.starts_with("https://") || l.starts_with("mailto:")) && !v.chars().any(|c| c.is_control()) {
                    continue;
                }
                return refuse();
            }
            let uri_like = ["url", "uri", "src", "source", "location"]
                .iter()
                .any(|s| al == *s || al.ends_with(&format!("-{s}")));
            if uri_like && (has_scheme(v) || v.trim().starts_with('/') || v.contains("..") || v.contains('\\') || v.contains('%')) {
                return refuse();
            }
            let address = ["address", "addresses", "range", "ranges"].iter().any(|s| al.ends_with(s));
            if address && (v.contains("'#") || v.contains("://") || v.contains("#$")) {
                return refuse();
            }
            let textual = al == "name" || al.ends_with("-name") || ["title", "description", "label", "string-value"].contains(&al.as_str());
            if !textual && office_scheme(v) {
                return refuse();
            }
        }
        if !self_closing {
            open.push(name.to_string());
            scopes.push(scope);
        }
    }
    if !open.is_empty() {
        return Err("malformed XML in the document".into());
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
    let eocd = (0..=b.len().saturating_sub(22))
        .rev()
        .find(|&i| &b[i..i + 4] == b"PK\x05\x06")
        .ok_or("the document's ZIP directory is damaged")?;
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
        let (nl, xl, cl) = (
            u16le(b, p + 28).ok_or("damaged")?,
            u16le(b, p + 30).ok_or("damaged")?,
            u16le(b, p + 32).ok_or("damaged")?,
        );
        let off = u32le(b, p + 42).ok_or("damaged")?;
        let name = std::str::from_utf8(b.get(p + 46..p + 46 + nl).ok_or("damaged")?)
            .map_err(|_| "bad part name")?
            .to_string();
        p += 46 + nl + xl + cl;
        if flags & 1 != 0 || method != 0 {
            return Err("the document has encrypted or compressed parts (Trellis writes stored ODF files)".into());
        }
        let allowed = ["mimetype", "content.xml", "styles.xml", "meta.xml", "META-INF/manifest.xml"].contains(&name.as_str()) || picture_name(&name);
        if !allowed {
            return Err(format!(
                "the document has a part Trellis doesn't convert: {}",
                name.chars().take(80).collect::<String>()
            ));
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
    let _ = Command::new("kill")
        .args(["-KILL", "--", &format!("-{pid}")])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}
#[cfg(windows)]
fn kill_tree(pid: u32) {
    let _ = Command::new("taskkill")
        .args(["/PID", &pid.to_string(), "/T", "/F"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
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
        cmd.args([
            "--headless",
            "--invisible",
            "--nologo",
            "--nodefault",
            "--nofirststartwizard",
            "--norestore",
            "--nolockcheck",
        ])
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
    let out = tauri::async_runtime::spawn_blocking(move || run(&bin, &std::env::temp_dir(), &bytes, &kind, &to, TIMEOUT))
        .await
        .map_err(|e| e.to_string())??;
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
    const STD: &str = r#"xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink""#;
    const XL: &str = "http://www.w3.org/1999/xlink";
    /// content.xml with the standard declarations (plus `extra`) around `body`.
    fn doc(body: &str, extra: &str) -> String {
        format!(
            r#"<?xml version="1.0" encoding="UTF-8"?>
<office:document-content {STD}{extra} office:version="1.3"><office:body><office:text>{body}</office:text></office:body></office:document-content>"#
        )
    }
    fn styles(inner: &str, extra: &str) -> String {
        format!(
            r#"<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles {STD}{extra} office:version="1.3">{inner}</office:document-styles>"#
        )
    }
    fn odt_with(content: &str, styles_xml: &str) -> Vec<u8> {
        zip(&[
            ("mimetype", MIME),
            ("content.xml", content.as_bytes()),
            ("styles.xml", styles_xml.as_bytes()),
            ("Pictures/a.png", b"\x89PNG"),
            ("META-INF/manifest.xml", b"<m/>"),
        ])
    }
    fn odt(content: &str) -> Vec<u8> {
        odt_with(content, &styles("", ""))
    }

    #[test]
    fn accepts_trellis_packages() {
        let ok = doc(
            r#"<text:p>Hi <text:a xlink:href="https://example.com/?a=1&amp;b=2">x</text:a><draw:frame><draw:image xlink:href="Pictures/a.png"/></draw:frame></text:p>"#,
            "",
        );
        assert_eq!(check_package(&odt(&ok), "odt"), Ok(()));
        let words = doc(
            r#"<text:p>Movie script: draft. table:formula and xlink:href="https://x" or file:///etc are just words; <!-- a comment with <draw:object> --></text:p>"#,
            "",
        );
        assert_eq!(check_package(&odt(&words), "odt"), Ok(()), "text and comments are not markup");
        let nested = doc(
            r#"<text:p><text:span xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" text:style-name="T1">re-declared canonically</text:span></text:p>"#,
            "",
        );
        assert_eq!(check_package(&odt(&nested), "odt"), Ok(()));
        let num = styles(
            r#"<office:styles><number:number-style style:name="N0"><style:map style:condition="value()&gt;=0" style:apply-style-name="N1"/></number:number-style></office:styles>"#,
            r#" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0""#,
        );
        assert_eq!(check_package(&odt_with(&ok, &num), "odt"), Ok(()), "number-format conditions are not formulas");
        assert!(check_package(&odt(&ok), "ods").is_err(), "the kind must match the mimetype");
    }

    /// The app's own files after clean() (testdata/regenerate.js): the desktop must accept exactly what the app sends.
    #[test]
    fn accepts_the_apps_cleaned_files() {
        assert_eq!(check_package(include_bytes!("../testdata/trellis.odt"), "odt"), Ok(()));
        assert_eq!(check_package(include_bytes!("../testdata/trellis.ods"), "ods"), Ok(()));
        assert_eq!(check_package(include_bytes!("../testdata/trellis.odp"), "odp"), Ok(()));
    }

    #[test]
    fn refuses_active_external_and_odd_packages() {
        for bad in [
            r#"<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "a">]><x>&a;</x>"#.to_string(),
            doc(
                r#"<office:scripts><office:event-listeners><script:event-listener xlink:href="vnd.sun.star.script:X"/></office:event-listeners></office:scripts>"#,
                r#" xmlns:script="urn:oasis:names:tc:opendocument:xmlns:script:1.0""#,
            ),
            doc(r#"<draw:frame><draw:image xlink:href="https://tracker.example/p.png"/></draw:frame>"#, ""),
            doc(r#"<draw:frame><draw:image xlink:href="Pictures/missing.png"/></draw:frame>"#, ""),
            doc(r#"<text:p><text:a xlink:href="file:///etc/passwd">x</text:a></text:p>"#, ""),
            doc(
                r#"<text:section><text:section-source xlink:href="https://e.example/x.odt"/></text:section>"#,
                "",
            ),
            doc(r#"<table:table-cell table:formula="of:=WEBSERVICE(&quot;https://e.example&quot;)"/>"#, ""),
            doc(r#"<draw:object xlink:href="./Object 1"/>"#, ""),
        ] {
            assert!(check_package(&odt(&bad), "odt").is_err(), "{bad}");
        }
        let macro_part = zip(&[("mimetype", MIME), ("content.xml", b"<x/>"), ("Basic/Standard/Module1.xml", b"<x/>")]);
        assert!(check_package(&macro_part, "odt").unwrap_err().contains("Basic/"));
        let traversal = zip(&[("mimetype", MIME), ("content.xml", b"<x/>"), ("Pictures/../../evil.png", b"x")]);
        assert!(check_package(&traversal, "odt").is_err());
        let not_first = zip(&[("content.xml", b"<x/>"), ("mimetype", MIME)]);
        assert!(check_package(&not_first, "odt").is_err());
        let mut deflated = odt(&doc("", ""));
        let cd = (0..deflated.len() - 4).rev().find(|&i| &deflated[i..i + 4] == b"PK\x01\x02").unwrap();
        deflated[cd + 10] = 8; // a compressed entry
        assert!(check_package(&deflated, "odt").is_err());
        assert!(check_package(b"%PDF-1.4 not a zip at all, padded to more than sixty-four bytes...........", "odt").is_err());
    }

    /// Red team R7-01: the same payloads that got past the prefix-matching checks (every one of these passed before).
    #[test]
    fn refuses_namespace_aliases_and_rebinding() {
        let xl = format!(r#" xmlns:xl="{XL}""#);
        for href in ["file:///etc/passwd", "http://127.0.0.1:9/x.png", "Pictures/a.png"] {
            let bg = format!(
                r#"<office:automatic-styles><style:style style:name="P1" style:family="paragraph"><style:paragraph-properties><style:background-image xl:href="{href}"/></style:paragraph-properties></style:style></office:automatic-styles>"#
            );
            let content = doc("<text:p text:style-name=\"P1\">x</text:p>", &xl).replace("<office:body>", &format!("{bg}<office:body>"));
            assert!(check_package(&odt(&content), "odt").is_err(), "aliased background image {href}");
            let fill = styles(
                &format!(r#"<office:styles><draw:fill-image draw:name="FI" xl:href="{href}"/></office:styles>"#),
                &xl,
            );
            assert!(check_package(&odt_with(&doc("", ""), &fill), "odt").is_err(), "aliased fill image {href}");
            let header = styles(
                &format!(
                    r#"<office:master-styles><style:master-page style:name="Standard"><style:header><text:p><draw:frame><draw:image xl:href="{href}"/></draw:frame></text:p></style:header></style:master-page></office:master-styles>"#
                ),
                &xl,
            );
            assert!(check_package(&odt_with(&doc("", ""), &header), "odt").is_err(), "aliased header image {href}");
            let img = doc(&format!(r#"<text:p><draw:frame><draw:image xl:href="{href}"/></draw:frame></text:p>"#), &xl);
            assert!(check_package(&odt(&img), "odt").is_err(), "aliased inline image {href}");
        }
        let script = "urn:oasis:names:tc:opendocument:xmlns:script:1.0";
        for (body, extra) in [
            ("<text:p>x</text:p>".to_string(), xl.clone()), // an unused alias
            (format!(r#"<text:p><draw:frame><draw:image xmlns:q="{XL}" q:href="file:///etc/passwd"/></draw:frame></text:p>"#), String::new()),
            (r#"<text:p><draw:frame xmlns:xlink="urn:evil"><draw:image xlink:href="Pictures/a.png"/></draw:frame></text:p>"#.to_string(), String::new()),
            (r#"<text:p xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><draw:span>x</draw:span></text:p>"#.to_string(), String::new()),
            (format!(r#"<text:p xmlns:office="{script}"><office:event-listener/></text:p>"#), String::new()),
            (r#"<text:p xmlns="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"><image/></text:p>"#.to_string(), String::new()),
            (r#"<text:p xmlns:zz="urn:oasis:names:tc:opendocument:xmlns:drawing:1.1"><zz:image/></text:p>"#.to_string(), String::new()),
            (r#"<text:p xmlns:zz="http://www.w3.org/1999/xlink "><draw:image zz:href="file:///x"/></text:p>"#.to_string(), String::new()),
            (r#"<text:p xmlns:zz="http://openoffice.org/2000/drawing"><zz:image/></text:p>"#.to_string(), String::new()),
            (r#"<text:p xmlns:q="&#104;ttp://www.w3.org/1999/xlink"><draw:image q:href="file:///x"/></text:p>"#.to_string(), String::new()),
            (r#"<text:p xmlns:lo="urn:other"><lo:x/></text:p>"#.to_string(), String::new()),
            (r#"<text:p><und:x/></text:p>"#.to_string(), String::new()),
            (r#"<text:p plain="1"/>"#.to_string(), String::new()),
            (r#"<text:p><plain/></text:p>"#.to_string(), String::new()),
            (r#"<text:p text:style-name="a" text:style-name="b"/>"#.to_string(), String::new()),
            // aliased script / event-listener, OLE object, DDE and section-source
            (format!(r#"<text:p><s:event-listener xmlns:s="{script}" s:event-name="dom:load" xlink:href="vnd.sun.star.script:X"/></text:p>"#), String::new()),
            (r#"<text:p><d:object xmlns:d="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xlink:href="./Object 1"/></text:p>"#.to_string(), String::new()),
            (r#"<text:p><d:object-ole xmlns:d="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xlink:href="./Object 1"/></text:p>"#.to_string(), String::new()),
            (r#"<o:dde-source xmlns:o="urn:oasis:names:tc:opendocument:xmlns:office:1.0" o:dde-application="cmd"/>"#.to_string(), String::new()),
            (r#"<t:section xmlns:t="urn:oasis:names:tc:opendocument:xmlns:text:1.0" t:name="s"><t:section-source xlink:href="file:///etc/passwd"/></t:section>"#.to_string(), String::new()),
            (format!(r#"<text:p><ev:event-listener xmlns:ev="{script}"/></text:p>"#), String::new()),
        ] {
            assert!(check_package(&odt(&doc(&body, &extra)), "odt").is_err(), "{body} {extra}");
        }
    }

    /// URI-valued attributes in canonical form: only package pictures (and web links on text:a) pass.
    #[test]
    fn refuses_uri_attributes_and_foreign_markup() {
        for e in [
            "file:///etc/passwd",
            "http://127.0.0.1:9/p.png",
            "  file:///x",
            "FILE:///x",
            "&#102;ile:///x",
            "fi&#9;le:///x",
            "smb://h/s",
            "vnd.sun.star.pkg://x",
            "private:x",
            "macro:///X",
            "data:image/svg+xml;base64,PHN2Zy8+",
            "../../etc/passwd",
            "/etc/passwd",
            "Pictures/../a.png",
            "Pictures%2Fa.png",
            "C:\\x.png",
            ".uno:Open",
        ] {
            let auto = format!(
                r#"<office:automatic-styles><style:style style:name="P1" style:family="paragraph"><style:paragraph-properties><style:background-image xlink:href="{e}"/></style:paragraph-properties></style:style></office:automatic-styles>"#
            );
            let cases = [
                odt(&doc("<text:p>x</text:p>", "").replace("<office:body>", &format!("{auto}<office:body>"))),
                odt_with(
                    &doc("", ""),
                    &styles(
                        &format!(r#"<office:styles><draw:fill-image draw:name="FI" xlink:href="{e}"/></office:styles>"#),
                        "",
                    ),
                ),
                odt_with(
                    &doc("", ""),
                    &styles(
                        &format!(
                            r#"<office:master-styles><style:master-page style:name="S"><style:header><text:p><draw:frame><draw:image xlink:href="{e}"/></draw:frame></text:p></style:header></style:master-page></office:master-styles>"#
                        ),
                        "",
                    ),
                ),
                odt(&doc(
                    &format!(r#"<text:list-style style:name="L"><text:list-level-style-image text:level="1" xlink:href="{e}"/></text:list-style>"#),
                    "",
                )),
                odt(&doc(&format!(r#"<text:p xml:base="{e}">x</text:p>"#), "")),
                odt(&doc(
                    &format!(r#"<text:p><text:bibliography-mark text:url="{e}">b</text:bibliography-mark></text:p>"#),
                    "",
                )),
                odt(&doc(&format!(r#"<text:p><draw:custom-shape draw:engine="{e}"/></text:p>"#), "")),
            ];
            for (i, c) in cases.iter().enumerate() {
                if i == 5 && e.starts_with("http") {
                    assert_eq!(check_package(c, "odt"), Ok(()), "a bibliography URL is a link, like text:a");
                    continue;
                }
                assert!(check_package(c, "odt").is_err(), "case {i} with {e}");
            }
            if !e.trim().to_ascii_lowercase().starts_with("http") {
                assert!(
                    check_package(&odt(&doc(&format!(r#"<text:p><text:a xlink:href="{e}">x</text:a></text:p>"#), "")), "odt").is_err(),
                    "a link to {e}"
                );
            }
        }
        for body in [
            r#"<table:table table:name="S" table:print-ranges="'file:///x.ods'#$S.A1"/>"#,
            r#"<text:p><draw:frame table:end-cell-address="'file:///x'#$Sheet1.A1"/></text:p>"#,
            r#"<text:p text:condition="ooow:WEBSERVICE(1)"/>"#,
            r#"<text:p><?xml-stylesheet href="file:///x"?></text:p>"#,
            r#"<office:binary-data>PHN2Zy8+</office:binary-data>"#,
        ] {
            assert!(check_package(&odt(&doc(body, "")), "odt").is_err(), "{body}");
        }
        let utf7 = doc("<text:p>x</text:p>", "").replace("encoding=\"UTF-8\"", "encoding=\"UTF-7\"");
        assert!(check_package(&odt(&utf7), "odt").is_err(), "a foreign encoding");
        let cond = styles(
            r#"<office:styles><number:number-style style:name="N0"><style:map style:condition="is-true-formula(WEBSERVICE(&quot;http://x/&quot;))" style:apply-style-name="N1"/></number:number-style></office:styles>"#,
            r#" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0""#,
        );
        assert!(check_package(&odt_with(&doc("", ""), &cond), "odt").is_err(), "a condition that is a formula");
        let web = doc(
            r##"<text:p><text:a xlink:href="https://ok.example/">x</text:a><text:a xlink:href="mailto:a@b.c">m</text:a><text:a xlink:href="#h">h</text:a></text:p>"##,
            "",
        );
        assert_eq!(check_package(&odt(&web), "odt"), Ok(()), "web, mail and fragment links are fine on text:a");
    }

    #[test]
    fn filters_and_profile() {
        assert_eq!(filter("odt", "pdf"), Some("pdf:writer_pdf_Export"));
        assert_eq!(filter("odp", "pptx"), Some("pptx:Impress MS PowerPoint 2007 XML"));
        assert_eq!(filter("odt", "xlsx"), None);
        assert_eq!(filter("odt", "exe"), None);
        assert!(
            REGISTRY.contains("DisableMacrosExecution\" oor:op=\"fuse\"><value>true") && REGISTRY.contains("MacroSecurityLevel\" oor:op=\"fuse\"><value>3")
        );
        for p in ["Provider3", "Provider4", "Provider4a", "Provider12", "Provider12a", "Provider12b", "Provider43"] {
            assert!(
                REGISTRY.contains(&format!("<node oor:name=\"{p}\" oor:op=\"remove\"/>")),
                "{p}: network content providers removed"
            );
        }
        assert!(REGISTRY.contains("SecureURL\" oor:op=\"fuse\"><value/>"));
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
        let bin = fake(
            r#"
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
printf '%%PDF-fake' > "$out/input.pdf""#,
        );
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
        let pkg = zip(&[
            ("mimetype", MIME),
            ("content.xml", content.as_bytes()),
            ("META-INF/manifest.xml", manifest.as_bytes()),
        ]);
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
        assert!(run(&fail, &root, b"PK", "odt", "pdf", Duration::from_secs(5))
            .unwrap_err()
            .contains("could not convert"));
        assert_eq!(leftovers(&root), 0);
        let _ = std::fs::remove_dir_all(bin.parent().unwrap());
        let _ = std::fs::remove_dir_all(fail.parent().unwrap());
    }
}
