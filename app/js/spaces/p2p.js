/* Direct sync between devices, the start-up stub (docs/P2P-MULTIUSER-PLAN.md P4, P6; CONTRACT.md "Peer sync"). Off by default:
 * Settings → Sync → "Sync directly between devices (Labs)" (meta p2p.on); with it on, LIBS load on demand.
 *   TrellisP2P = {conf(), on(), load() → Promise<p2p-app.js>, ui() → Promise<the screens>, open()}
 * Loads at start-up (index.html). ACT: p2p-on, p2p-open. Registers: SETTINGS_SECTIONS, SETTINGS_CATEGORY_OF: p2p-direct.
 * Tests: test/p2p.smoke.js. */
"use strict";
const TrellisP2P = (() => {
  const W = typeof window === "object" && typeof TrellisStorage === "object" ? window : null;
  if (!W) return { conf: () => ({ on: false }), on: () => false };
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const T = k => LX("p2p." + k, k);
  const conf = () => { const c = TrellisStorage.meta.get("p2p", null); return plain(c) ? c : { on: false }; };
  const on = () => conf().on === true;
  const LIBS = [["lib/bytes.js", () => TrellisBytes], ["lib/roster.js", () => TrellisRoster], ["js/spaces/identity.js", () => TrellisIdentity], ["lib/peer-proto.js", () => TrellisPeerProto],
    ["lib/gc-mark.js", () => TrellisGcMark],
    ["js/spaces/peer-sync.js", () => TrellisPeerSync], ["js/spaces/peer-rtc.js", () => TrellisPeerRtc], ["lib/qr.js", () => TrellisQR],
    ["lib/p2p-rdv.js", () => TrellisRdv], ["js/spaces/p2p-signal.js", () => TrellisP2PSignal], ["js/spaces/p2p-lan.js", () => TrellisP2PLan], ["js/spaces/p2p-app.js", () => TrellisP2PApp], ["js/spaces/p2p-ui.js", () => TrellisP2PUI]];
  const got = f => { try { return !!f(); } catch (e) { return false; } }; // (an unloaded global throws)
  let loading = null, appP = null;
  /** Load a script by URL (async); rejects with the URL when it fails. */
  const script = src => new Promise((res, rej) => { const el = W.document.createElement("script"); el.src = src; el.async = true; el.onload = res; el.onerror = () => rej(new Error(src)); W.document.head.appendChild(el); });
  /** Load the direct-sync scripts (LIBS) in order, skipping those already present; one shared load, reset after a
   * failure. Resolves true when every global is there. (load() then waits on TrellisSync.useChannels(): sync-channels.js.) */
  function libs() {
    if (LIBS.every(x => got(x[1]))) return Promise.resolve(true);
    if (!loading) loading = LIBS.reduce((p, [src, has]) => p.then(() => (got(has) ? null : script(src))), Promise.resolve()).then(() => { if (!LIBS.every(x => got(x[1]))) throw new Error("p2p"); return true; }).catch(e => { loading = null; throw e; });
    return loading;
  }
  const load = () => appP || (appP = libs().then(() => TrellisSync.useChannels()).then(() => TrellisP2PApp.start()).catch(e => { appP = null; throw e; }));
  const ui = () => load().then(app => TrellisP2PUI.attach(app));
  const failed = () => { try { toast(T("loadFail")); } catch (e) { /* no view */ } };
  const open = () => ui().then(U => U.open(), failed);
  const status = () => (appP && typeof TrellisP2PApp === "object" && TrellisP2PApp.current ? TrellisP2PApp.current.statusLine() : "");
  /** Settings → Sync → direct sync (Labs): the help text, the Labs switch and, when on, the status line and the button
   * that opens the direct-sync screen. */
  function settingsHTML() {
    const c = conf();
    return `<p class="muted">${esc(T("help"))}</p>
      <label class="switch"><input type="checkbox" data-act-change="p2p-on" ${c.on ? "checked" : ""}><span>${esc(T("labs"))}</span></label>
      ${c.on ? `<p class="muted" data-p2p-status>${esc(status() || (c.gid ? T("idle") : T("noGroup")))}</p><div class="hstack"><button type="button" class="btn" data-act="p2p-open">${esc(T("open"))}</button></div>` : ""}`;
  }
  if (typeof SETTINGS_SECTIONS === "object" && SETTINGS_SECTIONS) {
    if (W.SETTINGS_CATEGORY_OF) W.SETTINGS_CATEGORY_OF["p2p-direct"] = "sync";
    SETTINGS_SECTIONS.push({ id: "p2p-direct", title: () => T("title"), html: () => settingsHTML() });
  }
  if (typeof ACT === "object" && ACT) {
    ACT["p2p-on"] = el => { TrellisStorage.meta.set("p2p", Object.assign({}, conf(), { on: !!el.checked })); if (el.checked && conf().gid) load().catch(() => {}); else if (!el.checked && appP) appP.then(a => a.lan && a.lan.stop()).catch(() => {}); /* P2P-09 */ try { scheduleRender(); } catch (e) { /* no view */ } };
    ACT["p2p-open"] = () => { open(); };
  }
  // in a group: register the channel once the app is up
  if (on() && conf().gid) { const t = setInterval(() => { if (typeof S === "object" && S.ready) { clearInterval(t); load().catch(() => {}); } }, 200); }
  return { conf, on, load, ui, open };
})();
if (typeof module === "object" && module) module.exports = TrellisP2P;
