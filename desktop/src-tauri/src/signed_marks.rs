//! Signed bookmarks: a file or command bookmark opens only if this computer, or one the person linked to it, signed it.
//! Bookmarks sync, so their text may come from anyone who can write to the library; the signature says which computer the
//! person typed it on. The page is not trusted with any of it: the private key stays in the system's keychain under a
//! service name no page command reads (secret_get reads KEYCHAIN_SERVICE only), and signing, linking and opening each ask
//! in a native dialog.
//!
//! Key: Ed25519, made on first use, kept as the hex of its 32-byte seed. Signature: over SIGN_DOMAIN and the bookmark's
//! id, kind and target, each with its length in front (`message`). Linked computers: `linked-computers.json` in the app's
//! config folder, signed by this computer's own key, so a changed list counts as empty.
//!
//! Linking (`Link`), three messages through the synced library, which may change any of them:
//!   starter  → hello  {name, SHA-256 commitment to its key and nonce}
//!   answerer → answer {name, key, nonce}
//!   starter  → reveal {key, nonce}, which must match the commitment
//! Both then show six digits made from everything above. Whoever swaps a key has to commit before seeing the other side's
//! nonce, so the digits match by luck only (one in a million for each try, and each try is a question on the screen).
//! A step that fails ends the attempt.
//!
//! Loaded by lib.rs (`mod signed_marks`); used by local_open.rs. Tests: below; app/test/bookmark-link.smoke.js (the page's
//! side), app/test/no-code.test.js NCU-04.

use super::*;
use native13::shown_as_is;
use ring::digest::{digest, SHA256};
use ring::rand::{SecureRandom, SystemRandom};
use ring::signature::{Ed25519KeyPair, KeyPair, UnparsedPublicKey, ED25519};
use std::time::{Duration, Instant};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

const SIGN_DOMAIN: &str = "trellis-bookmark-v1";
const LIST_DOMAIN: &str = "trellis-linked-computers-v1";
const COMMIT_DOMAIN: &str = "trellis-link-commit-v1";
const CODE_DOMAIN: &str = "trellis-link-code-v1";
const MAX_LINKED: usize = 32;
const MAX_TARGET: usize = 2000;
const LINK_TTL: Duration = Duration::from_secs(600);

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// Lower-case hex of exactly `n` bytes, or None.
fn unhex(s: &str, n: usize) -> Option<Vec<u8>> {
    if s.len() != n * 2 || !s.bytes().all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'f')) {
        return None;
    }
    (0..n).map(|i| u8::from_str_radix(&s[i * 2..i * 2 + 2], 16).ok()).collect()
}

/// A domain and its fields as bytes that no other fields give: each has its length in front.
fn message(domain: &str, fields: &[&str]) -> Vec<u8> {
    let mut out = format!("{domain}\n").into_bytes();
    for f in fields {
        out.extend_from_slice(format!("{}:{f}\n", f.len()).as_bytes());
    }
    out
}

fn random32() -> Result<[u8; 32], String> {
    let mut b = [0u8; 32];
    SystemRandom::new().fill(&mut b).map_err(|_| "No random numbers available".to_string())?;
    Ok(b)
}

/* ---------------------------------------------------------------- bookmarks */

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum MarkKind {
    File,
    Command,
}
impl MarkKind {
    fn name(self) -> &'static str {
        match self {
            Self::File => "file",
            Self::Command => "command",
        }
    }
}

/// A bookmark's signature as it is stored in it: the signer's public key and the signature, both hex.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct MarkSig {
    k: String,
    s: String,
}

/// A computer whose bookmarks may open here.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Linked {
    k: String,
    name: String,
    at: i64,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct LinkedFile {
    list: Vec<Linked>,
    sig: String,
}

/// This computer's signing key.
pub(crate) struct Key(Ed25519KeyPair);
impl Key {
    fn from_seed(seed: &[u8]) -> Result<Self, String> {
        Ed25519KeyPair::from_seed_unchecked(seed)
            .map(Self)
            .map_err(|_| "This computer's signing key is damaged".into())
    }
    fn public(&self) -> String {
        hex(self.0.public_key().as_ref())
    }
    fn sign(&self, msg: &[u8]) -> String {
        hex(self.0.sign(msg).as_ref())
    }
}

