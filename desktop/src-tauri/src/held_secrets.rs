//! Secrets the page can use and never read (docs/ASSUMED-BREACH.md stage 6): the WebDAV password and the key of the
//! person's AI provider. Script that gets into the page used to be able to ask for them by name and send them anywhere. Now
//! the page hands each one over once, with the address it is for, and from then on only asks for a request "with" it
//! (http_request's `secret`): the shell puts it into the one header it belongs in, for that address's origin alone. Use with
//! another origin asks the person in a native dialog, which a script cannot click; yes moves the secret there.
//!
//! What stays: the page sees the answers, so script in the page can still use the secret against its own service while the
//! app is open. Other secrets (the sync server's token, Google's sign-in) are read by the page as before, because the
//! page itself makes requests the shell cannot: section 3 of the document lists them.
//!
//! Loaded by lib.rs and net_fetch.rs (http_request). Called by app/js/platform/platform.js `secrets`.
//! Tests: below; app/test/platform.smoke.js "held secrets".
use std::collections::HashSet;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::AppHandle;

/// A keychain service of its own, neither starting nor ending with KEYCHAIN_SERVICE (secret_get reads any name in that one).
const HELD_SERVICE: &str = "app.trellis.held";
/// Each held secret and the forms it may be sent in.
const HELD: &[(&str, &[&str])] = &[("webdav-pass", &["basic"]), ("ai-key", &["bearer", "x-api-key", "x-goog-api-key"])];
/// "<secret> <origin>" pairs the person said no to since the app started: not asked again.
static DENIED: Mutex<Option<HashSet<String>>> = Mutex::new(None);

/// The forms of the secret called key ("ai-key", or "ws:<workspace>:ai-key"), or None when it is not a held one. Case is
/// ignored: some keychains ignore it.
fn forms_of(key: &str) -> Option<&'static [&'static str]> {
    let k = key.to_ascii_lowercase();
    let name = k.rsplit(':').next().unwrap_or("");
    HELD.iter().find(|(n, _)| *n == name).map(|(_, f)| *f)
}
pub(crate) fn is_held(key: &str) -> bool {
    forms_of(key).is_some()
}

#[derive(Serialize, Deserialize)]
struct Stored {
    /// The origin it is for; empty when the address was not known yet.
    origin: String,
    value: String,
}

/// What http_request is asked to add: the secret key, as a form of HELD; user: the user name of "basic".
#[derive(Deserialize)]
pub(crate) struct SecretUse {
    key: String,
    form: String,
    #[serde(default)]
    user: String,
}

/// The origin of an http(s) address ("https://dav.example"), as it is compared.
fn origin_of(url: &str) -> Result<String, String> {
    let mut u = url::Url::parse(url.trim()).map_err(|e| format!("Invalid URL: {e}"))?;
    if !matches!(u.scheme(), "http" | "https") {
        return Err("Only http and https addresses can use a saved password or key.".into());
    }
    crate::net_fetch::without_trailing_dot(&mut u)?;
    Ok(u.origin().ascii_serialization())
}

/// The header that carries value in the form asked for, when the secret key may be sent that way.
fn header_for(key: &str, form: &str, user: &str, value: &str) -> Result<(String, String), String> {
    if !forms_of(key).is_some_and(|f| f.contains(&form)) {
        return Err("This password or key can't be sent that way.".into());
    }
    if user.contains(|c: char| c.is_control() || c == ':') || value.contains(|c: char| c.is_control()) {
        return Err("The user name, password or key has a character that can't be sent.".into());
    }
    Ok(match form {
        "basic" => (
            "authorization".into(),
            format!("Basic {}", crate::p2p_lan::b64_encode(format!("{user}:{value}").as_bytes())),
        ),
        "bearer" => ("authorization".into(), format!("Bearer {value}")),
        name => (name.into(), value.into()),
    })
}

