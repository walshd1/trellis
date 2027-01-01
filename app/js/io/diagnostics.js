/* Opt-in diagnostic report for beta testers, built only when asked, shown for review and never sent. Diagnostics (prefix
 * dgr, strings dgr.*, package k-a11y): Trellis has no analytics, so this report is built only when the user asks
 * (Settings → About → Copy diagnostic report or Save as file), is shown in full for review, and leaves the device only by
 * the user's own Copy or Save as file.
 *
 * What it holds: app version and build, platform and browser, the Lazy groups and Features switches, settings reduced to
 * code-defined names with booleans, numbers and short keyword values (free text, lists and maps become a count), the sync
 * provider type and its last status and error codes, storage counts and sizes, the device count when known, and the
 * recent errors kept in memory by js/io/recovery-snapshots.js (recoverySnapshots.errors()).
 * What it never holds: task titles, notes, project / area / tag / context / people names, email addresses, URLs or server
 * addresses, tokens, keys or passphrases. Three layers: only safe value shapes are copied, every line goes through the
 * secret redaction (js/security/redaction.js Redaction.redact), and a last pass removes any library name, title or note
 * line, email address and URL that still appears (scrub). Loaded on first use (lzJS("io/diagnostics"), js/sync/sync-settings.js
 * ACT px-diag). ACT: dgr-copy, dgr-save. Tests: test/diagnostics.smoke.js. */
