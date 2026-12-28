//! Round 10 clean-room build, row 201: push tasks to a device calendar (desktop).
//!
//! * Linux: Evolution Data Server over the session D-Bus (the registry lists calendar sources; the calendar factory opens
//!   one; CreateObjects / ModifyObjects / RemoveObjects / GetObject write VEVENTs). Bus names carry a version number
//!   (Sources5, Calendar8 …), so the newest one the session bus offers is used.
//! * macOS: Calendar through Apple Events (osascript, JavaScript for Automation). The event data travels in an environment
//!   variable as JSON, never inside the script text.
//! * Windows and others: not available (the settings card says so; the ICS feed and Google / Outlook sync remain).
//!
//! Every write checks the marker first: an event without `trellis:task/<id>` is never changed or deleted
//! (native13::has_marker). Only the calendar id the person picked is written to.

use crate::native13::PushEvent;
use serde::Serialize;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CalTarget {
    pub id: String,
    pub title: String,
    pub account: String,
    pub writable: bool,
}

pub fn supported() -> bool {
    cfg!(any(target_os = "linux", target_os = "macos"))
}

fn utc_stamp() -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs()) as i64;
    let (days, rem) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    // civil-from-days (Howard Hinnant)
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{y:04}{m:02}{d:02}T{:02}{:02}{:02}Z", rem / 3600, (rem % 3600) / 60, rem % 60)
}

/* ---------------------------------------------------------------- Linux: Evolution Data Server */
#[cfg(target_os = "linux")]
mod imp {
    use super::*;
    use crate::native13::{event_uid, has_marker, vevent};
    use std::collections::HashMap;
    use zbus::{DynamicType, OwnedObjectPath, OwnedVariant};

    /// The session bus, used synchronously. zbus 6 has no blocking API, so each call is run to completion on the
    /// calling thread with `zbus::block_on`. These functions are called from synchronous commands only, never from
    /// inside a task zbus runs, which is the one place `block_on` must not be used.
    struct Connection(zbus::Connection);
    impl Connection {
        fn session() -> zbus::Result<Self> {
            zbus::block_on(zbus::Connection::session()).map(Self)
        }
        fn call_method<B>(&self, destination: Option<&str>, path: &str, interface: Option<&str>, method: &str, body: &B) -> zbus::Result<zbus::Message>
        where
            B: serde::ser::Serialize + DynamicType,
        {
            zbus::block_on(self.0.call_method(destination, path, interface, method, body))
        }
    }

    const SOURCE_IFACE: &str = "org.gnome.evolution.dataserver.Source";
    const CAL_IFACE: &str = "org.gnome.evolution.dataserver.Calendar";
    const FACTORY_IFACE: &str = "org.gnome.evolution.dataserver.CalendarFactory";
    const FACTORY_PATH: &str = "/org/gnome/evolution/dataserver/CalendarFactory";
    const SOURCES_PATH: &str = "/org/gnome/evolution/dataserver/SourceManager";
    const READ_ONLY_BACKENDS: &[&str] = &["contacts", "weather", "webcal", "birthdays", "ews-foreign"];

