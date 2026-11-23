/* Trellis ↔ Mindwtr parity features (clean-room, from Mindwtr's user docs only):
 *   Sync settings + runner UI (js/sync/sync.js), markdown notes, list density (Ctrl+Shift+C), speech capture (dictation),
 *   email capture (Gmail connector), Google Calendar overlay (read-only), AI copilot suggestions, language setting.
 * Connector calls happen only from a viewer's click (plus optional auto-sync after a manual sync in this page load).
 */
"use strict";
const PX = { syncBusy: false, syncMsg: "", syncKind: "", syncConsent: false, emailBusy: false, emailMsg: "", emailKind: "", labels: null, gcal: { events: [], fetchedAt: null, busy: false, msg: "", range: null }, ai: { timer: null, ctl: null, sugg: null, used: {} } };
const pxT = (k, v) => (typeof I18n !== "undefined" ? I18n.t(k, v) : k);
const pxMeta = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage.meta : { get: (k, d) => d, set: () => {}, patch: () => {} });
const PX_MIC = '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>';
const pxIc = (svg, cls = "i") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${svg}</svg>`;
const pxRefresh = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); };

/* ---------- connector helper (same error-code UX as integrations.js) ---------- */
async function pxCall(server, tool, args) {
  const m = typeof syncGetMcp === "function" ? await syncGetMcp() : null;
  if (!m) throw { code: "no_mcp" };
  const r = await m.callTool(server, tool, args);
  return r && typeof r === "object" && "payload" in r ? r.payload : r;
}
function pxErr(e, server, what) {
  const c = e && e.code;
  switch (c) {
    case "no_mcp": case "not_granted": case "capability_disabled": return `${what} works through your ${server} connector in claude.ai. Open this page in claude.ai to use it.`;
    case "needs_passphrase": return e.encryptedOff ? pxT("enc.errOff") : pxT("enc.errNeeds");
    case "bad_passphrase": return pxT("enc.errWrong");
    case "weak_passphrase": return pxT("enc.short");
    case "no_crypto": return pxT("enc.errCrypto");
    case "needs_reauth": return `Reconnect ${server} in claude.ai Settings → Connectors, then try again.`;
    case "server_not_connected": case "server_not_found": return `Add the ${server} connector in claude.ai Settings → Connectors to use ${what.toLowerCase()} here.`;
    case "not_in_manifest": case "consent_required": return `This page isn't allowed to use ${server} for you. Allow the connector for this page in claude.ai, then try again.`;
    case "approval_required": return `This ${server} action needs your approval. claude.ai asks while the page is open there; click the button again to ask once more.`;
    case "blocked_by_policy": return `Your organization's policy blocks ${server} here.`;
    case "selection_required": return e.message && !e.server ? String(e.message) : `You have more than one ${server} connector. Choose one when claude.ai asks, then try again.`;
    case "tool_error": return `${server} reported a problem: ${String((e && e.message) || "no details").slice(0, 200)}`;
    case "server_unavailable": return `${server} didn't answer in time. Wait a moment and try again.`;
    case "cancelled": return I7s("The request was cancelled.");
    default: return `Couldn't reach ${server}${c ? ` (${c})` : ""}. Try again in a moment.`;
  }
}
const pxMsg = (msg, kind) => msg ? `<p class="px-msg ${kind || ""}" role="status">${esc(msg)}</p>` : "";
const pxWhen = ms => ms ? new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";

/* ======================================================================
   1. SYNC (Settings → Sync)
   ====================================================================== */