"use strict";
const Diagnostics = (function () {
  const IT = LXP("dgr.");
  const MAX_ERR = 20;
  /* settings whose name says they may hold personal text or a secret: never copied, whatever the value looks like */
  const SECRET_WORDS = new Set("name names title titles email emails mail token tokens secret secrets pass passphrase password key keys apikey auth cred creds credential credentials url urls uri host hosts server servers addr address phone note notes text desc description sig signature cookie session user users people person persons owner account accounts path folder vault ical feed feeds webhook webhooks domain css html template templates".split(" "));
  /** Does settings name k (camelCase or snake_case) contain a word that says it may hold personal text or a secret? */
  const SECRETY = { test: k => String(k).split(/(?=[A-Z])|[_-]/).some(w => SECRET_WORDS.has(w.toLowerCase())) };
  const KEYWORD = /^[a-z][a-z0-9_.:+-]{0,23}$/i; // an enum-like setting value ("mindwtr", "dark", "en-US", "seq-all")

  /** A settings value as it may appear in the report: booleans, finite numbers and short keywords as they are; null for
   * unset; free text, lists and maps reduced to a shape ("[text]", "[list of n]", "[map of n]"). */
  function safeValue(k, v) {
    if (v == null) return null;
    if (typeof v === "boolean") return v;
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v === "string") return !SECRETY.test(k) && KEYWORD.test(v) && !/^(https?|wss?|file):/i.test(v) ? v : v ? "[text]" : "";
    if (Array.isArray(v)) return `[list of ${v.length}]`;
    if (typeof v === "object") return `[map of ${Object.keys(v).length}]`;
    return "[other]";
  }
  /** Every settings name (code-defined) with its safe value; secret-sounding names are listed as "[removed]". */
  function settingsPart(st) {
    const out = {};
    Object.keys(st || {}).sort().forEach(k => { if (!/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(k)) return; out[k] = SECRETY.test(k) && st[k] != null && st[k] !== "" && typeof st[k] !== "boolean" ? "[removed]" : safeValue(k, st[k]); });
    return out;
  }
  /** The texts the report must never contain: titles, names and note lines of the library, longest first. */
  function libraryTexts() {
    const set = new Set(); const add = v => { v = String(v == null ? "" : v).trim(); if (v.length >= 3) set.add(v); };
    const tasks = Object.values(S.tasks || {});
    tasks.forEach(t => { add(t.title); String(t.notes || "").split(/\n+/).forEach(add); (t.tags || []).forEach(add); (t.contexts || []).forEach(add); add(t.assignee); add(t.delegatedTo); (t.steps || []).forEach(s => add(s && s.text)); });
    Object.values(S.projects || {}).forEach(p => { add(p.name); String(p.notes || "").split(/\n+/).forEach(add); });
    Object.values(S.pages || {}).forEach(p => { add(p && p.title); });
    const st = S.settings || {};
    (st.areas || []).forEach(a => add(a && a.name)); (st.contexts || []).forEach(c => add(typeof c === "string" ? c : c && c.name));
    (st.people || []).forEach(x => { add(x && x.name); add(x && x.email); }); Object.keys(st.tagColors || {}).forEach(add);
    (st.filters || []).forEach(f => add(f && f.name)); (st.workspaces || []).forEach(w => add(w && w.name));
    // app words are not the user's: Lazy group ids, settings names and the default contexts / tags ("office", "urgent")
    const def = defaultSettings(); // js/core/core.js
    const known = new Set(Object.keys(st).concat(Lazy.list().map(g => g.id), def.contexts || [], Object.keys(def.tagColors || {})).map(x => String(x).toLowerCase()));
    return [...set].filter(x => !known.has(x.toLowerCase())).sort((a, b) => b.length - a.length);
  }
  const EMAIL = /(?<![A-Z0-9._%+-])[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
  const URL_RE = /\b(?:https?|wss?|ftp|file):\/\/[^\s"'<>)]+/gi;
  const HOSTISH = /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b|\b[a-z0-9-]{1,253}(?:\.[a-z0-9-]{1,253}){0,126}\.(?:com|net|org|io|dev|app|local|lan|home|cloud|me|co|uk|de|fr)\b(?::\d+)?/gi;
  /** The last pass over the report text: secrets (Redaction), then every library text, email address, URL and host name. */
  function scrub(text, texts) {
    let s = Redaction.redact(String(text));
    s = s.replace(URL_RE, "[url]").replace(EMAIL, "[email]").replace(HOSTISH, "[host]");
    for (const t of texts) {
      if (!s.includes(t)) continue;
      if (t.length >= 6) { s = s.split(t).join("[removed]"); continue; }
      // a short name ("home", "Sam") only as a whole word, so setting names and words that contain it stay readable
      s = s.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "gu"), "$1[removed]");
    }
    return s;
  }
  /** A byte count as KB / MB. */
  const size = n => (n == null ? "unknown" : n < 1024 * 1024 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(2) + " MB");
  /** localStorage: keys and characters in use (UTF-16, two bytes each). */
  function localSize() { let n = 0, keys = 0; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); keys++; n += (k.length + (localStorage.getItem(k) || "").length) * 2; } } catch (e) { return { keys: 0, bytes: null }; } return { keys, bytes: n }; }

  /** Build the report's sections: [[heading, [[label, value] | line]]]. → Promise (the storage estimate is asynchronous) */
  async function sections() {
    const b = window.TRELLIS_BUILD || {}; const st = S.settings || {};
    const ver = b.version || TRELLIS_VERSION;
    const tasks = Object.values(S.tasks || {}); const live = tasks.filter(t => !t.deletedAt);
    const app = [["Version", ver], ["Build", [b.commit, b.date, b.channel].filter(Boolean).join(" ") || "page"], ["Platform", window.TRELLIS_PLATFORM || "web page"], ["Browser", navigator.userAgent], ["Language", I18n.lang || navigator.language || "en"],
      ["Screen", `${window.innerWidth}×${window.innerHeight} CSS px, pixel ratio ${window.devicePixelRatio || 1}`], ["Colour scheme", `${document.documentElement.dataset.theme || "system"}${matchMedia("(prefers-color-scheme: dark)").matches ? " (system dark)" : ""}`], ["Reduced motion", matchMedia("(prefers-reduced-motion: reduce)").matches ? "on" : "off"],
      ["Storage mode", S.mode || "unknown"], ["Look and feel", st.lookFeel || "trellis"], ["Key preset", st.keyPreset || "standard"]];
    const groups = Lazy.list().map(g => `${g.id}: ${Lazy.on(g.id) ? "on" : "off"}${Lazy.loaded(g.id) ? ", loaded" : ""}`);
    const feats = Object.keys(st).filter(k => /^feat[A-Z]/.test(k)).sort().map(k => `${k}: ${st[k] === false ? "off" : "on"}`);
    const cfg = pxSyncCfg() || {};
    const enc = (SyncEnc.state && SyncEnc.state()) || {};
    const hist = (pxMeta().get("syncHistory", []) || []).slice(-5).map(x => `${new Date(x.at).toISOString()} ${x.ok ? `ok, +${x.added | 0} ~${x.updated | 0} -${x.removed | 0}` : "failed, code " + (x.code || "unknown")}`);
    const sync = [["Provider", cfg.provider || "off"], ["Automatic", cfg.auto ? "on" : "off"], ["Last sync", cfg.lastSyncAt ? new Date(cfg.lastSyncAt).toISOString() : "never"],
      ["Last error", cfg.lastError ? `code ${cfg.lastError.code || "unknown"}${cfg.lastError.status ? ", HTTP " + cfg.lastError.status : ""}` : "none"], ["Encryption", enc.on ? (enc.unlocked ? "on, unlocked" : "on, locked") : "off"], ["Live push", window.ServerFeatures && ServerFeatures.push && ServerFeatures.push.state ? String(ServerFeatures.push.state) : "off"]];
    const dl = window.DevicesUI && DevicesUI._D && Array.isArray(DevicesUI._D.list) ? DevicesUI._D.list.length : null;
    const devActive = !!(TrellisDevices.active && TrellisDevices.active());
    const devices = [["Devices on the sync server", dl == null ? "not loaded (open Settings → Sync → Devices to count them)" : String(dl)], ["This device has its own credential", devActive ? "yes" : "no"]];
    const ls = localSize(); let est = null; try { est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) { est = null; }
    const storage = [["Tasks", `${live.length} live (${live.filter(t => isDoneStatus(t)).length} done), ${tasks.length - live.length} in Trash`], ["Projects", String(Object.values(S.projects || {}).filter(p => !p.deletedAt).length)], ["Areas", String((st.areas || []).length)],
      ["Pages", String(Object.values(S.pages || {}).filter(p => p && !p.deletedAt).length)], ["Tags", String(Object.keys(st.tagColors || {}).length)], ["Attachments", String(live.reduce((n, t) => n + ((t.attachments || []).length), 0))],
      ["Local storage", `${ls.keys} keys, ${size(ls.bytes)}`], ["Browser storage estimate", est ? `${size(est.usage)} of ${size(est.quota)}` : "unknown"], ["Recovery snapshots", String(window.recoverySnapshots().length)]];
    const errs = window.recoverySnapshots.errors().slice(-MAX_ERR).map(e => `${new Date(e.at).toISOString()} ${e.msg}`);
    const set = settingsPart(st); const setLines = Object.keys(set).map(k => [k, set[k] === null ? "unset" : String(set[k])]);
    return [["App", app], ["Lazy groups", groups], ["Features", feats], ["Sync", sync.concat(hist.map(h => "  " + h))], ["Devices", devices], ["Storage", storage], ["Recent errors (this session, in memory only)", errs.length ? errs : ["none"]], ["Settings (no text, names or secrets)", setLines]];
  }
  /** The whole report as plain text, scrubbed (see the file header). → Promise<string> */
  async function report() {
    const secs = await sections(); const texts = libraryTexts();
    const lines = ["Trellis diagnostic report", "Created " + new Date().toISOString() + " on this device. Nothing was sent; review before sharing.", ""];
    secs.forEach(([h, rows]) => { lines.push("## " + h); rows.forEach(r => lines.push(Array.isArray(r) ? `${r[0]}: ${r[1]}` : String(r))); lines.push(""); });
    return scrub(lines.join("\n"), texts);
  }

  let last = "";
  /** Show the report for review in a dialog, with Copy and Save as file. → Promise */
  async function open(focus) {
    last = await report();
    openModal(`<h2>${esc(IT("title", "Diagnostic report"))}</h2><p class="sub">${esc(IT("sub", "Nothing is sent from Trellis. Read the report, then copy it or save it as a file to attach to a bug report. Task text, names, addresses and secrets are removed."))}</p>
      <label class="lbl dgr-lbl">${esc(IT("label", "Report"))}<textarea class="ctl dgr-text" readonly rows="16" spellcheck="false">${esc(last)}</textarea></label>
      <div class="row-btns"><button type="button" class="btn primary" data-act="dgr-copy">${ic("copy")}${esc(IT("copy", "Copy diagnostic report"))}</button><button type="button" class="btn" data-act="dgr-save">${ic("archive")}${esc(IT("save", "Save as file"))}</button><button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`);
    const b = document.querySelector(`#modalWrap [data-act="${focus === "save" ? "dgr-save" : "dgr-copy"}"]`); if (b) b.focus(); // the button asked for, after the report was shown
  }
  ACT["dgr-copy"] = () => { copyText(last, IT("copied", "Diagnostic report copied")); };
  ACT["dgr-save"] = () => saveDownload(`trellis-diagnostics-${new Date().toISOString().slice(0, 10)}.txt`, last, "text/plain").then(ok => { if (ok) toast(IT("saved", "Diagnostic report saved")); });
  addStyle(".dgr-text{width:100%;font-family:var(--f-mono);font-size:12px;white-space:pre;overflow:auto;resize:vertical;min-height:220px}.dgr-lbl{display:flex;flex-direction:column;gap:4px}");
  return { report, open, settingsPart, scrub, libraryTexts, text: () => last };
})();