fn verified(k: &str, msg: &[u8], s: &str) -> bool {
    match (unhex(k, 32), unhex(s, 64)) {
        (Some(k), Some(s)) => UnparsedPublicKey::new(&ED25519, k).verify(msg, &s).is_ok(),
        _ => false,
    }
}

fn mark_message(id: &str, kind: MarkKind, target: &str) -> Vec<u8> {
    message(SIGN_DOMAIN, &[id, kind.name(), target])
}

/// The words of a command bookmark: quotes group, nothing else is special (the same rule as W5B.splitCommand in
/// app/js/projects/bookmarks.js, `"…"|'…'|\S+`; both are tested on testdata/split-command.json).
pub(crate) fn split_command(s: &str) -> Vec<String> {
    let c: Vec<char> = s.chars().collect();
    let (mut out, mut i) = (Vec::new(), 0);
    while i < c.len() {
        if c[i].is_whitespace() {
            i += 1;
            continue;
        }
        let quoted = matches!(c[i], '"' | '\'').then(|| c[i + 1..].iter().position(|x| *x == c[i])).flatten();
        let (from, to, next) = match quoted {
            Some(n) => (i + 1, i + 1 + n, i + n + 2),
            None => {
                let end = c[i..].iter().position(|x| x.is_whitespace()).map_or(c.len(), |n| i + n);
                (i, end, end)
            }
        };
        out.push(c[from..to].iter().collect());
        i = next;
    }
    out
}

/// What a question shows for a bookmark, or why it can't be one.
fn shown(kind: MarkKind, target: &str) -> Result<String, String> {
    let line = match kind {
        MarkKind::Command => {
            let parts = split_command(target);
            match parts.split_first() {
                Some((p, args)) if !p.is_empty() && args.len() <= 64 => native13::command_line(p, args),
                _ => return Err("Enter a command".into()),
            }
        }
        MarkKind::File => shown_as_is(target, 1000).then(|| target.to_string()),
    };
    line.filter(|_| shown_as_is(target, MAX_TARGET))
        .ok_or_else(|| "This bookmark is too long or has hidden characters, so Trellis can't show you what it would open".into())
}

fn id_ok(id: &str) -> bool {
    !id.is_empty() && id.len() <= 100 && id.bytes().all(|b| b.is_ascii_graphic())
}

/// Who signed this bookmark: None for this computer itself, a linked computer's name otherwise. The refusals are codes for
/// the page to word: "unsigned", "changed" (the signature is for other text, or for another bookmark), "unlinked".
fn signer(id: &str, kind: MarkKind, target: &str, sig: Option<&MarkSig>, own: Option<&str>, linked: &[Linked]) -> Result<Option<String>, &'static str> {
    let sig = sig.ok_or("unsigned")?;
    if !id_ok(id) || !verified(&sig.k, &mark_message(id, kind, target), &sig.s) {
        return Err("changed");
    }
    if own == Some(sig.k.as_str()) {
        return Ok(None);
    }
    linked.iter().find(|l| l.k == sig.k).map(|l| Some(l.name.clone())).ok_or("unlinked")
}