    fn bus() -> Result<Connection, String> {
        Connection::session().map_err(|e| format!("No desktop session bus: {e}"))
    }
    /// The newest "<prefix>N" bus name that is running or can be started.
    fn newest(c: &Connection, prefix: &str) -> Result<String, String> {
        let mut names: Vec<String> = Vec::new();
        for m in ["ListNames", "ListActivatableNames"] {
            if let Ok(r) = c.call_method(Some("org.freedesktop.DBus"), "/org/freedesktop/DBus", Some("org.freedesktop.DBus"), m, &()) {
                if let Ok(v) = r.body().deserialize::<Vec<String>>() {
                    names.extend(v);
                }
            }
        }
        names
            .into_iter()
            .filter_map(|n| n.strip_prefix(prefix).and_then(|v| v.parse::<u32>().ok()).map(|v| (v, n)))
            .max()
            .map(|(_, n)| n)
            .ok_or_else(|| "Evolution Data Server isn't available in this desktop session.".to_string())
    }
    /// A key file (Data property of a source) → section → key → value.
    fn keyfile(s: &str) -> HashMap<String, HashMap<String, String>> {
        let mut out: HashMap<String, HashMap<String, String>> = HashMap::new();
        let mut cur = String::new();
        for l in s.lines() {
            let l = l.trim();
            if l.starts_with('[') && l.ends_with(']') {
                cur = l[1..l.len() - 1].to_string();
                out.entry(cur.clone()).or_default();
            } else if let Some((k, v)) = l.split_once('=') {
                out.entry(cur.clone()).or_default().insert(k.trim().to_string(), v.trim().to_string());
            }
        }
        out
    }
    /// Each source's object path and its key file groups (group → key → value).
    type Sources = Vec<(String, HashMap<String, HashMap<String, String>>)>;
    fn sources(c: &Connection) -> Result<Sources, String> {
        let reg = newest(c, "org.gnome.evolution.dataserver.Sources")?;
        let r = c
            .call_method(
                Some(reg.as_str()),
                SOURCES_PATH,
                Some("org.freedesktop.DBus.ObjectManager"),
                "GetManagedObjects",
                &(),
            )
            .map_err(|e| e.to_string())?;
        let objs: HashMap<OwnedObjectPath, HashMap<String, HashMap<String, OwnedVariant>>> = r.body().deserialize().map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for (_, ifaces) in objs {
            let Some(src) = ifaces.get(SOURCE_IFACE) else { continue };
            let uid = src.get("UID").and_then(|v| String::try_from(v.clone()).ok()).unwrap_or_default();
            let data = src.get("Data").and_then(|v| String::try_from(v.clone()).ok()).unwrap_or_default();
            if !uid.is_empty() {
                out.push((uid, keyfile(&data)));
            }
        }
        Ok(out)
    }
    pub fn targets() -> Result<Vec<CalTarget>, String> {
        let c = bus()?;
        let all = sources(&c)?;
        let names: HashMap<String, String> = all
            .iter()
            .map(|(u, k)| (u.clone(), k.get("Data Source").and_then(|d| d.get("DisplayName")).cloned().unwrap_or_default()))
            .collect();
        let mut out = Vec::new();
        for (uid, k) in &all {
            let Some(cal) = k.get("Calendar") else { continue };
            let ds = k.get("Data Source").cloned().unwrap_or_default();
            if ds.get("Enabled").is_some_and(|v| v == "false") {
                continue;
            }
            let backend = cal.get("BackendName").cloned().unwrap_or_default();
            let writable = !READ_ONLY_BACKENDS.contains(&backend.as_str());
            let account = ds.get("Parent").and_then(|p| names.get(p)).cloned().unwrap_or_default();
            out.push(CalTarget {
                id: uid.clone(),
                title: ds.get("DisplayName").cloned().unwrap_or_else(|| uid.clone()),
                account,
                writable,
            });
        }
        out.retain(|t| t.writable); // read-only and subscribed calendars are not offered
        Ok(out)
    }
    /// Open the calendar (bus name, object path) for a source uid.
    fn open(c: &Connection, source: &str) -> Result<(String, String), String> {
        let factory = newest(c, "org.gnome.evolution.dataserver.Calendar")?;
        let r = c
            .call_method(Some(factory.as_str()), FACTORY_PATH, Some(FACTORY_IFACE), "OpenCalendar", &(source,))
            .map_err(|e| format!("Couldn't open the calendar: {e}"))?;
        let (path, name): (String, String) = r.body().deserialize().map_err(|e| e.to_string())?;
        let _ = c.call_method(Some(name.as_str()), path.as_str(), Some(CAL_IFACE), "Open", &());
        Ok((name, path))
    }
    fn get_object(c: &Connection, cal: &(String, String), uid: &str) -> Option<String> {
        c.call_method(Some(cal.0.as_str()), cal.1.as_str(), Some(CAL_IFACE), "GetObject", &(uid, ""))
            .ok()
            .and_then(|r| r.body().deserialize::<String>().ok())
    }
    pub fn find(calendar: &str, task_id: &str) -> Result<Option<String>, String> {
        let c = bus()?;
        let cal = open(&c, calendar)?;
        let uid = event_uid(task_id);
        Ok(get_object(&c, &cal, &uid).filter(|ics| has_marker(ics, task_id)).map(|_| uid))
    }
    pub fn upsert(ev: &PushEvent) -> Result<String, String> {
        let c = bus()?;
        let cal = open(&c, &ev.calendar_id)?;
        let uid = event_uid(&ev.task_id);
        let ics = vevent(ev, &utc_stamp())?;
        match get_object(&c, &cal, &uid) {
            Some(existing) => {
                if !has_marker(&existing, &ev.task_id) {
                    return Err("An event with this id exists but wasn't made by Trellis; it was left alone.".into());
                }
                let r = c.call_method(
                    Some(cal.0.as_str()),
                    cal.1.as_str(),
                    Some(CAL_IFACE),
                    "ModifyObjects",
                    &(vec![ics.clone()], "all", 0u32),
                );
                if r.is_err() {
                    c.call_method(Some(cal.0.as_str()), cal.1.as_str(), Some(CAL_IFACE), "ModifyObjects", &(vec![ics], "all"))
                        .map_err(|e| e.to_string())?;
                }
            }
            None => {
                let r = c.call_method(
                    Some(cal.0.as_str()),
                    cal.1.as_str(),
                    Some(CAL_IFACE),
                    "CreateObjects",
                    &(vec![ics.clone()], 0u32),
                );
                if r.is_err() {
                    c.call_method(Some(cal.0.as_str()), cal.1.as_str(), Some(CAL_IFACE), "CreateObjects", &(vec![ics],))
                        .map_err(|e| e.to_string())?;
                }
            }
        }
        Ok(uid)
    }
    pub fn delete(calendar: &str, event_id: &str, task_id: &str) -> Result<bool, String> {
        let c = bus()?;
        let cal = open(&c, calendar)?;
        let Some(existing) = get_object(&c, &cal, event_id) else { return Ok(false) };
        if !has_marker(&existing, task_id) {
            return Ok(false); // not ours: never deleted
        }
        let ids = vec![(event_id.to_string(), String::new())];
        let r = c.call_method(
            Some(cal.0.as_str()),
            cal.1.as_str(),
            Some(CAL_IFACE),
            "RemoveObjects",
            &(ids.clone(), "all", 0u32),
        );
        if r.is_err() {
            c.call_method(Some(cal.0.as_str()), cal.1.as_str(), Some(CAL_IFACE), "RemoveObjects", &(ids, "all"))
                .map_err(|e| e.to_string())?;
        }
        Ok(true)
    }
    pub fn access() -> Result<bool, String> {
        bus().map(|_| true)
    }
}

