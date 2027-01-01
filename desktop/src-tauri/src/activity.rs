//! Check-ins for work outside Trellis (off by default): notices that an e-mail was answered, a document worked on or a call
//! held, and tells the main window, which asks which task that was (app/js/review/checkin-desktop.js).
//!
//! Every two seconds it reads the title of the window in front (front_window.rs). Only titles that `classify` knows as one
//! of the kinds the person allowed go any further; every other title is dropped here and never reaches the web page. Nothing
//! is written to disk or a log, no text inside any window is read, and a title is let go here once the page has it. Private browser windows are never looked at.
//! The first time a kind is asked for, a system dialog asks the person: page code alone cannot switch this on. Loading the
//! page stops it, and the page starts it again while the option is on.
//!
//! An answer being sent cannot be seen from outside: a reply window that was open and went away counts as answered, and mail
//! read in a browser counts as time spent on it, which is what the question then says.
//! Loaded by lib.rs (`mod activity`); its commands are listed there as `activity::…`. Event: `trellis://activity` {kind, title,
//! reply, mins}. Tests: below; app/test/checkin-desktop.smoke.js (the page's side).

use super::*;
use crate::front_window::{self, Front};

/// The kinds of work the person can allow.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Kind {
    Mail,
    Docs,
    Calls,
}

impl Kind {
    fn parse(s: &str) -> Option<Self> {
        match s {
            "mail" => Some(Self::Mail),
            "docs" => Some(Self::Docs),
            "calls" => Some(Self::Calls),
            _ => None,
        }
    }
    fn name(self) -> &'static str {
        match self {
            Self::Mail => "mail",
            Self::Docs => "docs",
            Self::Calls => "calls",
        }
    }
    fn words(self) -> &'static str {
        match self {
            Self::Mail => "e-mail",
            Self::Docs => "documents",
            Self::Calls => "calls",
        }
    }
}

/// A piece of work seen in a window title.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Item {
    kind: Kind,
    title: String,
    /// A reply being written.
    reply: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub(crate) struct Done {
    kind: Kind,
    title: String,
    reply: bool,
    mins: u64,
}

const BROWSERS: &[&str] = &[
    "chrome",
    "chromium",
    "msedge",
    "microsoft edge",
    "firefox",
    "safari",
    "brave",
    "vivaldi",
    "opera",
    "arc",
    "librewolf",
];
const MAILERS: &[&str] = &[
    "outlook",
    "olk",
    "thunderbird",
    "betterbird",
    "mail",
    "apple mail",
    "evolution",
    "geary",
    "kmail",
    "mailspring",
    "mailclient",
    "em client",
];
const PRIVATE: &[&str] = &["incognito", "inprivate", "private brows", "private window"];
const REPLY: &[&str] = &["re", "aw", "antw", "sv", "vs", "rv", "tr", "odp", "ynt", "ref", "回复", "答复", "返信"];
const FOLDERS: &[&str] = &[
    "inbox",
    "sent",
    "sent mail",
    "sent items",
    "drafts",
    "draft",
    "spam",
    "junk",
    "junk email",
    "trash",
    "deleted items",
    "archive",
    "all mail",
    "starred",
    "snoozed",
    "important",
    "outbox",
    "search results",
    "mail",
    "calendar",
    "posteingang",
    "boîte de réception",
    "recibidos",
    "posta in arrivo",
];
const MAX_TITLE: usize = 200;

/// Control and direction characters out, at most MAX_TITLE characters.
fn clean(s: &str) -> String {
    let s: String = s
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' | '\u{feff}'))
        .take(MAX_TITLE)
        .collect();
    s.trim().to_string()
}

/// `title` without the last of `ends` it ends with, whatever the case; None when it ends with none of them.
fn without_end<'a>(title: &'a str, ends: &[&str]) -> Option<&'a str> {
    ends.iter().find_map(|e| {
        let at = title.len().checked_sub(e.len())?;
        let (head, tail) = (title.get(..at)?, title.get(at..)?);
        tail.eq_ignore_ascii_case(e)
            .then(|| head.trim_end_matches([' ', '-', '–', '—', '|', '·']).trim())
    })
}