/* ---------------------------------------------------------------- linking two computers */

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Hello {
    n: String,
    c: String,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Answer {
    n: String,
    k: String,
    r: String,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Reveal {
    k: String,
    r: String,
}

/// The other computer and the six digits both must show.
#[derive(Debug, PartialEq, Eq)]
struct Found {
    k: String,
    name: String,
    code: String,
}
enum Link {
    Started { nonce: String },
    Answered { hello: Hello, nonce: String },
    Found(Found),
}

fn parse<T: serde::de::DeserializeOwned>(msg: &str) -> Result<T, String> {
    if msg.len() > 1000 {
        return Err(BAD_LINK.into());
    }
    serde_json::from_str(msg).map_err(|_| BAD_LINK.to_string())
}
const BAD_LINK: &str = "Linking failed: the other computer's answer doesn't fit. Start again on both computers.";

/// A computer's name as a question can show it.
fn clean_name(n: &str) -> String {
    let n = n.trim();
    if n.is_empty() || n.contains(['“', '”', '"']) || !shown_as_is(n, 40) {
        "Computer".into()
    } else {
        n.into()
    }
}

fn commitment(name: &str, k: &str, nonce: &str) -> String {
    hex(digest(&SHA256, &message(COMMIT_DOMAIN, &[name, k, nonce])).as_ref())
}

/// The six digits for one attempt, "123 456". a: the starter's name, key and nonce; b: the answerer's.
fn code(a: [&str; 3], b: [&str; 3]) -> String {
    let d = digest(&SHA256, &message(CODE_DOMAIN, &[a[0], a[1], a[2], b[0], b[1], b[2]]));
    let n = d.as_ref()[..8].iter().fold(0u64, |n, x| (n << 8) | u64::from(*x)) % 1_000_000;
    format!("{:03} {:03}", n / 1000, n % 1000)
}

fn key_and_nonce_ok(k: &str, r: &str, own: &str) -> bool {
    unhex(k, 32).is_some() && unhex(r, 32).is_some() && k != own
}

fn to_json<T: Serialize>(v: &T) -> Result<String, String> {
    serde_json::to_string(v).map_err(|e| e.to_string())
}

fn link_start(own: &str, name: &str) -> Result<(Link, String), String> {
    let (n, nonce) = (clean_name(name), hex(&random32()?));
    let hello = to_json(&Hello {
        c: commitment(&n, own, &nonce),
        n,
    })?;
    Ok((Link::Started { nonce }, hello))
}

fn link_answer(hello: &str, own: &str, name: &str) -> Result<(Link, String), String> {
    let hello: Hello = parse(hello)?;
    if unhex(&hello.c, 32).is_none() || clean_name(&hello.n) != hello.n {
        return Err(BAD_LINK.into());
    }
    let nonce = hex(&random32()?);
    let msg = to_json(&Answer {
        n: clean_name(name),
        k: own.into(),
        r: nonce.clone(),
    })?;
    Ok((Link::Answered { hello, nonce }, msg))
}

fn link_reveal(state: Link, answer: &str, own: &str, name: &str) -> Result<(Link, String), String> {
    let (Link::Started { nonce }, a) = (state, parse::<Answer>(answer)?) else {
        return Err(BAD_LINK.into());
    };
    if !key_and_nonce_ok(&a.k, &a.r, own) || clean_name(&a.n) != a.n {
        return Err(BAD_LINK.into());
    }
    let code = code([&clean_name(name), own, &nonce], [&a.n, &a.k, &a.r]);
    Ok((Link::Found(Found { k: a.k, name: a.n, code }), to_json(&Reveal { k: own.into(), r: nonce })?))
}

fn link_finish(state: Link, reveal: &str, own: &str, name: &str) -> Result<Found, String> {
    let (Link::Answered { hello, nonce }, r) = (state, parse::<Reveal>(reveal)?) else {
        return Err(BAD_LINK.into());
    };
    if !key_and_nonce_ok(&r.k, &r.r, own) || commitment(&hello.n, &r.k, &r.r) != hello.c {
        return Err(BAD_LINK.into());
    }
    let code = code([&hello.n, &r.k, &r.r], [&clean_name(name), own, &nonce]);
    Ok(Found { k: r.k, name: hello.n, code })
}

/* ---------------------------------------------------------------- the list of linked computers */

fn list_message(list: &[Linked]) -> Result<Vec<u8>, String> {
    Ok(message(LIST_DOMAIN, &[&to_json(&list)?]))
}

fn seal_list(list: Vec<Linked>, key: &Key) -> Result<LinkedFile, String> {
    let sig = key.sign(&list_message(&list)?);
    Ok(LinkedFile { list, sig })
}

/// The list, or nothing when this computer's key did not sign exactly this list.
fn open_list(f: LinkedFile, own: &str) -> Vec<Linked> {
    match list_message(&f.list) {
        Ok(m) if f.list.len() <= MAX_LINKED && verified(own, &m, &f.sig) => f.list,
        _ => Vec::new(),
    }
}

fn with_linked(mut list: Vec<Linked>, one: Linked) -> Result<Vec<Linked>, String> {
    list.retain(|l| l.k != one.k);
    if list.len() >= MAX_LINKED {
        return Err("Too many linked computers: remove one first".into());
    }
    list.push(one);
    Ok(list)
}

/* ---------------------------------------------------------------- keychain, file and dialogs */

/// Not KEYCHAIN_SERVICE, nor a name that starts or ends with it: the page reads and writes everything in that one.
const KEY_SERVICE: &str = "app.trellis.signing";
const KEY_NAME: &str = "bookmark-key";
const LIST_FILE: &str = "linked-computers.json";

/// The key and the list change one call at a time.
static STORE: Mutex<()> = Mutex::new(());
/// The attempt to link that is under way; each step takes it out, so a failed step ends it.
static LINK: Mutex<Option<(Link, Instant)>> = Mutex::new(None);

fn load_key() -> Result<Option<Key>, String> {
    match keyring::Entry::new(KEY_SERVICE, KEY_NAME).and_then(|e| e.get_password()) {
        Ok(v) => Key::from_seed(&unhex(v.trim(), 32).ok_or("This computer's signing key is damaged")?).map(Some),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("The system's keychain can't be used: {e}")),
    }
}

fn own_key() -> Result<Key, String> {
    let _one = STORE.locked();
    if let Some(k) = load_key()? {
        return Ok(k);
    }
    let seed = random32()?;
    keyring::Entry::new(KEY_SERVICE, KEY_NAME)
        .and_then(|e| e.set_password(&hex(&seed)))
        .map_err(|e| format!("The system's keychain can't be used: {e}"))?;
    Key::from_seed(&seed)
}

fn load_list(app: &AppHandle, own: &str) -> Vec<Linked> {
    load_json::<Option<LinkedFile>>(app, LIST_FILE)
        .ok()
        .flatten()
        .map_or_else(Vec::new, |f| open_list(f, own))
}

fn change_list(app: &AppHandle, f: impl FnOnce(Vec<Linked>) -> Result<Vec<Linked>, String>) -> Result<(), String> {
    let key = own_key()?;
    let _one = STORE.locked();
    let list = f(load_list(app, &key.public()))?;
    save_json(app, LIST_FILE, &Some(seal_list(list, &key)?))
}

fn ask(app: &AppHandle, title: &str, text: String, yes: &str) -> bool {
    app.dialog()
        .message(text)
        .title(title)
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(yes.into(), "Cancel".into()))
        .blocking_show()
}