fn entry(key: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(HELD_SERVICE, &key.to_ascii_lowercase()).map_err(|e| e.to_string())
}
fn load(key: &str) -> Result<Option<Stored>, String> {
    match entry(key)?.get_password() {
        Ok(v) => serde_json::from_str(&v)
            .map(Some)
            .map_err(|_| "The saved password or key is damaged. Enter it again.".into()),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}
fn save(key: &str, s: &Stored) -> Result<(), String> {
    entry(key)?
        .set_password(&serde_json::to_string(s).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())
}
/// Take away the copy an older version kept where the page could read it.
fn drop_old(key: &str) {
    let _ = keyring::Entry::new(crate::KEYCHAIN_SERVICE, key).and_then(|e| e.delete_credential());
}
pub(crate) fn delete(key: &str) -> Result<(), String> {
    drop_old(key);
    match entry(key)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Keep a secret for the origin of url (none yet: the first use asks the person).
#[tauri::command]
pub(crate) fn secret_hold(key: String, value: String, url: String) -> Result<(), String> {
    if !is_held(&key) {
        return Err("Not a password or key the app keeps for itself.".into());
    }
    let origin = if url.trim().is_empty() { String::new() } else { origin_of(&url)? };
    drop_old(&key);
    save(&key, &Stored { origin, value })
}

/// Whether a held secret is saved; never its value.
#[tauri::command]
pub(crate) fn secret_held(key: String) -> Result<bool, String> {
    Ok(is_held(&key) && load(&key)?.is_some())
}

/// The header to add to a request to url, asking the person first when the secret was saved for another origin.
pub(crate) async fn header(app: &AppHandle, url: &str, s: &SecretUse) -> Result<(String, String), String> {
    let origin = origin_of(url)?;
    let mut st = load(&s.key)?.ok_or("No password or key is saved for this. Enter it in Settings.")?;
    let h = header_for(&s.key, &s.form, &s.user, &st.value)?;
    if st.origin != origin {
        if !allowed(app, &s.key, &st.origin, &origin).await? {
            return Err(format!("Your saved password or key was not sent to {origin}."));
        }
        st.origin = origin;
        save(&s.key, &st)?;
    }
    Ok(h)
}

/// Native dialog: may the secret key, saved for from, be used with to?
async fn allowed(app: &AppHandle, key: &str, from: &str, to: &str) -> Result<bool, String> {
    let mark = format!("{} {to}", key.to_ascii_lowercase());
    if DENIED.lock().unwrap_or_else(|e| e.into_inner()).as_ref().is_some_and(|d| d.contains(&mark)) {
        return Ok(false);
    }
    let what = if key.to_ascii_lowercase().ends_with("webdav-pass") {
        "WebDAV password"
    } else {
        "AI key"
    };
    let was = if from.is_empty() {
        String::new()
    } else {
        format!("It was saved for {from}.\n\n")
    };
    let msg = format!("{was}Send your saved {what} to {to}?\n\nOnly agree if you just changed this address yourself.");
    let a = app.clone();
    let ok = tauri::async_runtime::spawn_blocking(move || {
        use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
        a.dialog()
            .message(msg)
            .title("Trellis saved password")
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancel)
            .blocking_show()
    })
    .await
    .map_err(|e| e.to_string())?;
    if !ok {
        DENIED.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(HashSet::new).insert(mark);
    }
    Ok(ok)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn held_names_in_any_workspace_and_case() {
        for k in ["ai-key", "webdav-pass", "ws:work:ai-key", "WS:Work:AI-KEY", "Webdav-Pass"] {
            assert!(is_held(k), "{k}");
        }
        for k in ["", "ai-key2", "selfhosted-token", "vault:meta:syncEncKeys", "ai-key:x"] {
            assert!(!is_held(k), "{k}");
        }
        let page = crate::KEYCHAIN_SERVICE; // some systems join the service and the name
        assert!(!HELD_SERVICE.starts_with(page) && !HELD_SERVICE.ends_with(page) && !page.starts_with(HELD_SERVICE) && !page.ends_with(HELD_SERVICE));
    }

    #[test]
    fn an_origin_is_scheme_host_and_port() {
        assert_eq!(origin_of("https://Dav.Example./a/b?c").unwrap(), "https://dav.example");
        assert_eq!(origin_of("https://dav.example:443/").unwrap(), "https://dav.example");
        for other in [
            "http://dav.example",
            "https://dav.example:8443",
            "https://dav.example.evil.test",
            "https://dav.example@evil.test/",
        ] {
            assert_ne!(origin_of(other).unwrap(), "https://dav.example", "{other}");
        }
        for bad in ["file:///etc/passwd", "data:text/plain,x", "trellis://x", "not a url"] {
            assert!(origin_of(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn only_its_own_forms_and_no_header_injection() {
        assert_eq!(
            header_for("webdav-pass", "basic", "ana", "p:w").unwrap(),
            ("authorization".into(), "Basic YW5hOnA6dw==".into())
        );
        assert_eq!(header_for("ws:w:ai-key", "x-api-key", "", "sk").unwrap(), ("x-api-key".into(), "sk".into()));
        assert_eq!(header_for("ai-key", "bearer", "", "sk").unwrap().1, "Bearer sk");
        for (k, f, u, v) in [
            ("webdav-pass", "bearer", "", "p"),
            ("ai-key", "basic", "", "p"),
            ("ai-key", "x-echo", "", "p"),
            ("selfhosted-token", "bearer", "", "p"),
            ("webdav-pass", "basic", "a:b", "p"),
            ("ai-key", "bearer", "", "a\r\nX: y"),
        ] {
            assert!(header_for(k, f, u, v).is_err(), "{k} {f}");
        }
        // every header a held secret can go in is dropped when a redirect leads to another origin
        for (k, forms) in HELD {
            for f in *forms {
                assert!(crate::net_fetch::is_credential_header(&header_for(k, f, "", "v").unwrap().0), "{f}");
            }
        }
    }
}