/// "Re: Invoice" → (true, "Invoice"), with any number of prefixes and "Write:" before them.
fn reply_of(subject: &str) -> (bool, String) {
    let (mut s, mut reply) = (subject.trim(), false);
    while let Some((head, rest)) = s.split_once([':', '：']) {
        let h = head.trim().to_lowercase();
        let h = h.split('[').next().unwrap_or("").trim();
        if REPLY.contains(&h) {
            reply = true;
        } else if !matches!(h, "write" | "compose" | "fw" | "fwd" | "wg") {
            break;
        }
        s = rest.trim();
    }
    (reply, s.to_string())
}

/// The mail in a mail window's title (the program's own name already taken off). None for a folder or an empty subject.
fn mail(subject: &str) -> Option<Item> {
    let (reply, title) = reply_of(subject);
    let bare = title
        .split_once(" (")
        .filter(|(_, n)| n.trim_end_matches(')').chars().all(|c| c.is_ascii_digit()))
        .map_or(title.as_str(), |(h, _)| h);
    (!title.is_empty() && !FOLDERS.contains(&bare.to_lowercase().as_str())).then_some(Item {
        kind: Kind::Mail,
        title,
        reply,
    })
}

/// What a browser tab's title says, the browser's name already taken off.
fn in_browser(page: &str) -> Option<Item> {
    if let Some(rest) = without_end(page, &[" gmail", " proton mail", " fastmail"]) {
        // "Subject - me@example.org - Gmail": the address goes
        let (subject, address) = rest.rsplit_once([' ']).unwrap_or((rest, ""));
        let subject = if address.contains('@') {
            subject.trim_end_matches([' ', '-', '–', '|'])
        } else {
            rest
        };
        return mail(subject);
    }
    if let Some(t) = without_end(page, &[" google docs", " google sheets", " google slides"]) {
        return doc(t);
    }
    let call = page
        .strip_prefix("Meet - ")
        .or_else(|| page.strip_prefix("Meet – "))
        .or_else(|| without_end(page, &["| microsoft teams"]).filter(|t| t.to_lowercase().starts_with("meeting")));
    call.map(|t| Item {
        kind: Kind::Calls,
        title: t.trim().to_string(),
        reply: false,
    })
}

fn doc(t: &str) -> Option<Item> {
    let t = t.trim_end_matches(" - Saved").trim_start_matches(['*', '●', ' ']).trim();
    (!t.is_empty()).then(|| Item {
        kind: Kind::Docs,
        title: t.to_string(),
        reply: false,
    })
}

/// The work a window shows, or None when it is not one of the kinds Trellis knows (then nothing is kept of it).
pub(crate) fn classify(w: &Front) -> Option<Item> {
    let app = w.app.to_lowercase();
    let app = app
        .trim_end_matches(".exe")
        .trim_start_matches("google-")
        .trim_start_matches("google ")
        .trim_end_matches("-browser")
        .trim_end_matches(" browser")
        .trim_end_matches("-stable");
    let title = clean(&w.title);
    let low = title.to_lowercase();
    if PRIVATE.iter().any(|p| low.contains(p)) {
        return None;
    }
    let found = if BROWSERS.contains(&app) {
        let page = without_end(
            &title,
            &[
                "google chrome",
                "chromium",
                "microsoft edge",
                "mozilla firefox",
                "firefox",
                "brave",
                "vivaldi",
                "opera",
                "librewolf",
            ],
        )
        .unwrap_or(&title);
        in_browser(page)
    } else if MAILERS.iter().any(|m| app == *m || app.ends_with(&format!(".{m}"))) {
        let subject = without_end(
            &title,
            &[
                "message (html)",
                "message (plain text)",
                "message (rich text)",
                "mozilla thunderbird",
                "thunderbird",
                "betterbird",
                "outlook",
                "evolution",
                "kmail",
                "geary",
                "mailspring",
            ],
        );
        // the main window of a mail program names the folder and the account
        mail(subject.unwrap_or(&title)).filter(|i| i.reply || !i.title.contains('@'))
    } else if let Some(t) = without_end(
        &title,
        &[
            "- word",
            "- excel",
            "- powerpoint",
            "libreoffice writer",
            "libreoffice calc",
            "libreoffice impress",
            ".pages",
            ".numbers",
            ".key",
        ],
    ) {
        doc(t)
    } else if (app.contains("zoom") && (low.starts_with("zoom meeting") || low.starts_with("zoom webinar")))
        || (app.contains("teams") && low.starts_with("meeting"))
    {
        Some(Item {
            kind: Kind::Calls,
            title: without_end(&title, &["| microsoft teams"]).unwrap_or(&title).to_string(),
            reply: false,
        })
    } else {
        None
    };
    found.filter(|i| !i.title.is_empty())
}