/// Sign a bookmark the person is adding on this computer, after showing it. None when they say no.
#[tauri::command]
pub(crate) async fn bookmark_sign(app: AppHandle, id: String, kind: MarkKind, target: String) -> Result<Option<MarkSig>, String> {
    let line = shown(kind, &target)?;
    if !id_ok(&id) {
        return Err("This bookmark has no usable id".into());
    }
    let what = if kind == MarkKind::Command { "command" } else { "file or folder" };
    let text = format!(
        "Add a bookmark for this {what}?\n\n{line}\n\nIt can then be opened on this computer and on the computers you linked to it. Each time, a question comes first. If you didn't just add a bookmark, choose Cancel."
    );
    if !ask(&app, "Trellis bookmark", text, "Add") {
        return Ok(None);
    }
    let key = own_key()?;
    Ok(Some(MarkSig {
        k: key.public(),
        s: key.sign(&mark_message(&id, kind, &target)),
    }))
}

/// Open a bookmark's file or run its command: only one this computer or a linked one signed, and after a question.
/// The refusals are "bookmark:unsigned", "bookmark:changed" and "bookmark:unlinked"; the page words them.
#[tauri::command]
pub(crate) async fn bookmark_open(app: AppHandle, id: String, kind: MarkKind, target: String, sig: Option<MarkSig>) -> Result<bool, String> {
    let own = load_key()?.map(|k| k.public());
    let linked = own.as_deref().map_or_else(Vec::new, |k| load_list(&app, k));
    let by = signer(&id, kind, &target, sig.as_ref(), own.as_deref(), &linked).map_err(|c| format!("bookmark:{c}"))?;
    let from = by.map_or_else(|| "Added on this computer.".into(), |n| format!("Added on “{n}”."));
    match kind {
        MarkKind::File => local_open::open_local(&app, &target, "Trellis bookmark", &from).await,
        MarkKind::Command => local_open::run_command(&app, &split_command(&target), &from),
    }
}