const pxSyncCfg = () => pxMeta().get("sync", {}) || {};
function pxSyncHTML() {
  const cfg = pxSyncCfg(); const provs = typeof SYNC_PROVIDERS !== "undefined" ? SYNC_PROVIDERS : [];
  const cur = provs.find(p => p.id === cfg.provider);
  const opts = [`<option value="">Off</option>`].concat(provs.map(p => { const ok = p.available ? !!p.available() : true; return `<option value="${esc(p.id)}" ${cfg.provider === p.id ? "selected" : ""} ${ok ? "" : "disabled"}>${esc(p.label || p.id)}${ok ? "" : p.appsOnly ? "" : " (not available here)"}</option>`; })).join("");
  const devName = pxMeta().get("deviceName", "") || (typeof defaultDeviceName === "function" ? defaultDeviceName() : "");
  const st = cfg.lastStats || null; const devs = Object.values(cfg.devices || {}).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  const dis = PX.syncBusy || !cur || (cur.available && !cur.available()) ? "disabled" : "";
  let h = `<p class="muted" style="margin:0;font-size:12px">Keep Trellis in step across this page and the Trellis apps. Each device keeps its own file in a “Trellis Sync” folder; the newest change to each task wins and deletions carry over.</p>
    <div class="fl-grid"><label>Sync with<select class="ctl" data-act-change="px-sync-provider" aria-label="Sync with">${opts}</select></label>
    <label>This device's name<input class="ctl" data-act-change="px-sync-devname" value="${esc(devName)}" maxlength="40"></label></div>`;
  if (cur && cur.settingsHTML) { try { h += cur.settingsHTML(); } catch (e) {} }
  if (cur && cur.id === "gdrive") h += `<p class="muted" style="margin:0;font-size:12px">${esc(I7s("Uses your Google Drive connector in claude.ai. Trellis only reads and writes files named"))} <span class="mono">trellis-sync-…json</span>.</p>`;
  h += pxEncHTML(cur);
  h += `<div class="fl-inline"><button type="button" class="btn primary" data-act="px-sync-now" ${dis}>${ic("review")}${PX.syncBusy ? "Syncing…" : "Sync now"}</button>
    <label class="switch"><input type="checkbox" data-act-change="px-sync-auto" ${cfg.auto ? "checked" : ""}><span>Sync automatically while open<div class="sub">Every 5 minutes while this page is visible, after you've synced once since opening it.</div></span></label></div>`;
  h += pxMsg(PX.syncMsg, PX.syncKind);
  h += `<div class="px-kv"><span>Last synced</span><b>${cfg.lastSyncAt ? esc(pxWhen(cfg.lastSyncAt)) : esc(pxT("sync.never"))}</b>`;
  if (st) h += `<span>${esc(I7s("Last result"))}</span><b>${esc(pxT("sync.result", { added: st.added || 0, updated: st.updated || 0, removed: st.removed || 0 }))} · ${esc(pxT("sync.conflicts", { count: st.conflicts || 0 }))}${pxDeltaHTML(st)}</b>`;
  h += `</div>`;
  h += pxSyncHistoryHTML();
  if (devs.length) h += `<div class="px-devs"><div class="lbl">Other devices (${esc(pxT("sync.devices", { count: devs.length }))})</div>${devs.map(d => `<div class="px-dev">${ic("people", "i mini")}<span>${esc(d.deviceName || d.deviceId)}</span><span class="muted">last seen ${esc(pxWhen(d.savedAt || Date.parse(d.modifiedTime || "")) || "unknown")}</span></div>`).join("")}</div>`;
  return h;
}
/** Delta sync (js/sync/sync-delta.js): what the last sync sent and received, and what a snapshot exchange would have taken. */
function pxDeltaHTML(st) {
  const d = st && st.delta; if (!d || d.mode !== "delta" || !d.snapshot) return "";
  const kb = n => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
  const moved = (d.sent || 0) + (d.received || 0);
  return " · " + esc(pxT("sync.delta", { sent: kb(moved), saved: kb(Math.max(0, d.snapshot - moved)) }));
}
/* ---------- sync encryption (passphrase → PBKDF2 → AES-256-GCM, see js/sync/sync.js) ---------- */
function pxEncHTML(cur) {
  if (typeof SyncEnc === "undefined" || !cur) return "";
  const st = SyncEnc.state(); const server = cur.kind === "server";
  let h = `<div class="px-enc" id="pxEnc"><div class="lbl">${ic("lock")}${esc(pxT("enc.title"))} <span class="chip ${st.on ? (st.unlocked ? "on" : "warnchip") : ""}">${esc(pxT(st.on ? (st.unlocked ? "enc.stateOn" : "enc.stateLocked") : "enc.stateOff"))}</span></div>`;
  const remember = (on) => `<label class="switch"><input type="checkbox" name="remember" ${on ? "checked" : ""}><span>${esc(pxT("enc.remember"))}<div class="sub">${esc(pxT("enc.rememberWarn"))}</div></span></label>`;
  if (!st.on) {
    h += `<p class="muted px-note">${esc(pxT("enc.intro"))}${server ? " " + esc(pxT("enc.serverNote")) : ""}</p>
      <form class="px-enc-form" data-form="px-enc-on" autocomplete="off"><div class="fl-grid"><label>${esc(pxT("enc.passphrase"))}<input class="ctl" type="password" name="pass" minlength="8" autocomplete="new-password" required></label><label>${esc(pxT("enc.confirm"))}<input class="ctl" type="password" name="pass2" minlength="8" autocomplete="new-password" required></label></div>
      ${remember(false)}<p class="muted px-note">${esc(pxT("enc.lostWarn"))}</p><div class="fl-inline"><button type="submit" class="btn" ${PX.encBusy ? "disabled" : ""}>${ic("lock")}${esc(pxT("enc.turnOn"))}</button></div></form>`;
  } else if (!st.unlocked) {
    h += `<p class="muted px-note">${esc(pxT("enc.lockedText"))}</p><form class="px-enc-form" data-form="px-enc-unlock" autocomplete="off"><div class="fl-grid"><label>${esc(pxT("enc.passphrase"))}<input class="ctl" type="password" name="pass" autocomplete="current-password" required></label></div>${remember(st.remember)}<div class="fl-inline"><button type="submit" class="btn primary" ${PX.encBusy ? "disabled" : ""}>${esc(pxT("enc.unlock"))}</button><button type="button" class="btn sm" data-act="px-enc-off">${esc(PX.encOffArm ? pxT("enc.offConfirm") : pxT("enc.turnOff"))}</button></div></form>`;
  } else {
    h += `<p class="muted px-note">${esc(pxT("enc.onText"))}${server ? " " + esc(pxT("enc.serverNote")) : ""}</p>
      <label class="switch"><input type="checkbox" data-act-change="px-enc-remember" ${st.remember ? "checked" : ""}><span>${esc(pxT("enc.remember"))}<div class="sub">${esc(pxT("enc.rememberWarn"))}</div></span></label>
      <div class="fl-inline"><button type="button" class="btn sm" data-act="px-enc-lock">${esc(pxT("enc.lock"))}</button><button type="button" class="btn sm ${PX.encOffArm ? "danger" : ""}" data-act="px-enc-off" ${PX.encBusy ? "disabled" : ""}>${esc(PX.encOffArm ? pxT("enc.offConfirm") : pxT("enc.turnOff"))}</button></div>`;
  }
  return h + pxMsg(PX.encMsg, PX.encKind) + `</div>`;
}
async function pxEncRun(pass, prep) {
  const cfg = pxSyncCfg(); PX.encBusy = true; PX.encMsg = ""; pxRefresh();
  try {
    const syncing = !!(cfg.provider && typeof syncNow === "function");
    await prep(!syncing); // with a provider, keys are derived inside withPassphrase so a wrong passphrase leaves nothing behind
    if (syncing) {
      PX.syncBusy = true; pxRefresh();
      const r = await SyncEnc.withPassphrase(pass, () => syncNow(cfg.provider));
      PX.syncConsent = true; PX.syncMsg = pxT("sync.result", { added: r.stats.added || 0, updated: r.stats.updated || 0, removed: r.stats.removed || 0 }) + "."; PX.syncKind = "ok";
    }
    PX.encMsg = pxT("enc.ready"); PX.encKind = "ok"; toast(PX.encMsg);
  } catch (e) {
    PX.encMsg = pxErr(e, "the sync service", "Sync"); PX.encKind = "err";
  } finally { PX.encBusy = false; PX.syncBusy = false; pxRefresh(); scheduleRender(); }
}
ACT["form:px-enc-on"] = f => {
  const pass = f.pass.value, pass2 = f.pass2.value, rem = f.remember.checked;
  if (pass.length < 8) { PX.encMsg = pxT("enc.short"); PX.encKind = "err"; pxRefresh(); return; }
  if (pass !== pass2) { PX.encMsg = pxT("enc.mismatch"); PX.encKind = "err"; pxRefresh(); return; }
  f.reset(); pxEncRun(pass, derive => SyncEnc.enable(pass, { remember: rem, derive }));
};
ACT["form:px-enc-unlock"] = f => { const pass = f.pass.value, rem = f.remember.checked; f.reset(); if (!pass) return; pxEncRun(pass, derive => SyncEnc.unlock(pass, { remember: rem, derive })); };
ACT["px-enc-remember"] = el => { SyncEnc.setRemember(el.checked); };
ACT["px-enc-lock"] = () => { SyncEnc.lock(); PX.encMsg = pxT("enc.locked"); PX.encKind = ""; pxRefresh(); };
ACT["px-enc-off"] = async () => {
  if (!PX.encOffArm) { PX.encOffArm = true; pxRefresh(); setTimeout(() => { PX.encOffArm = false; pxRefresh(); }, 5000); return; }
  PX.encOffArm = false; const cfg = pxSyncCfg(); const st = SyncEnc.state();
  PX.encBusy = true; pxRefresh();
  try {
    await SyncEnc.disable(st.unlocked && cfg.provider && typeof syncNow === "function" ? () => syncNow(cfg.provider) : null);
    PX.encMsg = pxT("enc.off"); PX.encKind = "ok";
  } catch (e) { PX.encMsg = pxErr(e, "the sync service", "Sync"); PX.encKind = "err"; }
  finally { PX.encBusy = false; pxRefresh(); }
};
ACT["px-sync-provider"] = el => { const v = el.value || null; syncMove({ provider: v }, () => { pxMeta().patch("sync", { provider: v }); PX.syncMsg = ""; pxRefresh(); }, pxRefresh); };
ACT["px-sync-devname"] = el => { pxMeta().set("deviceName", el.value.trim().slice(0, 40)); };
ACT["px-sync-auto"] = el => { pxMeta().patch("sync", { auto: !!el.checked }); };
document.addEventListener("change", e => { const k = e.target && e.target.dataset && e.target.dataset.pxWebdav; if (!k) return; const c = Object.assign({}, pxMeta().get("webdav", {})); c[k] = e.target.value.trim(); pxMeta().set("webdav", c); });
async function pxRunSync(manual) {
  if (PX.syncBusy || typeof syncNow !== "function") return;
  const cfg = pxSyncCfg(); const prov = (typeof SYNC_PROVIDERS !== "undefined" ? SYNC_PROVIDERS : []).find(p => p.id === cfg.provider);
  PX.syncBusy = true; PX.syncMsg = manual ? "Syncing…" : PX.syncMsg; PX.syncKind = ""; pxRefresh();
  try {
    const r = await syncNow(cfg.provider);
    PX.syncConsent = true;
    PX.syncMsg = pxT("sync.result", { added: r.stats.added || 0, updated: r.stats.updated || 0, removed: r.stats.removed || 0 }) + (r.skipped && r.skipped.length ? `. Skipped ${r.skipped.length} unreadable file${r.skipped.length > 1 ? "s" : ""}.` : ".");
    PX.syncKind = "ok";
    pxSyncLog({ ok: true, at: Date.now(), manual: !!manual, added: r.stats.added || 0, updated: r.stats.updated || 0, removed: r.stats.removed || 0, conflicts: r.stats.conflicts || 0 });
    if (manual) toast(PX.syncMsg);
  } catch (e) {
    const server = prov && prov.id === "gdrive" ? "Google Drive" : (prov && prov.label) || "the sync service";
    PX.syncMsg = pxErr(e, server, "Sync"); PX.syncKind = "err";
    pxMeta().patch("sync", { lastError: { code: (e && e.code) || "error", at: Date.now() } });
    if (e && (e.code === "needs_passphrase" || e.code === "bad_passphrase")) { PX.encMsg = PX.syncMsg; PX.encKind = "err"; }
    pxSyncLog({ ok: false, at: Date.now(), manual: !!manual, code: (e && e.code) || "error" });
    if (manual) toast(PX.syncMsg);
  } finally { PX.syncBusy = false; pxRefresh(); scheduleRender(); }
}
ACT["px-sync-now"] = () => pxRunSync(true);
/* Restore a linked task/project straight from the struck-through link (Mindwtr: tombstone-aware links with Restore). */
ACT["md-restore"] = (el, e, c) => { e.stopPropagation(); const [kind, id] = String(c.v || "").split(":"); if (kind === "task" && S.tasks[id] && S.tasks[id].deletedAt) restoreTask(id); else if (kind === "project" && S.projects[id] && S.projects[id].deletedAt) restoreProject(id); if (S.openId && typeof renderDrawer === "function") renderDrawer(); scheduleRender(); };
/* Sync history (Mindwtr Settings → Sync): the last 10 runs on this device. */
function pxSyncLog(entry) { const h = (pxMeta().get("syncHistory", []) || []).slice(-9); h.push(entry); pxMeta().set("syncHistory", h); }
function pxSyncHistoryHTML() {
  const h = (pxMeta().get("syncHistory", []) || []).slice().reverse(); if (!h.length) return "";
  return `<details class="px-hist"><summary>${esc(pxT("sync.history", { count: h.length }))}</summary><ul>${h.map(x => `<li><span class="mono">${esc(pxWhen(x.at))}</span> ${x.ok ? esc(pxT("sync.result", { added: x.added, updated: x.updated, removed: x.removed })) + (x.conflicts ? " · " + esc(pxT("sync.conflicts", { count: x.conflicts })) : "") : `<span class="m-over">${esc(pxT("sync.failed", { code: x.code }))}</span>`}${x.manual ? "" : ` <span class="muted">(${esc(pxT("sync.auto"))})</span>`}</li>`).join("")}</ul></details>`;
}
/* Auto-sync triggers (Mindwtr): besides the 5-minute check, sync when the page regains focus (30 s throttle) and 30 s after edits. */
const pxAutoOk = () => { const cfg = pxSyncCfg(); return cfg.auto && cfg.provider && PX.syncConsent && !PX.syncBusy && S.ready && !(typeof SyncEnc !== "undefined" && SyncEnc.state().on && !SyncEnc.state().unlocked); };
document.addEventListener("visibilitychange", () => { if (!document.hidden && pxAutoOk() && Date.now() - (pxSyncCfg().lastSyncAt || 0) >= 30000) pxRunSync(false); });
let pxEditTimer = null;
function pxEdited() { if (!pxAutoOk() || (typeof window !== "undefined" && window.TRELLIS_PLATFORM)) return; clearTimeout(pxEditTimer); pxEditTimer = setTimeout(() => { if (pxAutoOk() && !document.hidden) pxRunSync(false); }, 30000); }
if (typeof saveTask === "function") saveTask = (orig => function () { const r = orig.apply(this, arguments); try { pxEdited(); } catch (e) {} return r; })(saveTask);
/* Diagnostics (Mindwtr Settings → About → logs): a plain-text summary to paste into a bug report. No task content. */
function pxDiagnostics() {
  const b = window.TRELLIS_BUILD || {}; const cfg = pxSyncCfg(); const enc = typeof SyncEnc !== "undefined" ? SyncEnc.state() : {};
  const ts = Object.values(S.tasks);
  return ["Trellis diagnostics", `When: ${new Date().toISOString()}`, `Build: ${b.version || "page"} ${b.commit || ""}`.trim(), `Platform: ${window.TRELLIS_PLATFORM || "web page"} · ${navigator.userAgent}`,
    `Storage: ${S.mode}`, `Language: ${typeof I18n !== "undefined" ? I18n.lang : "en"}`, `Tasks: ${ts.filter(t => !t.deletedAt).length} live, ${ts.filter(t => t.deletedAt).length} in Trash · Projects: ${Object.keys(S.projects).length}`,
    `Quick add: ${S.settings.quickAddMode || "mindwtr"} · Keys: ${S.settings.keyPreset || "standard"} · Density: ${S.settings.density || "comfortable"}`,
    `Sync: ${cfg.provider || "off"}${cfg.auto ? " (auto)" : ""} · last ${cfg.lastSyncAt ? new Date(cfg.lastSyncAt).toISOString() : "never"}${cfg.lastError ? ` · last error ${cfg.lastError.code}` : ""} · encryption ${enc.on ? (enc.unlocked ? "on" : "locked") : "off"}`,
    ...(pxMeta().get("syncHistory", []) || []).slice(-5).map(x => `  ${new Date(x.at).toISOString()} ${x.ok ? `ok +${x.added} ~${x.updated} -${x.removed}` : "failed " + x.code}`)].join("\n");
}
ACT["px-diag"] = () => { const txt = pxDiagnostics(); if (typeof copyText === "function") copyText(txt, pxT("diag.copied")); else Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(txt)).then(() => toast(pxT("diag.copied")), () => toast(pxT("diag.failed"))); };
setInterval(() => {
  const cfg = pxSyncCfg();
  if (!cfg.auto || !cfg.provider || !PX.syncConsent || PX.syncBusy || document.hidden || !S.ready) return;
  if (typeof SyncEnc !== "undefined" && SyncEnc.state().on && !SyncEnc.state().unlocked) return; // paused until the passphrase is entered
  if (Date.now() - (cfg.lastSyncAt || 0) >= 5 * 60000) pxRunSync(false);
}, 30000);