/* ---------------------------------------------------------------- the marker rule for the macOS script */
/// The macOS script's marker check, the same rule as `native13::has_marker`: the marker followed by the end of the text
/// or a character that cannot continue a task id, after unfolding folded lines. Plain JavaScript, prepended to the
/// script; app/test/native-contract.test.js runs it against app/test/fixtures/native-contract/calendar-marker.json.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) const MARKER_JS: &str = r#"function hasMarker(t, m) {
  t = String(t || '').replace(/\r?\n /g, '');
  for (var i = t.indexOf(m); i >= 0; i = t.indexOf(m, i + m.length)) { if (!/[A-Za-z0-9_-]/.test(t.charAt(i + m.length))) return true; }
  return false;
}"#;

/* ---------------------------------------------------------------- macOS: Calendar via Apple Events */
#[cfg(target_os = "macos")]
mod imp {
    use super::*;
    use crate::native13::marker_for;

    const SCRIPT: &str = r#"ObjC.import('Foundation');
var a = JSON.parse(ObjC.unwrap($.NSProcessInfo.processInfo.environment.objectForKey('TRELLIS_CAL_JSON')));
var C = Application('Calendar');
function cal(id) { var l = C.calendars.whose({ name: id })(); if (!l.length) throw new Error('calendar not found'); return l[0]; }
function d(s) { var p = s.split(/[-T:]/).map(Number); return new Date(p[0], p[1] - 1, p[2], p[3] || 0, p[4] || 0); }
function ours(e) { var u = ''; try { u = e.url() || ''; } catch (x) {} var n = ''; try { n = e.description() || ''; } catch (x) {} return u === a.marker || hasMarker(n, a.marker); }
function byMarker(c) { var l = c.events.whose({ url: a.marker })(); return l.length ? l[0] : null; }
function byId(c, id) { if (!id) return null; var l = c.events.whose({ uid: id })(); return l.length ? l[0] : null; }
var out;
if (a.op === 'targets') out = C.calendars().map(function (c) { return { id: c.name(), title: c.name(), account: '', writable: !!c.writable() }; });
else if (a.op === 'find') { var e0 = byMarker(cal(a.calendarId)); out = e0 ? e0.uid() : null; }
else if (a.op === 'upsert') {
  var c1 = cal(a.calendarId); var e1 = byId(c1, a.eventId) || byMarker(c1);
  var end = a.allDay ? d(a.end) : d(a.end); if (a.allDay) end = new Date(end.getTime() + 86400000);
  var props = { summary: a.title, startDate: d(a.start), endDate: end, alldayEvent: !!a.allDay, description: (a.notes ? a.notes + '\n\n' : '') + a.marker, location: a.location || '', url: a.marker };
  if (e1) { if (!ours(e1)) throw new Error('not made by Trellis'); for (var k in props) e1[k] = props[k]; out = e1.uid(); }
  else { var n1 = C.Event(props); c1.events.push(n1); out = n1.uid(); }
}
else if (a.op === 'delete') { var c2 = cal(a.calendarId); var e2 = byId(c2, a.eventId); if (e2 && ours(e2)) { C.delete(e2); out = true; } else out = false; }
JSON.stringify(out === undefined ? null : out);"#;