#[derive(Serialize)]
pub(crate) struct Links {
    me: Option<String>,
    list: Vec<Linked>,
}

/// This computer's public key (None before its first use) and the computers linked to it.
#[tauri::command]
pub(crate) async fn bookmark_links(app: AppHandle) -> Result<Links, String> {
    let me = load_key()?.map(|k| k.public());
    let list = me.as_deref().map_or_else(Vec::new, |k| load_list(&app, k));
    Ok(Links { me, list })
}

/// Take a computer off the list: its bookmarks no longer open here.
#[tauri::command]
pub(crate) async fn bookmark_link_remove(app: AppHandle, k: String) -> Result<(), String> {
    change_list(&app, |mut l| {
        l.retain(|x| x.k != k);
        Ok(l)
    })
}

fn take_link() -> Result<Link, String> {
    let held = LINK.locked().take();
    held.filter(|(_, at)| at.elapsed() < LINK_TTL).map(|(l, _)| l).ok_or_else(|| BAD_LINK.into())
}
fn keep_link((link, msg): (Link, String)) -> String {
    *LINK.locked() = Some((link, Instant::now()));
    msg
}

/// First step on the computer that starts: its hello.
#[tauri::command]
pub(crate) async fn bookmark_link_start(name: String) -> Result<String, String> {
    Ok(keep_link(link_start(&own_key()?.public(), &name)?))
}

/// The other computer's step: its answer to a hello.
#[tauri::command]
pub(crate) async fn bookmark_link_answer(hello: String, name: String) -> Result<String, String> {
    Ok(keep_link(link_answer(&hello, &own_key()?.public(), &name)?))
}

/// The starter's second step: what it committed to.
#[tauri::command]
pub(crate) async fn bookmark_link_reveal(answer: String, name: String) -> Result<String, String> {
    Ok(keep_link(link_reveal(take_link()?, &answer, &own_key()?.public(), &name)?))
}