/* ======================================================================
   2. MARKDOWN NOTES (marked + DOMPurify from cdnjs, built-in fallback)
   ====================================================================== */
function mdInline(s) {
  let h = esc(s);
  const codes = []; h = h.replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return `\u0001${codes.length - 1}\u0001`; });
  h = h.replace(/\[([^\]]+)\]\(((?:https?:|mailto:)[^)\s]+)\)/g, (m, t, u) => `<a href="${u}">${t}</a>`);
  h = h.replace(/(^|[\s(])((?:https?:\/\/)[^\s<)]+)/g, (m, p, u) => `${p}<a href="${u}">${u}</a>`);
  h = h.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/__([^_]+)__/g, "<strong>$1</strong>");
  h = h.replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>").replace(/(^|[^_\w])_([^_\s][^_]*)_(?!\w)/g, "$1<em>$2</em>");
  h = h.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  return h.replace(/\u0001(\d+)\u0001/g, (m, i) => `<code>${codes[+i]}</code>`);
}
/** Minimal renderer used when the CDN libraries are unavailable: paragraphs, headings, lists, read-only checkboxes, code, links. */
function mdFallback(src) {
  const lines = String(src || "").replace(/\r\n?/g, "\n").split("\n"); let out = "", list = null, para = [], code = null;
  const flushP = () => { if (para.length) { out += `<p>${para.map(mdInline).join("<br>")}</p>`; para = []; } };
  const flushL = () => { if (list) { out += `</${list}>`; list = null; } };
  for (const ln of lines) {
    if (code !== null) { if (/^\s*```/.test(ln)) { out += `<pre><code>${esc(code.join("\n"))}</code></pre>`; code = null; } else code.push(ln); continue; }
    if (/^\s*```/.test(ln)) { flushP(); flushL(); code = []; continue; }
    let m;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(ln))) { flushP(); flushL(); const n = Math.min(6, m[1].length + 2); out += `<h${n}>${mdInline(m[2])}</h${n}>`; continue; }
    if ((m = /^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(ln))) { flushP(); if (list !== "ul") { flushL(); out += `<ul class="md-tasks">`; list = "ul"; } out += `<li><input type="checkbox" disabled ${m[1] !== " " ? "checked" : ""}> ${mdInline(m[2])}</li>`; continue; }
    if ((m = /^\s*[-*+]\s+(.*)$/.exec(ln))) { flushP(); if (list !== "ul") { flushL(); out += "<ul>"; list = "ul"; } out += `<li>${mdInline(m[1])}</li>`; continue; }
    if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(ln))) { flushP(); if (list !== "ol") { flushL(); out += "<ol>"; list = "ol"; } out += `<li>${mdInline(m[1])}</li>`; continue; }
    if ((m = /^>\s?(.*)$/.exec(ln))) { flushP(); flushL(); out += `<blockquote>${mdInline(m[1])}</blockquote>`; continue; }
    if (!ln.trim()) { flushP(); flushL(); continue; }
    flushL(); para.push(ln);
  }
  if (code !== null) out += `<pre><code>${esc(code.join("\n"))}</code></pre>`;
  flushP(); flushL();
  return out;
}
const mdLibs = () => typeof window !== "undefined" && window.marked && typeof window.marked.parse === "function" && window.DOMPurify && typeof window.DOMPurify.sanitize === "function";
/* Raw HTML written into a note (or arriving by sync, import or an AI answer) gets no CSS and no zero-click remote loads
   besides images (WEB-R2-01 / SUP-R2-02): no <style>, no style / srcset / background / ping attributes, no popovers, and
   class names only from the editor's own vocabulary (text / highlight colours, task items, code languages), so the app's
   own position:fixed classes can't be borrowed for an overlay. Media get preload="none" in the final pass (js/wave11-sec.js).
   id / name values get a "user-content-" prefix (WEB-R3-03), so a note can't take the id of one of the app's own elements. */