/// Turns what is in front, looked at again and again, into finished pieces of work.
#[derive(Default)]
pub(crate) struct Tracker {
    now: Option<(Item, u64, u64)>, // the work, seconds spent on it, when it was last in front
    last: u64,
}

impl Tracker {
    /// How long something must have been in front to count, and how long it may be out of sight before it counts as over.
    fn limits(i: &Item) -> (u64, u64) {
        match i.kind {
            Kind::Mail if i.reply => (5, 20),
            Kind::Mail => (30, 20),
            Kind::Docs => (300, 180),
            Kind::Calls => (180, 60),
        }
    }

    /// Look at second `t`, with `item` in front → the piece of work that is over now, if any.
    pub(crate) fn step(&mut self, t: u64, item: Option<Item>) -> Option<Done> {
        let gap = t.saturating_sub(self.last);
        self.last = t;
        let spent = if gap > 10 { 0 } else { gap }; // the computer slept: that time was not work
        match (&mut self.now, item) {
            (Some((cur, secs, seen)), Some(i)) if *cur == i => {
                *secs += spent;
                *seen = t;
                None
            }
            (Some((cur, _, seen)), None) if t.saturating_sub(*seen) < Self::limits(cur).1 => None,
            (None, None) => None,
            (_, next) => {
                let done = self.now.take().filter(|(i, secs, _)| *secs >= Self::limits(i).0);
                self.now = next.map(|i| (i, 0, t));
                done.map(|(i, secs, _)| Done {
                    kind: i.kind,
                    title: i.title,
                    reply: i.reply,
                    mins: secs.div_ceil(60),
                })
            }
        }
    }
}

/// The running watcher's stop flag; None while nothing is watched.
static STOP: Mutex<Option<Arc<AtomicBool>>> = Mutex::new(None);

/// Stop watching. Also called when the main window loads a page.
pub(crate) fn stop() {
    let running = STOP.locked().take();
    if let Some(s) = running {
        s.store(true, Ordering::Relaxed);
    }
}

fn watch(app: AppHandle, kinds: Vec<Kind>) {
    stop();
    let halt = Arc::new(AtomicBool::new(false));
    *STOP.locked() = Some(halt.clone());
    std::thread::spawn(move || {
        let (start, mut tracker) = (Instant::now(), Tracker::default());
        while !halt.load(Ordering::Relaxed) {
            let item = front_window::front().and_then(|w| classify(&w)).filter(|i| kinds.contains(&i.kind));
            if let Some(done) = tracker.step(start.elapsed().as_secs(), item) {
                let _ = app.emit_to("main", "trellis://activity", &done);
            }
            std::thread::sleep(Duration::from_secs(2));
        }
    });
}

/// Whether this computer lets Trellis see window titles: "ok", "permission", "wayland" or "none".
#[tauri::command]
pub(crate) fn activity_support() -> &'static str {
    front_window::support()
}