/// Last step on both: show the code and, when the person says the other computer shows the same, link it. `reveal` is
/// the starter's message on the computer that answered, nothing on the one that started.
#[tauri::command]
pub(crate) async fn bookmark_link_confirm(app: AppHandle, reveal: Option<String>, name: String) -> Result<bool, String> {
    let f = match (take_link()?, reveal) {
        (Link::Found(f), None) => f,
        (l, Some(r)) => link_finish(l, &r, &own_key()?.public(), &name)?,
        _ => return Err(BAD_LINK.into()),
    };
    let text = format!(
        "Link “{}” to this computer?\n\nCode: {}\n\nLook at the other computer. Choose “Codes match” only if it shows exactly this code now. Bookmarks for files and commands that you add there can then be opened here.",
        f.name, f.code
    );
    if !ask(&app, "Link a computer", text, "Codes match") {
        return Ok(false);
    }
    let at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64);
    change_list(&app, |l| with_linked(l, Linked { k: f.k, name: f.name, at }))?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key(n: u8) -> Key {
        Key::from_seed(&[n; 32]).unwrap()
    }
    fn sig(k: &Key, id: &str, kind: MarkKind, target: &str) -> MarkSig {
        MarkSig {
            k: k.public(),
            s: k.sign(&mark_message(id, kind, target)),
        }
    }
    fn linked(k: &Key, name: &str) -> Linked {
        Linked {
            k: k.public(),
            name: name.into(),
            at: 1,
        }
    }

    #[test]
    fn only_a_signed_bookmark_from_a_known_computer() {
        let (me, other, stranger) = (key(1), key(2), key(3));
        let (own, list) = (me.public(), vec![linked(&other, "Study PC")]);
        let who = |s: Option<&MarkSig>, id: &str, kind, t: &str| signer(id, kind, t, s, Some(&own), &list);
        let (c, t) = (MarkKind::Command, "npm run build");
        let mine = sig(&me, "b1", c, t);
        assert_eq!(who(Some(&mine), "b1", c, t), Ok(None));
        assert_eq!(who(Some(&sig(&other, "b1", c, t)), "b1", c, t), Ok(Some("Study PC".into())));
        assert_eq!(who(Some(&sig(&stranger, "b1", c, t)), "b1", c, t), Err("unlinked"));
        assert_eq!(who(None, "b1", c, t), Err("unsigned"));
        // nothing about it can change, and it can't move to another bookmark
        assert_eq!(who(Some(&mine), "b1", c, "npm run build "), Err("changed"));
        assert_eq!(who(Some(&mine), "b2", c, t), Err("changed"));
        assert_eq!(who(Some(&mine), "b1", MarkKind::File, t), Err("changed"));
        // another computer's name on this computer's signature, and the other way round
        assert_eq!(
            who(
                Some(&MarkSig {
                    k: other.public(),
                    s: mine.s.clone()
                }),
                "b1",
                c,
                t
            ),
            Err("changed")
        );
        for bad in ["", "00", &mine.s.to_uppercase(), &format!("{}0", mine.s), "é"] {
            assert_eq!(who(Some(&MarkSig { k: own.clone(), s: bad.into() }), "b1", c, t), Err("changed"));
            assert_eq!(
                who(
                    Some(&MarkSig {
                        k: bad.into(),
                        s: mine.s.clone()
                    }),
                    "b1",
                    c,
                    t
                ),
                Err("changed")
            );
        }
        // no key on this computer yet: nothing is known
        assert_eq!(signer("b1", c, t, Some(&mine), None, &[]), Err("unlinked"));
        // text can't slide from one field into the next
        assert_ne!(mark_message("a", c, "b"), mark_message("a\n7:command", c, "b"));
        assert_ne!(message("d", &["ab", "c"]), message("d", &["a", "bc"]));
        // a signature for something else is not one for a bookmark
        let m = message(LIST_DOMAIN, &["b1", "command", t]);
        assert!(!verified(&own, &mark_message("b1", c, t), &me.sign(&m)));
    }

    #[test]
    fn linking_two_computers() {
        let (a, b) = (key(1).public(), key(2).public());
        let (sa, hello) = link_start(&a, "Laptop").unwrap();
        assert!(!hello.contains(&a), "the hello gives no key away, only the commitment");
        let (sb, answer) = link_answer(&hello, &b, "Study PC").unwrap();
        let (sa, reveal) = link_reveal(sa, &answer, &a, "Laptop").unwrap();
        let Link::Found(fa) = sa else { panic!() };
        let fb = link_finish(sb, &reveal, &b, "Study PC").unwrap();
        assert_eq!((fa.k.as_str(), fa.name.as_str()), (b.as_str(), "Study PC"));
        assert_eq!((fb.k.as_str(), fb.name.as_str()), (a.as_str(), "Laptop"));
        assert_eq!(fa.code, fb.code);
        assert!(fa.code.len() == 7 && fa.code.bytes().enumerate().all(|(i, c)| if i == 3 { c == b' ' } else { c.is_ascii_digit() }));
    }

    #[test]
    fn a_key_swapped_on_the_way_shows_or_fails() {
        let (a, b, x) = (key(1).public(), key(2).public(), key(9).public());
        // the one in the middle answers the starter itself and starts its own round with the other computer
        let (sa, hello) = link_start(&a, "Laptop").unwrap();
        let (sx, hello_x) = link_start(&x, "Laptop").unwrap();
        let (sb, answer_b) = link_answer(&hello_x, &b, "Study PC").unwrap();
        let (_, answer_x) = link_answer(&hello, &x, "Study PC").unwrap();
        let (Link::Found(fa), reveal_a) = link_reveal(sa, &answer_x, &a, "Laptop").unwrap() else {
            panic!()
        };
        let (_, reveal_x) = link_reveal(sx, &answer_b, &x, "Laptop").unwrap();
        // the starter's real key does not fit the commitment the other computer holds
        let (sb2, _) = link_answer(&hello_x, &b, "Study PC").unwrap();
        assert!(link_finish(sb2, &reveal_a, &b, "Study PC").is_err());
        let fb = link_finish(sb, &reveal_x, &b, "Study PC").unwrap();
        assert_ne!(fa.code, fb.code, "the two screens differ");
        // a name changed on the way changes the code as well
        assert_ne!(code(["Laptop", "k", "r"], ["B", "k2", "r2"]), code(["Laptop2", "k", "r"], ["B", "k2", "r2"]));
    }

    #[test]
    fn linking_steps_in_order_only() {
        let (a, b) = (key(1).public(), key(2).public());
        let (started, hello) = link_start(&a, "A").unwrap();
        let (_, answer) = link_answer(&hello, &b, "B").unwrap();
        let (found, reveal) = link_reveal(started, &answer, &a, "A").unwrap();
        assert!(link_finish(found, &reveal, &b, "B").is_err(), "not the answerer's state");
        let (answered, _) = link_answer(&hello, &b, "B").unwrap();
        assert!(link_reveal(answered, &answer, &b, "B").is_err(), "not the starter's state");
        // its own key coming back is no other computer
        let (started, hello) = link_start(&a, "A").unwrap();
        let (_, own_answer) = link_answer(&hello, &a, "A").unwrap();
        assert!(link_reveal(started, &own_answer, &a, "A").is_err());
        let long = format!("{{\"n\":\"{}\",\"c\":\"{}\"}}", "x".repeat(2000), "0".repeat(64));
        let hidden = format!("{{\"n\":\"a\u{202e}b\",\"c\":\"{}\"}}", "0".repeat(64));
        for bad in [
            "",
            "{}",
            "null",
            "[]",
            "{\"n\":\"A\",\"c\":\"zz\"}",
            "{\"n\":\"A\",\"c\":\"00\",\"x\":1}",
            &long,
            &hidden,
        ] {
            assert!(link_answer(bad, &b, "B").is_err(), "{bad:.40}");
            let (s, _) = link_start(&a, "A").unwrap();
            assert!(link_reveal(s, bad, &a, "A").is_err());
            let (s, _) = link_answer(&hello, &b, "B").unwrap();
            assert!(link_finish(s, bad, &b, "B").is_err());
        }
    }

    #[test]
    fn names_a_question_can_show() {
        assert_eq!(clean_name("  Küche-PC "), "Küche-PC");
        for bad in ["", "a\nCode: 123 456", "x”. Code: “1", "a\u{202e}b", &"n".repeat(41)] {
            assert_eq!(clean_name(bad), "Computer", "{bad:?}");
        }
    }

    #[test]
    fn the_list_holds_only_what_this_computer_wrote() {
        let (me, other) = (key(1), key(2));
        let list = with_linked(Vec::new(), linked(&other, "Study PC")).unwrap();
        let file = || seal_list(list.clone(), &me).unwrap();
        assert_eq!(open_list(file(), &me.public()), list);
        assert_eq!(open_list(file(), &other.public()), vec![]);
        let mut f = file();
        f.list.push(linked(&key(3), "Extra"));
        assert_eq!(open_list(f, &me.public()), vec![]);
        // linking again replaces the entry; the list has an end
        let again = with_linked(list.clone(), linked(&other, "New name")).unwrap();
        assert!(again.len() == 1 && again[0].name == "New name");
        let full = (10..10 + MAX_LINKED as u8).map(|n| linked(&key(n), "x")).collect::<Vec<_>>();
        assert!(with_linked(full, linked(&other, "y")).is_err());
    }

    #[test]
    fn words_of_a_command() {
        let cases: Vec<(String, Vec<String>)> = serde_json::from_str(include_str!("../testdata/split-command.json")).unwrap();
        assert!(cases.len() > 10);
        for (text, words) in cases {
            assert_eq!(split_command(&text), words, "{text:?}");
        }
        assert_eq!(shown(MarkKind::Command, "code  'my notes'").as_deref(), Ok("code \"my notes\""));
        for bad in ["", "  ", "\"\" x", "a\nb", "a \u{202e}b"] {
            assert!(shown(MarkKind::Command, bad).is_err(), "{bad:?}");
        }
        assert!(shown(MarkKind::File, "/a\u{200b}b").is_err() && shown(MarkKind::File, &"x".repeat(2001)).is_err());
    }

    #[test]
    fn the_page_has_no_way_to_the_key() {
        // secret_get and its siblings read KEYCHAIN_SERVICE with a name the page chooses; some systems join the two
        assert!(!KEY_SERVICE.starts_with(KEYCHAIN_SERVICE) && !KEY_SERVICE.ends_with(KEYCHAIN_SERVICE));
        assert!(!KEYCHAIN_SERVICE.starts_with(KEY_SERVICE) && !KEYCHAIN_SERVICE.ends_with(KEY_SERVICE));
    }
}