    fn run(arg: serde_json::Value) -> Result<serde_json::Value, String> {
        let script = format!("{MARKER_JS}\n{SCRIPT}");
        let o = std::process::Command::new("/usr/bin/osascript")
            .args(["-l", "JavaScript", "-e", &script])
            .env("TRELLIS_CAL_JSON", arg.to_string())
            .output()
            .map_err(|e| e.to_string())?;
        if !o.status.success() {
            let err = String::from_utf8_lossy(&o.stderr).to_string();
            return Err(if err.contains("-1743") {
                "Trellis isn't allowed to use Calendar: turn it on in System Settings → Privacy & Security → Automation.".into()
            } else {
                err.trim().chars().take(300).collect()
            });
        }
        serde_json::from_slice(String::from_utf8_lossy(&o.stdout).trim().as_bytes()).map_err(|e| e.to_string())
    }
    pub fn targets() -> Result<Vec<CalTarget>, String> {
        let v = run(serde_json::json!({ "op": "targets" }))?;
        let mut out: Vec<CalTarget> = v
            .as_array()
            .cloned()
            .unwrap_or_default()
            .iter()
            .filter_map(|x| {
                Some(CalTarget {
                    id: x.get("id")?.as_str()?.to_string(),
                    title: x.get("title")?.as_str()?.to_string(),
                    account: String::new(),
                    writable: x.get("writable").and_then(|w| w.as_bool()).unwrap_or(false),
                })
            })
            .collect();
        out.retain(|t| t.writable);
        Ok(out)
    }
    pub fn find(calendar: &str, task_id: &str) -> Result<Option<String>, String> {
        let m = marker_for(task_id).ok_or("bad task id")?;
        Ok(run(serde_json::json!({ "op": "find", "calendarId": calendar, "marker": m }))?
            .as_str()
            .map(str::to_string))
    }
    pub fn upsert(ev: &PushEvent) -> Result<String, String> {
        let m = marker_for(&ev.task_id).ok_or("bad task id")?;
        let _ = utc_stamp;
        let v = run(
            serde_json::json!({ "op": "upsert", "calendarId": ev.calendar_id, "eventId": ev.event_id, "title": ev.title, "notes": ev.notes, "location": ev.location, "allDay": ev.all_day, "start": ev.start, "end": ev.end, "marker": m }),
        )?;
        v.as_str().map(str::to_string).ok_or_else(|| "Calendar didn't return the event".into())
    }
    pub fn delete(calendar: &str, event_id: &str, task_id: &str) -> Result<bool, String> {
        let m = marker_for(task_id).ok_or("bad task id")?;
        Ok(
            run(serde_json::json!({ "op": "delete", "calendarId": calendar, "eventId": event_id, "marker": m }))?
                .as_bool()
                .unwrap_or(false),
        )
    }
    pub fn access() -> Result<bool, String> {
        targets().map(|_| true)
    }
}

/* ---------------------------------------------------------------- elsewhere */
#[cfg(not(any(target_os = "linux", target_os = "macos")))]
mod imp {
    use super::*;
    const NO: &str = "Pushing to a device calendar isn't available on this system; use the calendar feed or Google / Outlook sync.";
    pub fn targets() -> Result<Vec<CalTarget>, String> {
        Err(NO.into())
    }
    pub fn find(_c: &str, _t: &str) -> Result<Option<String>, String> {
        Err(NO.into())
    }
    pub fn upsert(_e: &PushEvent) -> Result<String, String> {
        let _ = utc_stamp;
        Err(NO.into())
    }
    pub fn delete(_c: &str, _e: &str, _t: &str) -> Result<bool, String> {
        Err(NO.into())
    }
    pub fn access() -> Result<bool, String> {
        Err(NO.into())
    }
}

pub use imp::{access, delete, find, targets, upsert};

#[cfg(test)]
mod tests {
    #[test]
    fn stamp_shape() {
        let s = super::utc_stamp();
        assert_eq!(s.len(), 16);
        assert!(s.ends_with('Z') && s.as_bytes()[8] == b'T');
    }

    /// The macOS script decides "is this event ours" with MARKER_JS, the same rule as native13::has_marker (the shared
    /// vectors in app/test/fixtures/native-contract/calendar-marker.json; app/test/native-contract.test.js runs the
    /// JavaScript against them). This compiles on every platform, so the check runs on the Linux CI runner too.
    #[test]
    fn macos_script_uses_the_bounded_marker_rule() {
        let src = include_str!("devcal.rs");
        assert!(src.contains("return u === a.marker || hasMarker(n, a.marker); }"), "ours() uses hasMarker");
        assert!(!src.contains(concat!("n.indexOf(a.marker) ", ">= 0")), "no unbounded substring test");
        assert!(super::MARKER_JS.starts_with("function hasMarker(t, m) {"));
    }
}
