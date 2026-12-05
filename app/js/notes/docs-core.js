/* Trellis docs and sharing wave (prefix dx): shared helpers for js/docs-*.js. Behaviour of the gaps comes from the auditors'
 * clean-room specs (docs/benchmarks/FULL-AFFINE.md, FULL-ANYTYPE.md, FULL-PLANE.md); no code of AFFiNE, Anytype or Plane
 * was read or copied.
 *
 * DocsCore (global, also `DX`): IT(key, fallback, vars) (strings "dx.<key>", locales/*.json), esc, $1 / $all, page(id) /
 * pageNow() (the page open in the main view), device() → {id, name}, server() → {base, token} | null (the user's Trellis
 * Sync server, js/sync/live-push.js), deliver(filename, data, type) (download; tests read DX.saved and set DX.test.noDownload),
 * copy(text, message), dl(key) / sl(key, value) (per-device localStorage JSON), events: emit(name, detail) dispatches a
 * DOM CustomEvent "trellis:<name>" on document (see CONTRACT.md "Docs and sharing wave"). */
"use strict";
const DocsCore = (() => {
  if (!globalThis.document) return {};
  /* English fallback when a key is not in the catalogue yet: {var} and {n, plural, one {…} other {…}} (# = the number) */
  const fill = (s, v) => String(s).replace(/\{(\w+), plural, one \{([^{}]*)\} other \{([^{}]*)\}\}/g, (m, n, one, other) => { const x = v && n in v ? Number(v[n]) : NaN; return (x === 1 ? one : other).replace(/#/g, String(v && n in v ? v[n] : "")); }).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m));
  const IT = (k, fb, v) => { let r = null; try { r = L("dx." + k, v); } catch (e) { r = null; } return r && r !== "dx." + k ? r : fill(fb, v); };
  const $1 = $; // core.js
  const $all = $$;
  const AFPx = () => window.AFP || null;
  const page = id => { const A = AFPx(); return A && A.get && id ? A.get(id) : null; };
  const pageIdNow = () => { const m = /^page-(.+)$/.exec(String(S.route || "")); return m ? m[1] : null; };
  const pageNow = () => page(pageIdNow());
  const titleOf = p => (AFPx() && AFPx().titleOf ? AFPx().titleOf(p) : (p && p.title) || IT("untitled", "Untitled"));
  /** This device's id and name (device meta; the default device name when none is set). @returns {{id: string, name: string}} */
  function device() {
    let id = "browser", name = "";
    try { id = TrellisStorage.deviceId(); name = TrellisStorage.meta.get("deviceName", "") || ""; } catch (e) { /* no storage */ }
    if (!name) { try { name = defaultDeviceName(); } catch (e) { name = ""; } }
    return { id: String(id || "browser"), name: String(name || IT("thisDevice", "This device")) };
  }
  /** The sync server the docs features talk to ({url, token}), or null in the sandbox or with none set up (asked of js/platform W10D only once one is configured). @returns {Promise<object|null>} */
  async function server() {
    if (window.W5B_SANDBOX) return null;
    /* nothing set up: answer without asking W10D, whose 5-second cache would otherwise hold "no server" for a server the user
       (or a test) configures right after start-up and delay its first large-file upload */
    try { const M = TrellisStorage.meta, c = M.get("w5dServer", {}) || {}; if (!(c.url && c.token) && !/selfhosted/.test((M.get("sync", {}) || {}).provider || "")) return null; } catch (e) { return null; }
    try { return window.W10D && W10D.server ? await W10D.server() : null; } catch (e) { return null; }
  }
  const D = { saved: [], test: {} };
  /** Save a file the docs features export (D.saved keeps text or bytes for the tests; D.test.noDownload skips the download) through core.js saveDownload, toasting saved or not saved. @param {string} filename @param {string|Uint8Array} data @param {string} type */
  function deliver(filename, data, type) {
    D.saved.push({ filename, type, text: typeof data === "string" ? data : null, bytes: typeof data === "string" ? null : data });
    if (D.test.noDownload) return;
    saveDownload(filename, data, type).then(ok => toast(ok ? IT("saved", "Saved {name}", { name: filename }) : IT("notSaved", "The file wasn't saved.")));
  }
  /** Copy text to the clipboard (the async API, else a hidden text area) and toast msg; D.copied keeps it for the tests. */
  function copy(text, msg) {
    D.copied = String(text);
    const done = () => { if (msg) toast(msg); };
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(D.copied).then(done, () => { fallbackCopy(D.copied); done(); }); return; } } catch (e) { /* fall back */ }
    fallbackCopy(D.copied); done();
  }
  /** Copy text with a hidden text area and execCommand, then give the focus back. */
  function fallbackCopy(t) { const back = document.activeElement; try { const ta = document.createElement("textarea"); ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); } catch (e) { /* nothing */ } try { if (back && back.focus) back.focus({ preventScroll: true }); } catch (e) { /* gone */ } }
  const dl = lsGetJSON; // core.js
  const sl = lsSetJSON; // core.js (null removes the key)
  const emit = (name, detail) => { try { document.dispatchEvent(new CustomEvent("trellis:" + name, { detail })); } catch (e) { /* old browser */ } };
  const safeName = s => String(s || "Untitled").replace(/[\\/:*?"<>|#]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Untitled";
  /** A timestamp as a short local date and time ("Nov 28, 09:15"). */
  const fmtWhenTs = ts => { try { return new Date(ts).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }); } catch (e) { return String(ts); } };
  const ago = ts => { try { return fmtAgo(ts); } catch (e) { return fmtWhenTs(ts); } };
  /** Base64 of bytes (chunked), and a data URL of a Blob. */
  const b64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const blobURL = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
  /** Shrink an image Blob to at most `max` px on its longer side (JPEG / PNG data URL). */
  function shrinkImage(blob, max = 1280, type = "image/jpeg", q = 0.82) {
    return new Promise((res, rej) => {
      const u = URL.createObjectURL(blob); const im = new Image();
      im.onload = () => { try { const k = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k)); const g = c.getContext("2d"); if (type === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); } g.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL(type, q)); } catch (e) { URL.revokeObjectURL(u); rej(e); } };
      im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("image")); }; im.src = u;
    });
  }
  return Object.assign(D, { IT, esc, $1, $all, page, pageIdNow, pageNow, titleOf, device, server, deliver, copy, dl, sl, emit, safeName, fmtWhenTs, ago, b64, blobURL, shrinkImage, AFP: AFPx });
})();
const DX = DocsCore;