/// Watch for these kinds ("mail", "docs", "calls"). Kinds the person has not allowed yet are asked for in a system dialog;
/// a No answers Err("denied"). → support()
#[tauri::command]
pub(crate) async fn activity_start(app: AppHandle, kinds: Vec<String>) -> Result<&'static str, String> {
    let kinds: Vec<Kind> = [Kind::Mail, Kind::Docs, Kind::Calls]
        .into_iter()
        .filter(|k| kinds.iter().any(|s| Kind::parse(s) == Some(*k)))
        .collect();
    if kinds.is_empty() {
        stop();
        return Ok(front_window::support());
    }
    let allowed = app.state::<AppState>().config.locked().activity_kinds.clone().unwrap_or_default();
    let new: Vec<Kind> = kinds.iter().copied().filter(|k| !allowed.iter().any(|a| a == k.name())).collect();
    if !new.is_empty() {
        let words = new.iter().map(|k| k.words()).collect::<Vec<_>>().join(", ");
        let msg = format!("Let Trellis read the titles of your windows for {words}?\n\nIt uses them to ask which task you were working on. Titles of other windows are ignored, and nothing inside a window is read. The titles stay on this computer and are forgotten as soon as you answer.");
        let a = app.clone();
        let ok = tauri::async_runtime::spawn_blocking(move || {
            use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
            a.dialog()
                .message(msg)
                .title("Trellis check-ins")
                .buttons(MessageDialogButtons::YesNo)
                .blocking_show()
        })
        .await
        .map_err(|e| e.to_string())?;
        if !ok {
            return Err("denied".into());
        }
        let cfg = {
            let state = app.state::<AppState>();
            let mut c = state.config.locked();
            let mut all = allowed;
            all.extend(new.iter().map(|k| k.name().to_string()));
            c.activity_kinds = Some(all);
            c.clone()
        };
        save_json(&app, "desktop.json", &cfg)?;
    }
    front_window::ask_permission();
    watch(app, kinds);
    Ok(front_window::support())
}