const MD_PURIFY = { USE_PROFILES: { html: true }, ALLOW_DATA_ATTR: false, SANITIZE_NAMED_PROPS: true, FORBID_TAGS: ["style", "link", "meta", "base", "picture", "track"], FORBID_ATTR: ["style", "srcset", "background", "ping", "lowsrc", "dynsrc", "poster", "autoplay", "popover", "popovertarget", "popovertargetaction"] };
const MD_CLASS = /^(afe-c-[a-z]+|afe-bg-[a-z]+|ux-task|task-list-item(-checkbox)?|contains-task-list|language-[\w+#.-]{1,40})$/;
function mdAuthorClean(html) {
  if (typeof document === "undefined" || !/\sclass=|<(input|audio|video)\b/i.test(html)) return html;
  const tpl = document.createElement("template"); tpl.innerHTML = html;
  tpl.content.querySelectorAll("[class]").forEach(el => { const keep = [...el.classList].filter(c => MD_CLASS.test(c)); if (keep.length) el.className = keep.join(" "); else el.removeAttribute("class"); });
  tpl.content.querySelectorAll("input[type=image i]").forEach(el => el.remove());
  if (window.TrellisSafe && TrellisSafe.quietMedia) TrellisSafe.quietMedia(tpl.content);
  return tpl.innerHTML;
}
/** Notes → safe HTML. [[task:id|label]] / [[project:id|label]] become in-app links (struck through when missing). Checkboxes are display-only. */
function notesMarkdownHTML(src) {
  const links = [];
  const text = String(src || "").replace(/\[\[(task|project):([A-Za-z0-9_-]+)(?:\|([^\]]+))?\]\]/gi, (m, kind, id, label) => { links.push({ kind: kind.toLowerCase(), id, label }); return `TRELLISLINK${links.length - 1}X`; });
  let html;
  if (mdLibs()) { try { html = mdAuthorClean(window.DOMPurify.sanitize(window.marked.parse(text, { gfm: true, breaks: true, async: false }), MD_PURIFY)); /* rtc: raw HTML in notes can't carry data-act / data-* (the app adds its own links after this) */ } catch (e) { html = mdFallback(text); } }
  else html = mdFallback(text);
  html = html.replace(/TRELLISLINK(\d+)X/g, (m, i) => {
    const l = links[+i]; if (!l) return "";
    const o = l.kind === "task" ? S.tasks[l.id] : S.projects[l.id]; const gone = !o || o.deletedAt;
    const label = esc(l.label || (o && (o.title || o.name)) || "Missing");
    if (gone) return `<span class="md-link gone" title="${o ? `This ${l.kind} is in the Trash` : `This ${l.kind} no longer exists`}">${label}</span>${o ? ` <button type="button" class="btn sm md-restore" data-act="md-restore" data-v="${esc(l.kind)}:${esc(l.id)}">${esc(pxT("links.restore"))}</button>` : ""}`;
    return l.kind === "task" ? `<a href="#" class="md-link" data-act="open" data-id="${esc(l.id)}">${label}</a>` : `<a href="#" class="md-link" data-act="nav" data-route="project-${esc(l.id)}">${label}</a>`;
  });
  if (typeof document !== "undefined") {
    const tpl = document.createElement("template"); tpl.innerHTML = html;
    tpl.content.querySelectorAll("input").forEach(i => { i.disabled = true; i.setAttribute("aria-readonly", "true"); i.removeAttribute("name"); });
    tpl.content.querySelectorAll("a[href]").forEach(a => { if (!a.dataset.act) { a.target = "_blank"; a.rel = "noopener noreferrer"; } });
    html = tpl.innerHTML;
  }
  return html;
}
document.addEventListener("input", e => { if (e.target && e.target.id === "d-notes" && S.openId) (S.ui.notesMode = S.ui.notesMode || {})[S.openId] = "edit"; });

/* ======================================================================
   3. LIST DENSITY (Ctrl/Cmd+Shift+C cycles)
   ====================================================================== */
const DENSITIES = ["comfortable", "compact", "spacious"];
function cycleDensity() {
  const cur = S.settings.density || "comfortable"; const next = DENSITIES[(DENSITIES.indexOf(cur) + 1) % DENSITIES.length];
  S.settings.density = next; saveSettings(); render();
  toast(pxT("density.toast", { name: pxT("density." + next) }));
  pxRefresh();
}
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key || "").toLowerCase() === "c") { e.preventDefault(); cycleDensity(); }
});
ACT["px-density"] = el => { S.settings.density = el.value; saveSettings(); render(); pxRefresh(); };

/* ======================================================================
   4. SPEECH CAPTURE (dictation capability)
   ====================================================================== */
