//! The window the person is working in: its program's name and its title, read from the system (Windows, macOS, X11). The only
//! module of the app with `unsafe` blocks; it keeps nothing and sends nothing. What may be looked at, and what becomes of it,
//! is decided in activity.rs, the only caller. Loaded by lib.rs (`mod front_window`).
//! Tests: `reads_the_front_window` in activity.rs (Linux, needs an X server); CI compiles it on Windows and macOS.

/// The window in front: the program (file, class or owner name) and the window's title.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Front {
    pub app: String,
    pub title: String,
}

/// Whether titles can be read here: "ok", "permission" (macOS: Screen Recording is not allowed yet), "wayland" (the system
/// shows no program another program's windows) or "none".
pub(crate) fn support() -> &'static str {
    imp::support()
}

/// Ask the system for the permission it needs, where it needs one (macOS shows its own dialog once).
pub(crate) fn ask_permission() {
    imp::ask_permission();
}

/// The window in front, or None when there is none or it cannot be read.
pub(crate) fn front() -> Option<Front> {
    imp::front()
}

#[cfg(target_os = "windows")]
mod imp {
    use super::Front;
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION};
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId};

    pub fn support() -> &'static str {
        "ok"
    }
    pub fn ask_permission() {}

    pub fn front() -> Option<Front> {
        let mut text = [0u16; 512];
        let mut pid = 0u32;
        // SAFETY: GetForegroundWindow has no preconditions and may return null, which is checked; the other two calls take
        // that handle (a stale one makes them fail, not misbehave), a buffer with its true length, and a valid pointer.
        let n = unsafe {
            let w = GetForegroundWindow();
            if w.is_null() {
                return None;
            }
            GetWindowThreadProcessId(w, &raw mut pid);
            GetWindowTextW(w, text.as_mut_ptr(), text.len() as i32)
        };
        let title = String::from_utf16_lossy(&text[..usize::try_from(n).ok()?.min(text.len())]);
        Some(Front { app: program(pid)?, title })
    }

    /// The program file's name of process `pid`.
    fn program(pid: u32) -> Option<String> {
        let mut path = [0u16; 1024];
        let mut len = path.len() as u32;
        // SAFETY: the handle is checked for null and closed once; `len` holds the buffer's true length.
        let ok = unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if h.is_null() {
                return None;
            }
            let ok = QueryFullProcessImageNameW(h, 0, path.as_mut_ptr(), &raw mut len);
            CloseHandle(h);
            ok
        };
        if ok == 0 {
            return None;
        }
        let path = String::from_utf16_lossy(&path[..(len as usize).min(path.len())]);
        path.rsplit('\\').next().map(str::to_string)
    }
}

#[cfg(target_os = "macos")]
mod imp {
    use super::Front;
    use objc2_core_foundation::{CFDictionary, CFNumber, CFRetained, CFString, CFType};
    use objc2_core_graphics::{
        kCGNullWindowID, kCGWindowLayer, kCGWindowName, kCGWindowOwnerName, CGPreflightScreenCaptureAccess, CGRequestScreenCaptureAccess,
        CGWindowListCopyWindowInfo, CGWindowListOption,
    };

    pub fn support() -> &'static str {
        if CGPreflightScreenCaptureAccess() {
            "ok"
        } else {
            "permission"
        }
    }
    pub fn ask_permission() {
        if !CGPreflightScreenCaptureAccess() {
            CGRequestScreenCaptureAccess();
        }
    }

    /// The list is ordered front to back; layer 0 holds the ordinary windows, so the first of them is the one in front.
    pub fn front() -> Option<Front> {
        let all = CGWindowListCopyWindowInfo(
            CGWindowListOption::OptionOnScreenOnly | CGWindowListOption::ExcludeDesktopElements,
            kCGNullWindowID,
        )?;
        // SAFETY: the system documents the result as an array of dictionaries with string keys; each value's type is checked.
        let all = unsafe { CFRetained::cast_unchecked::<objc2_core_foundation::CFArray<CFDictionary<CFString, CFType>>>(all) };
        // SAFETY: these are constant strings exported by the system.
        let (layer, name, owner) = unsafe { (kCGWindowLayer, kCGWindowName, kCGWindowOwnerName) };
        let text = |w: &CFDictionary<CFString, CFType>, k: &CFString| w.get(k).and_then(|v| v.downcast::<CFString>().ok()).map(|s| s.to_string());
        let w = all
            .iter()
            .find(|w| w.get(layer).and_then(|v| v.downcast::<CFNumber>().ok()).and_then(|n| n.as_i64()) == Some(0))?;
        Some(Front {
            app: text(&w, owner)?,
            title: text(&w, name).unwrap_or_default(),
        })
    }
}

#[cfg(all(unix, not(target_os = "macos"), not(target_os = "android"), not(target_os = "ios")))]
mod imp {
    use super::Front;
    use x11rb::connection::Connection;
    use x11rb::protocol::xproto::{AtomEnum, ConnectionExt};

    pub fn support() -> &'static str {
        if std::env::var_os("WAYLAND_DISPLAY").is_some() {
            "wayland"
        } else if x11rb::connect(None).is_ok() {
            "ok"
        } else {
            "none"
        }
    }
    pub fn ask_permission() {}

    pub fn front() -> Option<Front> {
        let (c, screen) = x11rb::connect(None).ok()?;
        let root = c.setup().roots.get(screen)?.root;
        let atom = |n: &str| c.intern_atom(true, n.as_bytes()).ok()?.reply().ok().map(|r| r.atom);
        let read = |w, a, t: u32| c.get_property(false, w, a, t, 0, 512).ok()?.reply().ok();
        let active = read(root, atom("_NET_ACTIVE_WINDOW")?, AtomEnum::WINDOW.into())?
            .value32()?
            .next()
            .filter(|w| *w != 0)?;
        let title = atom("_NET_WM_NAME")
            .and_then(|a| read(active, a, atom("UTF8_STRING")?))
            .filter(|r| !r.value.is_empty())
            .or_else(|| read(active, AtomEnum::WM_NAME.into(), AtomEnum::ANY.into()))?;
        // WM_CLASS holds two names, each ended by a zero; the second is the program's
        let class = read(active, AtomEnum::WM_CLASS.into(), AtomEnum::STRING.into())?;
        let app = class.value.split(|b| *b == 0).rfind(|s| !s.is_empty())?;
        Some(Front {
            app: String::from_utf8_lossy(app).into_owned(),
            title: String::from_utf8_lossy(&title.value).into_owned(),
        })
    }
}