/// Stop watching and forget what was allowed, so that switching it on again asks again.
#[tauri::command]
pub(crate) fn activity_stop(app: AppHandle, state: tauri::State<'_, AppState>) -> Result<(), String> {
    stop();
    let cfg = {
        let mut c = state.config.locked();
        if c.activity_kinds.take().is_none() {
            return Ok(());
        }
        c.clone()
    };
    save_json(&app, "desktop.json", &cfg)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn see(app: &str, title: &str) -> Option<(Kind, String, bool)> {
        classify(&Front {
            app: app.into(),
            title: title.into(),
        })
        .map(|i| (i.kind, i.title, i.reply))
    }
    fn is(k: Kind, t: &str, reply: bool) -> Option<(Kind, String, bool)> {
        Some((k, t.to_string(), reply))
    }

    #[test]
    fn knows_replies_in_mail_programs() {
        assert_eq!(see("OUTLOOK.EXE", "RE: Invoice 12 - Message (HTML) "), is(Kind::Mail, "Invoice 12", true));
        assert_eq!(see("thunderbird", "Write: Re: Invoice 12 - Thunderbird"), is(Kind::Mail, "Invoice 12", true));
        assert_eq!(see("Mail", "Re: Re: Lunch: where?"), is(Kind::Mail, "Lunch: where?", true));
        assert_eq!(see("org.gnome.Evolution", "AW: Angebot"), is(Kind::Mail, "Angebot", true));
        assert_eq!(
            see("thunderbird", "Re: a@b.example bounced - Mozilla Thunderbird"),
            is(Kind::Mail, "a@b.example bounced", true)
        );
        for folder in ["Inbox - me@example.org - Outlook", "Inbox", "Drafts (3)", ""] {
            assert_eq!(see("outlook.exe", folder), None, "{folder}");
        }
    }

    #[test]
    fn knows_work_in_a_browser_and_drops_the_rest() {
        assert_eq!(
            see("chrome.exe", "Invoice 12 - me@example.org - Gmail - Google Chrome"),
            is(Kind::Mail, "Invoice 12", false)
        );
        assert_eq!(see("Google-chrome", "Inbox (3) - me@example.org - Gmail - Google Chrome"), None);
        assert_eq!(see("firefox", "Plan 2027 - Google Docs — Mozilla Firefox"), is(Kind::Docs, "Plan 2027", false));
        assert_eq!(see("msedge.exe", "Meet - Weekly - Microsoft Edge"), is(Kind::Calls, "Weekly", false));
        assert_eq!(see("WINWORD.EXE", "Report.docx - Word"), is(Kind::Docs, "Report.docx", false));
        assert_eq!(see("Zoom.exe", "Zoom Meeting"), is(Kind::Calls, "Zoom Meeting", false));
        for (app, title) in [
            ("chrome.exe", "My bank - Accounts - Google Chrome"),
            ("firefox", "How to treat a rash — Mozilla Firefox"),
            ("chrome.exe", "Invoice 12 - me@example.org - Gmail - Google Chrome (Incognito)"),
            ("firefox", "Plan - Google Docs — Mozilla Firefox Private Browsing"),
            ("keepassxc", "Re: passwords"),
            ("Signal", "Ana"),
            ("code", "secrets.rs - project"),
        ] {
            assert_eq!(see(app, title), None, "{app}: {title}");
        }
    }

    #[test]
    fn hostile_titles_are_cleaned_and_never_panic() {
        assert_eq!(see("Mail", "Re: a\u{202e}b\u{0}c\n"), is(Kind::Mail, "abc", true));
        assert_eq!(
            see("Mail", &format!("Re: {}", "é".repeat(5000))).map(|i| i.1.chars().count()),
            Some(MAX_TITLE - 4)
        );
        for app in ["chrome", "outlook", "zoom", "teams", "", "é"] {
            for t in [
                "",
                ":",
                "：",
                "Re:",
                "(",
                " (",
                "é",
                " gmail",
                "- Gmail",
                "é Gmail",
                "Meet - ",
                "| Microsoft Teams",
                " - Word",
                "Re[2]: x",
                "\u{1f600}".repeat(300).as_str(),
            ] {
                let _ = see(app, t);
            }
        }
    }

    fn item(kind: Kind, title: &str, reply: bool) -> Option<Item> {
        Some(Item {
            kind,
            title: title.into(),
            reply,
        })
    }

    #[test]
    fn an_answered_mail_is_told_once_when_its_window_is_gone() {
        let (mut t, re) = (Tracker::default(), item(Kind::Mail, "Invoice", true));
        let mut told = vec![];
        for s in (0..40).step_by(2) {
            told.extend(t.step(s, re.clone()));
        }
        assert!(told.is_empty(), "nothing while it is being written");
        for s in (40..90).step_by(2) {
            told.extend(t.step(s, None));
        }
        assert_eq!(
            told,
            vec![Done {
                kind: Kind::Mail,
                title: "Invoice".into(),
                reply: true,
                mins: 1
            }]
        );
    }

    #[test]
    fn a_glance_or_a_sleeping_computer_is_no_work() {
        let mut t = Tracker::default();
        assert_eq!(t.step(0, item(Kind::Mail, "Seen", false)), None);
        assert_eq!(t.step(4, item(Kind::Mail, "Seen", false)), None);
        assert_eq!(t.step(6, item(Kind::Docs, "Plan", false)), None, "four seconds on a mail is a glance");
        assert_eq!(t.step(5000, item(Kind::Docs, "Plan", false)), None);
        assert_eq!(t.step(5002, item(Kind::Mail, "Next", true)), None, "the hours asleep do not count");
    }

    #[test]
    fn looking_something_up_does_not_end_the_work() {
        let (mut t, doc) = (Tracker::default(), item(Kind::Docs, "Plan", false));
        let mut told = vec![];
        for s in (0..700).step_by(2) {
            told.extend(t.step(s, if (300..360).contains(&s) { None } else { doc.clone() }));
        }
        assert!(told.is_empty());
        for s in (700..900).step_by(2) {
            told.extend(t.step(s, None));
        }
        assert_eq!(told.len(), 1);
        assert_eq!(told[0].mins, 11);
    }

    /// With an X server and a window in front (CHECKINS_X11=<its title>), the real reader finds it.
    #[test]
    #[cfg(target_os = "linux")]
    fn reads_the_front_window() {
        if let Ok(want) = std::env::var("CHECKINS_X11") {
            assert_eq!(front_window::front().map(|w| w.title), Some(want));
        }
    }
}