const DICT = { ns: null, state: "idle", target: null, hidden: false, partial: "" };
if (typeof window !== "undefined" && window.claude && typeof window.claude.use === "function") {
  Promise.resolve(window.claude.use("dictation")).then(ns => {
    if (!ns) return;
    DICT.ns = ns;
    ns.onPartial(e => { DICT.partial = e.text || ""; pxDictLive(); });
    ns.onFinal(e => { DICT.partial = ""; pxDictAppend(e.text || ""); pxDictLive(); });
    ns.onState(e => {
      DICT.state = e.state;
      if (e.state === "idle") {
        if (e.reason === "not_granted" || e.reason === "unavailable") DICT.hidden = true;
        else if (e.reason === "rate_limited") toast("Too many dictations right now. Try again in a moment.");
        else if (e.reason === "upstream_error") toast("Dictation stopped: the microphone or speech service failed.");
        const tgt = DICT.target; DICT.target = null; DICT.partial = ""; pxDictLive();
        if (tgt === "qa" && S.settings.dictSmart && e.reason !== "not_granted") { const inp = $("#qa"); if (inp && inp.value.trim()) { if (typeof submitQuickAdd === "function") submitQuickAdd(); } }
      }
      pxDictButtons();
    });
    pxDictInject(); pxDictButtons(); if (S.openId && typeof renderDrawer === "function") renderDrawer();
  }, () => {});
}
function dictationBtnHTML(target) {
  if (!DICT.ns || DICT.hidden) return "";
  const on = DICT.target === target && DICT.state !== "idle";
  return `<button type="button" class="icon-btn dict-btn ${on ? "on" : ""}" data-act="px-dict" data-v="${target}" aria-pressed="${on}" aria-label="${on ? I7s("Stop dictation") : I7s("Dictate")}" title="${on ? I7s("Stop dictation") : I7s("Dictate")}">${pxIc(PX_MIC)}</button>`;
}
function pxDictButtons() { $$(".dict-btn").forEach(b => { const on = DICT.target === b.dataset.v && DICT.state !== "idle"; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", on ? I7s("Stop dictation") : I7s("Dictate")); }); if (DICT.hidden) $$(".dict-btn").forEach(b => b.remove()); }
function pxDictInject() {
  const f = $("#qaForm"); if (!f || f.querySelector(".dict-btn")) return;
  const html = dictationBtnHTML("qa"); if (!html) return;
  const help = f.querySelector('[data-act="qa-help"]'); const tmp = document.createElement("div"); tmp.innerHTML = html;
  f.insertBefore(tmp.firstChild, help || null);
}
function pxDictLive() {
  $$(".dict-live").forEach(x => x.remove());
  if (!DICT.partial || !DICT.target) return;
  const anchor = DICT.target === "qa" ? $("#qaForm") : ($("#d-notes") || $("#d-notes-preview"));
  if (!anchor) return;
  const el = document.createElement("div"); el.className = "dict-live"; el.setAttribute("aria-live", "polite"); el.textContent = DICT.partial;
  anchor.insertAdjacentElement("afterend", el);
}
function pxDictAppend(text) {
  if (!text) return;
  if (DICT.target === "qa") {
    const inp = $("#qa"); if (!inp) return;
    inp.value = inp.value ? inp.value + text : text.replace(/^\s+/, "");
    inp.dispatchEvent(new Event("input", { bubbles: true }));
  } else if (DICT.target === "notes") {
    const t = S.tasks[S.openId]; if (!t) return;
    const ta = $("#d-notes"); const cur = ta ? ta.value : t.notes || "";
    const v = cur ? cur + text : text.replace(/^\s+/, "");
    if (ta) ta.value = v;
    t.notes = v; saveTaskSoon(t);
  }
}
ACT["px-dict"] = (el, e, c) => {
  const ns = DICT.ns; if (!ns) return;
  if (DICT.state !== "idle" && DICT.target === c.v) { ns.stop().catch(() => {}); return; }
  if (DICT.state !== "idle") ns.stop().catch(() => {});
  DICT.target = c.v;
  const p = ns.start(); // straight from the click, before anything is awaited
  if (c.v === "notes") { (S.ui.notesMode = S.ui.notesMode || {})[S.openId] = "edit"; if (!$("#d-notes") && typeof renderDrawer === "function") renderDrawer(); }
  pxDictButtons();
  Promise.resolve(p).catch(err => {
    const code = err && err.code;
    if (code === "not_granted" || code === "unavailable") { DICT.hidden = true; toast(code === "not_granted" ? I7s("Dictation is off for this page. You can turn it on from the page's permissions.") : I7s("Dictation isn't available here.")); }
    else if (code === "rate_limited") toast("Too many dictations right now. Try again in a moment.");
    else if (code === "upstream_error") toast("The microphone or speech service failed. Try again.");
    DICT.target = null; pxDictButtons();
  });
};
ACT["px-dict-smart"] = el => { S.settings.dictSmart = !!el.checked; saveSettings(); };

/* ======================================================================
   5. AI COPILOT (suggest contexts / tags / estimate while typing)
   ====================================================================== */
function pxTokenFor(kind, v) {
  const mode = S.settings.quickAddMode || "mindwtr"; const q = s => (/\s/.test(s) ? `"${s}"` : s);
  if (kind === "context") return mode === "trellis" || mode === "mindwtr" ? "@" + q(v) : null;
  if (kind === "tag") return { trellis: "+", mindwtr: "#", vikunja: "*", todoist: "@" }[mode] + q(v);
  if (kind === "estimate") { const s = v >= 60 ? (v % 60 ? `${Math.floor(v / 60)}h${v % 60}m` : `${v / 60}h`) : `${v}m`; return mode === "trellis" ? "~" + s : mode === "mindwtr" ? "/estimate:" + s : null; }
  return null;
}
function pxSuggestRender() {
  const box = pxSuggestBox(); if (!box) return;
  const s = PX.ai.sugg; if (!s) { box.innerHTML = ""; return; }
  const chips = [];
  (s.contexts || []).forEach(v => { const tok = pxTokenFor("context", v); if (tok) chips.push([tok, `@${v}`]); });
  (s.tags || []).forEach(v => { const tok = pxTokenFor("tag", v); if (tok) chips.push([tok, `#${v}`]); });
  if (s.estimateMinutes) { const tok = pxTokenFor("estimate", s.estimateMinutes); if (tok) chips.push([tok, `~${fmtEst(s.estimateMinutes)}`]); }
  const fresh = chips.filter(([tok]) => !PX.ai.used[tok]);
  box.innerHTML = fresh.length ? `<span class="lbl">${ic("spark", "i mini")}Suggestions</span>${fresh.map(([tok, lbl]) => `<button type="button" class="chip btnchip px-sugg" data-act="px-sugg" data-v="${esc(tok)}" title="Add ${esc(tok)}">${esc(lbl)}</button>`).join("")}` : "";
}
function pxSuggestBox() {
  const pv = $("#qaPreview"); if (!pv) return null;
  let box = $("#qaSuggest"); if (!box) { box = document.createElement("div"); box.id = "qaSuggest"; box.className = "qa-preview px-suggest"; pv.insertAdjacentElement("afterend", box); }
  return box;
}
ACT["px-sugg"] = (el, e, c) => {
  const inp = $("#qa"); if (!inp) return;
  inp.value = inp.value.replace(/\s*$/, " ") + c.v + " "; PX.ai.used[c.v] = true;
  inp.dispatchEvent(new Event("input", { bubbles: true, cancelable: true })); inp.focus();
  pxSuggestRender();
};
function pxCopilotInput(v) {
  clearTimeout(PX.ai.timer); if (PX.ai.ctl) { try { PX.ai.ctl.abort(); } catch (e) {} PX.ai.ctl = null; }
  if (!v.trim()) { PX.ai.sugg = null; PX.ai.used = {}; pxSuggestRender(); return; }
  if (!S.settings.aiSuggest || !CAP.sample || v.includes("\n") || v.trim().split(/\s+/).length < 3) return;
  PX.ai.timer = setTimeout(async () => {
    const ctxs = allContexts(), tags = allTags();
    if (!ctxs.length && !tags.length) return;
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null; PX.ai.ctl = ctl;
    const prompt = `You suggest metadata for a task in a Getting Things Done app. Pick contexts and tags ONLY from the lists below (at most 2 of each; use [] when nothing clearly fits) and estimate the minutes it takes (5, 10, 15, 30, 60, 120, 180 or 240; null if unclear). Reply with only JSON: {"contexts": [], "tags": [], "estimateMinutes": null}.
Task: ${v.slice(0, 300)}
Contexts: ${ctxs.join(", ") || "none"}
Tags: ${tags.join(", ") || "none"}`;
    try {
      const r = await CAP.sample.json(prompt, { modelTier: "quick", signal: ctl ? ctl.signal : undefined });
      if (ctl && ctl.signal.aborted) return;
      const parsed = parseQuick(v);
      const okC = new Set(ctxs), okT = new Set(tags);
      const have = new Set([...(parsed.contexts || []), ...(parsed.tags || [])].map(x => String(x).toLowerCase()));
      const contexts = (Array.isArray(r && r.contexts) ? r.contexts : []).map(x => String(x).replace(/^@/, "").toLowerCase()).filter(x => okC.has(x) && !have.has(x)).slice(0, 2);
      const tg = (Array.isArray(r && r.tags) ? r.tags : []).map(x => String(x).replace(/^[#+*]/, "").toLowerCase()).filter(x => okT.has(x) && !have.has(x)).slice(0, 2);
      let est = Number(r && r.estimateMinutes); est = isFinite(est) && est > 0 && !parsed.estimate ? ESTIMATES.reduce((a, b) => Math.abs(b - est) < Math.abs(a - est) ? b : a, ESTIMATES[0]) : null;
      if (est === 300) est = 240;
      PX.ai.sugg = { contexts, tags: tg, estimateMinutes: est };
      pxSuggestRender();
    } catch (e) { /* cancelled or unavailable: suggestions are optional, stay quiet */ }
    finally { if (PX.ai.ctl === ctl) PX.ai.ctl = null; }
  }, 1200);
}
document.addEventListener("input", e => { if (e.target && e.target.id === "qa") pxCopilotInput(e.target.value); });
document.addEventListener("submit", e => { if (e.target && e.target.id === "qaForm") setTimeout(() => { PX.ai.sugg = null; PX.ai.used = {}; pxSuggestRender(); }, 0); });
document.addEventListener("keydown", e => { if (e.target && e.target.id === "qa" && e.key === "Enter" && !e.shiftKey) setTimeout(() => { if (!$("#qa") || !$("#qa").value) { PX.ai.sugg = null; PX.ai.used = {}; pxSuggestRender(); } }, 0); });

/* ======================================================================
   6. EMAIL CAPTURE (Gmail connector)
   ====================================================================== */
const GMAIL = "Gmail";
const pxEmailCfg = () => Object.assign({ labelId: "", labelName: "", removeLabel: false }, S.settings.emailCapture || {});
function pxEmailHTML() {
  const c = pxEmailCfg(); const labels = PX.labels;
  const sel = labels ? `<select class="ctl" data-act-change="px-email-label" aria-label="${esc(I7s("Gmail label"))}"><option value="">${esc(I7s("Choose a label"))}</option>${labels.map(l => `<option value="${esc(l.labelId)}" ${l.labelId === c.labelId ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select>`
    : `<span class="mono">${c.labelName ? esc(c.labelName) : I7s("No label chosen")}</span>`;
  return `<p class="muted" style="margin:0;font-size:12px">${esc(I7s("Label emails in Gmail (for example “Trellis”), then import them here as Inbox tasks. Each thread is imported once, with the sender, date, the start of the message and a link back to Gmail."))}</p>
    <div class="fl-inline"><label class="lbl">${esc(I7("gmailLabel", "Label"))} ${sel}</label><button type="button" class="btn sm" data-act="px-email-labels" ${PX.emailBusy ? "disabled" : ""}>${ic("tag")}${labels ? I7s("Reload labels") : I7s("Load my labels")}</button></div>
    <label class="switch"><input type="checkbox" data-act-change="px-email-remove" ${c.removeLabel ? "checked" : ""}><span>${esc(I7s("Remove the label after importing"))}<div class="sub">${esc(I7s("Off by default. When on, Trellis takes the label off each imported thread in Gmail."))}</div></span></label>
    <div><button type="button" class="btn primary" data-act="px-email-import" ${PX.emailBusy || !c.labelId ? "disabled" : ""}>${ic("inbox")}${PX.emailBusy ? "Working…" : I7s("Import labelled emails")}</button></div>${pxMsg(PX.emailMsg, PX.emailKind)}`;
}
const pxArr = (p, ...keys) => { if (Array.isArray(p)) return p; if (!p || typeof p !== "object") return []; for (const k of keys) if (Array.isArray(p[k])) return p[k]; return []; };
ACT["px-email-labels"] = async () => {
  PX.emailBusy = true; PX.emailMsg = ""; pxRefresh();
  try {
    const p = await pxCall(GMAIL, "list_labels", {});
    PX.labels = pxArr(p, "labels").filter(l => String(l.labelType || l.type || "").toUpperCase() === "USER").map(l => ({ labelId: String(l.labelId || l.id), name: String(l.name || l.labelId) })).sort((a, b) => a.name.localeCompare(b.name));
    if (!PX.labels.length) { PX.emailMsg = I7s("No labels of your own yet. Create one in Gmail (for example “Trellis”), then reload."); PX.emailKind = ""; }
  } catch (e) { PX.emailMsg = pxErr(e, GMAIL, "Email capture"); PX.emailKind = "err"; }
  finally { PX.emailBusy = false; pxRefresh(); }
};
ACT["px-email-label"] = el => { const l = (PX.labels || []).find(x => x.labelId === el.value); S.settings.emailCapture = Object.assign(pxEmailCfg(), { labelId: l ? l.labelId : "", labelName: l ? l.name : "" }); saveSettings(); pxRefresh(); };
ACT["px-email-remove"] = el => { S.settings.emailCapture = Object.assign(pxEmailCfg(), { removeLabel: !!el.checked }); saveSettings(); };
const pxGmailQueryLabel = n => String(n).trim().toLowerCase().replace(/[\s/&()]+/g, "-");
async function pxImportEmails() {
  const c = pxEmailCfg(); if (!c.labelId) return { made: [] };
  const done = new Set(Object.values(S.tasks).filter(t => t.ext && t.ext.system === "gmail" && t.ext.threadId).map(t => String(t.ext.threadId)));
  const p = await pxCall(GMAIL, "search_threads", { query: `label:${pxGmailQueryLabel(c.labelName || c.labelId)}`, pageSize: 25, view: "THREAD_VIEW_SUMMARY" });
  const threads = pxArr(p, "threads", "items");
  const made = []; let unlabelFail = 0;
  for (const th of threads) {
    const tid = String(th.id || th.threadId || ""); if (!tid || done.has(tid)) continue;
    const msgs = pxArr(th, "messages"); const first = msgs[0] || {};
    let body = "", full = null;
    try { full = await pxCall(GMAIL, "get_thread", { threadId: tid, messageFormat: "PLAIN_TEXT" }); } catch (e) { if (e && e.code && e.code !== "tool_error") throw e; }
    const fm = pxArr(full && (full.thread || full), "messages");
    const fmsg = fm[0] || {}; body = String(fmsg.plaintextBody || fmsg.body || fmsg.snippet || first.snippet || "").trim();
    const subject = String(first.subject || fmsg.subject || th.subject || "(no subject)").trim() || "(no subject)";
    const sender = String(first.sender || fmsg.sender || first.from || "").trim(); const date = String(first.date || fmsg.date || "").trim();
    const url = String(th.viewUrl || first.viewUrl || fmsg.viewUrl || `https://mail.google.com/mail/u/0/#all/${tid}`);
    const head = [sender ? `From: ${sender}` : "", date ? `Date: ${date}` : ""].filter(Boolean).join("  \n");
    const notes = [head, body ? body.slice(0, 1500) + (body.length > 1500 ? "…" : "") : "", `[Open in Gmail](${url})`].filter(Boolean).join("\n\n");
    const t = createTask({ title: subject.slice(0, 200), notes, status: "inbox", links: [{ title: "Open in Gmail", url }], ext: { system: "gmail", threadId: tid } }, { by: "email capture" });
    made.push(t); done.add(tid);
    if (c.removeLabel) { try { await pxCall(GMAIL, "unlabel_thread", { threadId: tid, labelIds: [c.labelId] }); } catch (e) { unlabelFail++; } }
  }
  return { made, unlabelFail, found: threads.length };
}
ACT["px-email-import"] = async () => {
  PX.emailBusy = true; PX.emailMsg = ""; pxRefresh();
  try {
    const r = await pxImportEmails();
    PX.emailMsg = pxT("email.imported", { count: r.made.length }) + (r.unlabelFail ? `. Couldn't remove the label from ${r.unlabelFail} thread${r.unlabelFail > 1 ? "s" : ""}.` : "."); PX.emailKind = "ok";
    if (r.made.length) toast(PX.emailMsg, () => r.made.forEach(t => purgeTask(t.id)));
  } catch (e) { PX.emailMsg = pxErr(e, GMAIL, "Email capture"); PX.emailKind = "err"; }
  finally { PX.emailBusy = false; pxRefresh(); scheduleRender(); }
};

/* ======================================================================
   7. GOOGLE CALENDAR OVERLAY (read-only)
   ====================================================================== */
const GCAL_SERVER = "Google Calendar";
const PX_CALIC = '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>';
const pxPad = n => String(n).padStart(2, "0");
const pxLocal = d => `${d.getFullYear()}-${pxPad(d.getMonth() + 1)}-${pxPad(d.getDate())}T${pxPad(d.getHours())}:${pxPad(d.getMinutes())}`;
/** Normalise a Calendar API time to a local wall-clock string: "YYYY-MM-DD" (all-day) or "YYYY-MM-DDTHH:MM". */
function pxEvTime(t) {
  if (!t) return null;
  if (t.date && !t.dateTime) return String(t.date).slice(0, 10);
  const s = String(t.dateTime || t);
  if (/[zZ]$|[+-]\d\d:?\d\d$/.test(s)) { const d = new Date(s); return isNaN(d) ? null : pxLocal(d); }
  return s.slice(0, 16);
}
function pxNormEvents(list) {
  const own = new Set(); Object.values(S.tasks).forEach(t => Object.values(t.calEvents || {}).forEach(v => { const id = typeof v === "string" ? v : v && v.id; if (id) own.add(id); }));
  return list.filter(e => e && e.status !== "cancelled" && !own.has(e.id) && !/^(Reminder|Due now|Starts now):/i.test(String(e.summary || "")))
    .map(e => { const start = pxEvTime(e.start), end = pxEvTime(e.end); return start ? { id: e.id, title: String(e.summary || "(no title)"), start, end, allDay: start.length === 10, url: e.htmlLink || "" } : null; }).filter(Boolean);
}
/** Overlay sources registered by native builds (ICS feeds etc.): fns(rangeStart, rangeEnd) → [{id,title,start,end,allDay,url,source}] */
function registerCalendarOverlay(fn) { (window.TRELLIS_CALENDAR_OVERLAYS = window.TRELLIS_CALENDAR_OVERLAYS || []).includes(fn) || window.TRELLIS_CALENDAR_OVERLAYS.push(fn); scheduleRender(); }
function pxAllEvents() {
  const out = S.settings.gcalOverlay ? PX.gcal.events.slice() : [];
  const { lo, hi } = pxCalRange();
  (window.TRELLIS_CALENDAR_OVERLAYS || []).forEach(fn => { try { const r = fn(lo, hi); if (Array.isArray(r)) out.push(...r.filter(e => e && e.start)); } catch (e) { console.error(e); } });
  return out;
}
function pxEventsOn(d) {
  return pxAllEvents().filter(e => {
    if (e.allDay) { const endEx = e.end && e.end.length === 10 ? e.end : addDays(e.start, 1); return e.start <= d && d < endEx; }
    const ed = (e.end || e.start).slice(0, 10); return e.start.slice(0, 10) <= d && d <= ed;
  });
}
function pxCalRange() {
  const d = typeof calDay === "function" ? calDay() : today();
  const lo = typeof calMonthStart === "function" ? (calMonthStart() < addDays(d, -7) ? calMonthStart() : addDays(d, -7)) : addDays(d, -7);
  return { lo, hi: addDays(lo, 70) };
}
ACT["px-gcal-toggle"] = () => { S.settings.gcalOverlay = !S.settings.gcalOverlay; saveSettings(); if (S.settings.gcalOverlay && !PX.gcal.fetchedAt) PX.gcal.msg = I7s("Click Refresh to load your Google Calendar events."); scheduleRender(); pxRefresh(); };
ACT["px-gcal-refresh"] = async () => {
  if (PX.gcal.busy) return;
  PX.gcal.busy = true; PX.gcal.msg = ""; scheduleRender(); pxRefresh();
  const { lo, hi } = pxCalRange();
  try {
    const all = []; let token = null, pages = 0;
    do {
      const args = { startTime: `${lo}T00:00:00`, endTime: `${hi}T23:59:59`, pageSize: 250, orderBy: "startTime" }; if (token) args.pageToken = token;
      const p = await pxCall(GCAL_SERVER, "list_events", args);
      all.push(...pxArr(p, "events", "items")); token = p && p.nextPageToken; pages++;
    } while (token && pages < 4);
    PX.gcal.events = pxNormEvents(all); PX.gcal.fetchedAt = Date.now(); PX.gcal.range = { lo, hi };
    if (!S.settings.gcalOverlay) { S.settings.gcalOverlay = true; saveSettings(); }
    PX.gcal.msg = "";
  } catch (e) { PX.gcal.msg = pxErr(e, GCAL_SERVER, "The calendar overlay"); }
  finally { PX.gcal.busy = false; scheduleRender(); pxRefresh(); }
};
const pxEvLabel = e => `${e.allDay ? I7s("All day") : fmtTime(e.start.slice(11, 16))} · ${e.title} (${e.source || "Google Calendar"}, ${I7("readOnlyLc", "read-only")})`;
const pxEvChip = (e, cls = "gc-chip") => `<a class="${cls}" ${e.url && safeUrl(e.url) ? `href="${esc(safeUrl(e.url))}" target="_blank" rel="noopener noreferrer"` : ""} title="${esc(pxEvLabel(e))}" aria-label="${esc(pxEvLabel(e))}">${pxIc(PX_CALIC, "i mini")}${e.allDay ? "" : `<span class="tc-ct">${esc(typeof calShort === "function" ? calShort(calMinOf(e.start)) : e.start.slice(11, 16))}</span>`}<span class="gc-n">${esc(e.title)}</span></a>`;
function pxGcalToolbar() {
  const on = !!S.settings.gcalOverlay; const g = PX.gcal;
  return `<span class="gc-tools"><button class="chip btnchip ${on ? "on" : ""}" data-act="px-gcal-toggle" aria-pressed="${on}" title="Show events from Google Calendar (read-only)">${pxIc(PX_CALIC, "i mini")}Google Calendar</button>${on ? `<button class="btn sm" data-act="px-gcal-refresh" ${g.busy ? "disabled" : ""}>${ic("review")}${g.busy ? "Loading…" : "Refresh"}</button>${g.fetchedAt ? `<span class="muted gc-when">${esc(pxT("gcal.events", { count: g.events.length }))} · fetched ${esc(new Date(g.fetchedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }))}</span>` : ""}` : ""}</span>`;
}
AFTER.push(meta => {
  if (meta.kind !== "calendar") return;
  const root = $("#viewBody .tcal"); if (!root) return;
  const tools = root.querySelector(".tc-tools"); if (tools && !tools.querySelector(".gc-tools")) tools.insertAdjacentHTML("beforeend", pxGcalToolbar());
  if (PX.gcal.msg && S.settings.gcalOverlay) root.querySelector(".tc-bar").insertAdjacentHTML("afterend", `<p class="px-msg gc-msg" role="status">${esc(PX.gcal.msg)}</p>`);
  if (!pxAllEvents().length) return;
  const mode = root.dataset.mode;
  if (mode === "month") {
    root.querySelectorAll(".tc-cell[data-cal-drop]").forEach(cell => { const evs = pxEventsOn(cell.dataset.calDrop); const box = cell.querySelector(".tc-chips"); if (!evs.length || !box) return; box.insertAdjacentHTML("beforeend", evs.slice(0, 2).map(e => pxEvChip(e)).join("") + (evs.length > 2 ? `<span class="tc-more gc-more">+${esc(pxT("gcal.events", { count: evs.length - 2 }))}</span>` : "")); });
    const dl = root.querySelector(".tc-daylist"); const evs = pxEventsOn(calDay());
    if (dl && evs.length) dl.insertAdjacentHTML("beforeend", `<div class="gc-day"><div class="lbl">${pxIc(PX_CALIC, "i mini")}Google Calendar</div>${evs.map(e => pxEvChip(e, "gc-row")).join("")}</div>`);
  } else if (mode === "schedule") {
    const missing = [];
    const start = calDay(), end = addDays(start, 59);
    for (let d = start; d <= end; d = addDays(d, 1)) {
      const evs = pxEventsOn(d); if (!evs.length) continue;
      const sec = root.querySelector(`.tc-ag-day[data-day="${d}"] .list`);
      if (sec) sec.insertAdjacentHTML("beforeend", evs.map(e => pxEvChip(e, "gc-row")).join("")); else missing.push([d, evs]);
    }
    if (missing.length) root.querySelector(".tc-agenda").insertAdjacentHTML("beforeend", `<section class="gc-day"><div class="lbl">${pxIc(PX_CALIC, "i mini")}${esc(I7s("Other Google Calendar events"))}</div>${missing.map(([d, evs]) => evs.map(e => `<div class="gc-dated"><span class="muted mono">${esc(fmtDate(d))}</span>${pxEvChip(e, "gc-row")}</div>`).join("")).join("")}</section>`);
  } else {
    root.querySelectorAll(".tc-ad[data-cal-drop]").forEach(cell => { const evs = pxEventsOn(cell.dataset.calDrop).filter(e => e.allDay); if (evs.length) cell.insertAdjacentHTML("afterbegin", evs.map(e => pxEvChip(e)).join("")); });
    root.querySelectorAll("[data-cal-col]").forEach(col => {
      const d = col.dataset.calCol;
      pxEventsOn(d).filter(e => !e.allDay).forEach(e => {
        const sMin = e.start.slice(0, 10) < d ? 0 : calMinOf(e.start); const eMin = !e.end || e.end.slice(0, 10) > d ? 1440 : Math.max(sMin + 15, calMinOf(e.end) || sMin + 30);
        col.insertAdjacentHTML("beforeend", `<a class="gc-block" ${e.url && safeUrl(e.url) ? `href="${esc(safeUrl(e.url))}" target="_blank" rel="noopener noreferrer"` : ""} style="top:${sMin / 60 * CAL_HOUR}px;height:${Math.max(14, (eMin - sMin) / 60 * CAL_HOUR - 2)}px" title="${esc(pxEvLabel(e))}" aria-label="${esc(pxEvLabel(e))}">${pxIc(PX_CALIC, "i mini")}<span>${esc(e.title)}</span></a>`);
      });
    });
  }
});
document.addEventListener("pointerdown", e => { if (e.target.closest && e.target.closest(".gc-block,.gc-chip,.gc-row")) e.stopPropagation(); }, true);
function pxGcalSettingsHTML() {
  const g = PX.gcal;
  return `<p class="muted" style="margin:0;font-size:12px">Show events from your Google Calendar in Trellis's calendar views. They're read-only and open in Google Calendar. Trellis's own reminder events are left out.</p>
    <div class="fl-inline"><label class="switch"><input type="checkbox" data-act-change="px-gcal-toggle" ${S.settings.gcalOverlay ? "checked" : ""}><span>Show Google Calendar</span></label><button type="button" class="btn sm" data-act="px-gcal-refresh" ${g.busy ? "disabled" : ""}>${ic("review")}${g.busy ? "Loading…" : "Refresh"}</button></div>
    ${g.fetchedAt ? `<p class="muted" style="margin:0;font-size:12px">${esc(pxT("gcal.events", { count: g.events.length }))} loaded at ${esc(pxWhen(g.fetchedAt))}.</p>` : ""}${g.msg ? pxMsg(g.msg, "err") : ""}`;
}

/* ======================================================================
   8. SETTINGS SECTIONS
   ====================================================================== */
SETTINGS_SECTIONS.push(
  { id: "sync", title: () => pxT("settings.sync"), html: pxSyncHTML },
  { id: "appearance", title: () => pxT("settings.appearance"), html: () => {
    const d = S.settings.density || "comfortable";
    return `<div class="fl-grid"><label>${esc(pxT("ix.density"))}<select class="ctl" data-act-change="px-density">${DENSITIES.map(x => `<option value="${x}" ${d === x ? "selected" : ""}>${esc(pxT("density." + x))}</option>`).join("")}</select></label>
      ${typeof ixLangPickerHTML === "function" ? ixLangPickerHTML() : `<label>Language<select class="ctl" data-act-change="px-lang">${(typeof I18n !== "undefined" ? I18n.languages() : [{ code: "en", name: "English" }]).map(l => `<option value="${esc(l.code)}" ${(S.settings.language || "en") === l.code ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select></label>`}</div>
      <p class="muted" style="margin:0;font-size:12px">${esc(I7("densityKeys", "Press {keys} ({mac} on a Mac) to cycle list density.", { keys: "\u0001", mac: "\u0002" })).replace("\u0001", '<span class="kbd">Ctrl+Shift+C</span>').replace("\u0002", '<span class="kbd">⌘⇧C</span>')}</p>`;
  } },
  { id: "ai", title: () => pxT("settings.ai"), html: () => `${CAP.sample ? "" : `<p class="muted" style="margin:0;font-size:12px">${esc(I7s("AI features appear when this page can ask Claude (open it in claude.ai)."))}</p>`}
    <label class="switch"><input type="checkbox" data-act-change="px-ai-suggest" ${S.settings.aiSuggest ? "checked" : ""} ${CAP.sample ? "" : "disabled"}><span>${esc(I7s("Suggest while typing"))}<div class="sub">${esc(I7s("After you pause in quick add, suggest contexts, tags and a time estimate from the ones you already use. Nothing is applied until you click a suggestion."))}</div></span></label>
    ${DICT.ns && !DICT.hidden ? `<label class="switch"><input type="checkbox" data-act-change="px-dict-smart" ${S.settings.dictSmart ? "checked" : ""}><span>${esc(I7s("Smart parse dictation"))}<div class="sub">${esc(I7s("When you stop dictating into quick add, add the task straight away, reading dates, projects and priority from what you said."))}</div></span></label>` : ""}` },
  { id: "email", title: () => pxT("settings.email"), html: pxEmailHTML },
  { id: "gcal", title: () => pxT("settings.gcal"), html: pxGcalSettingsHTML },
);
ACT["px-ai-suggest"] = el => { S.settings.aiSuggest = !!el.checked; saveSettings(); };
ACT["px-lang"] = el => { S.settings.language = el.value; saveSettings(); if (typeof I18n !== "undefined") I18n.setLanguage(el.value); headKey = null; render(); pxRefresh(); };

/* language + quick-add mic after each render */
AFTER.push(() => {
  if (typeof I18n !== "undefined" && S.settings.language && I18n.lang !== S.settings.language) { I18n.setLanguage(S.settings.language); }
  pxDictInject(); pxSuggestRender();
});

addStyle(`
body.dens-compact .row{padding-top:5px;padding-bottom:5px;gap:8px}
body.dens-compact .row-meta{margin-top:1px;gap:2px 10px;font-size:11px}
body.dens-compact .row-meta > span:nth-child(n+5){display:none}
body.dens-compact .check{width:18px;height:18px}
body.dens-spacious .row{padding-top:15px;padding-bottom:15px}
body.dens-spacious .row-meta{margin-top:6px;gap:6px 14px}
.md-notes{border:1px solid var(--line);border-radius:10px;padding:8px 12px;background:var(--surface);overflow-wrap:anywhere;max-width:100%;overflow-x:auto}
.md-notes p,.md-notes ul,.md-notes ol,.md-notes blockquote,.md-notes pre{margin:6px 0}
.md-notes h1,.md-notes h2,.md-notes h3,.md-notes h4,.md-notes h5,.md-notes h6{font-family:var(--f-display);margin:.7em 0 .3em;line-height:1.25}.md-notes h1{font-size:1.6em}.md-notes h2{font-size:1.35em}.md-notes h3{font-size:1.15em}.md-notes h4{font-size:1em}.md-notes h5,.md-notes h6{font-size:.92em;text-transform:none}.md-notes h6{opacity:.8}
.md-notes ul,.md-notes ol{padding-left:22px}
.md-notes ul.md-tasks,.md-notes ul:has(> li > input[type=checkbox]){list-style:none;padding-left:4px}
.md-notes input[type=checkbox]{accent-color:var(--accent);margin:0 6px 0 0;vertical-align:-2px}
.md-notes code{font-family:var(--f-mono);font-size:12px;background:var(--surface-2);padding:1px 4px;border-radius:4px}
.md-notes pre{background:var(--surface-2);padding:8px;border-radius:8px;overflow-x:auto}
.md-notes pre code{background:none;padding:0}
.md-notes blockquote{border-left:3px solid var(--line);padding-left:10px;color:var(--muted)}
.md-notes a{color:var(--accent)}
.md-notes table{border-collapse:collapse;display:block;overflow-x:auto}
.md-notes td,.md-notes th{border:1px solid var(--line);padding:3px 6px}
.md-link{color:var(--accent);text-decoration:underline;text-underline-offset:2px}
.md-link.gone{color:var(--muted);text-decoration:line-through} .md-restore{padding:0 6px;font-size:11.5px;vertical-align:baseline}
.dict-btn.on{color:var(--p1);background:color-mix(in srgb,var(--p1) 12%,transparent)}
.dict-btn.on svg{animation:pxPulse 1.2s ease-in-out infinite}
@keyframes pxPulse{50%{opacity:.45}}
@media (prefers-reduced-motion: reduce){.dict-btn.on svg{animation:none}}
.dict-live{font-size:13px;color:var(--muted);font-style:italic;margin:6px 4px 0;overflow-wrap:anywhere}
.px-suggest{align-items:center}
.px-suggest .lbl{display:inline-flex;align-items:center;gap:4px}
.px-sugg{border-style:dashed}
.px-msg{margin:0;font-size:13px;padding:6px 10px;border-radius:8px;background:var(--surface-2);overflow-wrap:anywhere}
.px-msg.err{color:var(--warn);background:color-mix(in srgb,var(--warn) 10%,var(--surface))}
.px-msg.ok{color:var(--ok)}
.px-hist{font-size:12.5px} .px-hist ul{margin:6px 0 0;padding-left:18px} .px-hist li{margin:2px 0}
.px-enc{border:1px solid var(--line);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;margin:6px 0}
.px-enc .lbl{display:flex;align-items:center;gap:6px;font-weight:600} .px-enc .px-note{margin:0;font-size:12px} .px-enc-form{display:flex;flex-direction:column;gap:8px;margin:0}
.px-kv{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 12px;font-size:13px}
.px-kv span{color:var(--muted)} .px-kv b{font-weight:500;overflow-wrap:anywhere}
.px-devs{display:flex;flex-direction:column;gap:4px}
.px-dev{display:flex;align-items:center;gap:8px;font-size:13px;flex-wrap:wrap}
.gc-tools{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
.gc-when{font-size:12px}
.gc-msg{margin:-4px 0 10px}
.gc-chip{display:flex;align-items:center;gap:4px;width:100%;min-width:0;font-size:12px;line-height:1.3;padding:2px 5px;border-radius:5px;border:1px dashed var(--line);background:transparent;color:var(--muted);text-decoration:none}
.gc-chip .gc-n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.gc-chip:hover,.gc-row:hover,.gc-block:hover{color:var(--fg);border-color:var(--muted)}
.gc-more{font-size:11px;color:var(--muted)}
.gc-day{margin-top:10px;display:flex;flex-direction:column;gap:4px}
.gc-day .lbl{display:flex;align-items:center;gap:4px}
.gc-row{display:flex;align-items:center;gap:6px;padding:6px 8px;border:1px dashed var(--line);border-radius:8px;color:var(--muted);text-decoration:none;font-size:13px;min-width:0;overflow-wrap:anywhere}
.gc-dated{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.gc-block{position:absolute;left:1px;right:1px;z-index:0;display:flex;align-items:flex-start;gap:4px;overflow:hidden;padding:2px 5px;border-radius:6px;border:1px dashed var(--muted);background:color-mix(in srgb,var(--surface-2) 70%,transparent);color:var(--muted);font-size:11px;line-height:1.25;text-decoration:none}
.gc-block span{overflow:hidden;text-overflow:ellipsis}
@media (max-width:560px){.tc-cell .gc-chip{padding:0;height:6px;border:0;background:var(--muted);font-size:0;border-radius:3px;opacity:.5}.tc-cell .gc-chip svg{display:none}}
`);
