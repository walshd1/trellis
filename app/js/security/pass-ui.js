/* Passphrase strength meter, checks and "Generate a passphrase" for the forms that set a NEW passphrase (package l-crypto,
 * prefix pw, strings pwq.*): Settings → Sync → turn encryption on, Change sync passphrase, and the app lock's passphrase
 * (never its PIN, never a form that unlocks with an existing passphrase).
 * Lazy: the "passcheck" group (registered in js/sync/sync-settings.js with lib/common-passwords.js and lib/pass-strength.js),
 * loaded on the first keystroke in a field marked data-pw, by the pw-gen action, or by a form's submit check (PassUI.block).
 * A form marks its new-passphrase field data-pw (its repeat field data-pw2) and holds an empty <div data-pw-meter>; the meter
 * shows a bar (score 0…4), a word for it and, when the rules refuse it, why. Names the rules refuse (lib/pass-strength.js
 * "name"): workspace names, this device's name, the sync server's and WebDAV hosts and every e-mail address in settings.
 * Generate fills both fields with six random recovery-phrase words (js/security/recovery-phrase.js WORDS) and shows them.
 * API: PassUI = {ctx(), result(pw), block(pw) → Promise<"" | message>, meter(input), generate(button)}. ACT: pw-gen.
 * Tests: test/l-crypto.smoke.js. */
"use strict";
const PassUI = (() => {
  const T = (k, fb, v) => LX("pwq." + k, fb, v);
  const P = () => TrellisPassStrength;
  const host = u => { try { return new URL(String(u)).hostname; } catch (e) { return ""; } };
  /** The names a new passphrase must not contain: workspaces, this device, sync hosts (and their first label), e-mails in settings. */
  function ctx() {
    const out = new Set(); const add = v => { if (typeof v === "string" && v.trim().length >= 4) out.add(v.trim()); };
    const st = (typeof S === "object" && S && S.settings) || {}; const meta = typeof TrellisStorage === "object" ? TrellisStorage.meta : null;
    (Array.isArray(st.workspaces) ? st.workspaces : []).forEach(w => add(w && w.name));
    if (meta) { add(meta.get("deviceName", "")); [(meta.get("w5dServer", {}) || {}).url, (meta.get("webdav", {}) || {}).url].forEach(u => { const h = host(u); add(h); add(h.split(".")[0]); }); }
    const mail = /[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}/gi;
    const scan = (v, d) => { if (typeof v === "string") (v.match(mail) || []).forEach(m => { add(m); add(m.split("@")[0]); }); else if (v && typeof v === "object" && d < 3) Object.values(v).slice(0, 500).forEach(x => scan(x, d + 1)); };
    scan(st, 0);
    return { names: [...out].slice(0, 200), words: globalThis.RecoveryPhrase ? RecoveryPhrase.WORDS : null };
  }
  const result = pw => P().check(pw, ctx());
  /** Why the rules refuse a check result, in words ("" when they don't). */
  function why(r) {
    switch (r.code) {
      case "short": return T("short", "Use at least {n} characters.", { n: P().MIN });
      case "email": return T("email", "Don't use an e-mail address.");
      case "name": return T("name", "Don't use names Trellis knows (your server, devices, workspaces or e-mail).");
      case "common": return T("common", "This is one of the most common passwords.");
      case "weak": return T("weak", "This is too easy to guess. Add more words, or generate one.");
      default: return "";
    }
  }
  /** form → the passphrase Generate put in it: the meter shows the write-it-down note while that is still what it holds. */
  const genIn = new WeakMap();
  const note = () => `<span class="pw-txt pw-note">${esc(T("written", "Write it down or keep it in a password manager: it can't be recovered."))}</span>`;
  const LEVEL = ["veryWeak", "weak2", "fair", "good", "strong"], LEVEL_FB = ["Very weak", "Weak", "Fair", "Good", "Strong"];
  /** The message to show when pw may not be used as a new passphrase, else "" (loads nothing: the group is loaded). */
  const block = async pw => why(result(pw));
  /** Redraw the meter of the form that holds input (hidden while that form's PIN option is chosen). */
  function meter(input) {
    const f = input && input.form; const m = f && f.querySelector("[data-pw-meter]"); if (!m) return;
    const pin = f.querySelector('input[name="k"][value="pin"]');
    if ((pin && pin.checked) || !input.value) { m.innerHTML = ""; m.dataset.score = ""; return; }
    const r = result(input.value); const w = why(r);
    m.dataset.score = String(r.score); m.dataset.code = r.code;
    m.innerHTML = `<span class="pw-bar" aria-hidden="true"><i style="width:${(r.score + 1) * 20}%"></i></span><span class="pw-txt">${esc(T(LEVEL[r.score], LEVEL_FB[r.score]))}${w ? " · " + esc(w) : ""}</span>${genIn.get(f) === input.value ? note() : ""}`;
  }
  /** Fill the new-passphrase fields of button's form with six random words, show them, and say to write them down. */
  async function generate(btn) {
    const f = btn && btn.closest("form"); if (!f) return;
    await lzJS("security/recovery-phrase");
    const p = P().generate(RecoveryPhrase.WORDS, 6, x => result(x).ok); genIn.set(f, p); // never a phrase this page then refuses
    f.querySelectorAll("input[data-pw], input[data-pw2]").forEach(i => { i.value = p; i.type = "text"; });
    const pass = f.querySelector('input[name="k"][value="pass"]'); if (pass) pass.checked = true;
    // filled as if typed: an input event marks the form as being edited, so a redraw that is not the user's own (a lazy
    // file, a server answer) waits or keeps the values, as for typed text (js/settings/settings-page.js); without it one
    // landing just after Generate emptied both fields (l-crypto LCS-02, Firefox)
    const first = f.querySelector("input[data-pw]"); if (first) { first.focus(); first.dispatchEvent(new Event("input", { bubbles: true })); meter(first); } // meter adds the note
    else { const m = f.querySelector("[data-pw-meter]"); if (m) m.insertAdjacentHTML("beforeend", note()); }
  }
  ACT["pw-gen"] = el => { generate(el); };
  addStyle(`.pw-meter{display:flex;flex-direction:column;gap:3px;font-size:12px;min-height:0}.pw-meter:empty{display:none}
.pw-bar{display:block;height:5px;border-radius:3px;background:var(--surface-2);overflow:hidden}.pw-bar i{display:block;height:100%;background:var(--warn);transition:width .2s}
.pw-meter[data-score="2"] .pw-bar i{background:color-mix(in srgb,var(--warn) 50%,var(--ok))}.pw-meter[data-score="3"] .pw-bar i,.pw-meter[data-score="4"] .pw-bar i{background:var(--ok)}
.pw-txt{color:var(--muted)}.pw-meter[data-code]:not([data-code=""]) .pw-txt:first-of-type{color:var(--warn)}`);
  return { ctx, result, block, meter, generate };
})();
globalThis.PassUI = PassUI;
