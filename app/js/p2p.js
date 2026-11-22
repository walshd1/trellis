/* Trellis direct sync between devices, the start-up stub (docs/P2P-MULTIUSER-PLAN.md Feature 1, step P4; CONTRACT.md "Peer
 * sync"). Prefix p2p. Off by default: this file only adds Settings → Sync → "Sync directly between devices (Labs)" with its
 * switch (device meta p2p.on). Nothing else loads or runs unless the switch is on: then the pairing screens and the engine
 * load on demand (lib/roster.js, js/identity.js, lib/peer-proto.js, lib/gc-mark.js, js/peer-sync.js, js/peer-rtc.js, lib/qr.js,
 * js/p2p-app.js, js/p2p-ui.js), and a device that already belongs to a group registers its sync channel after start-up.
 *   TrellisP2P = {conf(), on(), load() → Promise<the app (js/p2p-app.js)>, ui() → Promise<the screens>, open()} */
"use strict";
const TrellisP2P = (() => {
  const W = typeof window === "object" && typeof TrellisStorage === "object" ? window : null;
  if (!W) return { conf: () => ({ on: false }), on: () => false };
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const T = (k, fb, v) => LX("p2p." + k, fb, v);
  const conf = () => { const c = TrellisStorage.meta.get("p2p", null); return plain(c) ? c : { on: false }; };
  const on = () => conf().on === true;
  const LIBS = [["lib/roster.js", () => typeof TrellisRoster === "object"], ["js/identity.js", () => typeof TrellisIdentity === "object"], ["lib/peer-proto.js", () => typeof TrellisPeerProto === "object"],
    ["lib/gc-mark.js", () => typeof TrellisGcMark === "object"],
    ["js/peer-sync.js", () => typeof TrellisPeerSync === "object"], ["js/peer-rtc.js", () => typeof TrellisPeerRtc === "object"], ["lib/qr.js", () => typeof TrellisQR === "object"],
    ["js/p2p-app.js", () => typeof TrellisP2PApp === "object"], ["js/p2p-ui.js", () => typeof TrellisP2PUI === "object"]];
  let loading = null, appP = null;
  const script = src => new Promise((res, rej) => { const el = W.document.createElement("script"); el.src = src; el.async = true; el.onload = res; el.onerror = () => rej(new Error(src)); W.document.head.appendChild(el); });
  function libs() {
    if (LIBS.every(x => x[1]())) return Promise.resolve(true);
    if (!loading) loading = LIBS.reduce((p, [src, has]) => p.then(() => (has() ? null : script(src))), Promise.resolve()).then(() => { if (!LIBS.every(x => x[1]())) throw new Error("p2p"); return true; }).catch(e => { loading = null; throw e; });
    return loading;
  }
  /** The engine (js/p2p-app.js), started once. */
  const load = () => appP || (appP = libs().then(() => TrellisP2PApp.start()).catch(e => { appP = null; throw e; }));
  const ui = () => load().then(app => TrellisP2PUI.attach(app));
  const failed = () => { try { toast(T("loadFail", "The direct-sync screens could not load.")); } catch (e) { /* no view */ } };
  const open = () => ui().then(U => U.open(), failed);
  const status = () => (appP && typeof TrellisP2PApp === "object" && TrellisP2PApp.current ? TrellisP2PApp.current.statusLine() : "");
  function settingsHTML() {
    const c = conf();
    return `<p class="muted">${esc(T("help", "Sync this library straight between your own devices, with no server in between: pair a device once by showing a code on one and pasting or scanning it on the other; afterwards each sync needs a fresh code pair while both devices are on the same network."))}</p>
      <label class="switch"><input type="checkbox" data-act-change="p2p-on" ${c.on ? "checked" : ""}><span>${esc(T("labs", "Turn on direct sync between devices (experimental)"))}</span></label>
      ${c.on ? `<p class="muted" data-p2p-status>${esc(status() || (c.gid ? T("idle", "Paired; not connected right now.") : T("noGroup", "This device isn't in a direct-sync group yet.")))}</p><div class="hstack"><button type="button" class="btn" data-act="p2p-open">${esc(T("open", "Devices and pairing"))}</button></div>` : ""}`;
  }
  if (typeof SETTINGS_SECTIONS === "object" && SETTINGS_SECTIONS) {
    if (W.SETTINGS_CATEGORY_OF) W.SETTINGS_CATEGORY_OF["p2p-direct"] = "sync";
    SETTINGS_SECTIONS.push({ id: "p2p-direct", title: () => T("title", "Sync directly between devices (Labs)"), html: () => settingsHTML() });
  }
  if (typeof ACT === "object" && ACT) {
    ACT["p2p-on"] = el => { TrellisStorage.meta.set("p2p", Object.assign({}, conf(), { on: !!el.checked })); if (el.checked && conf().gid) load().catch(() => {}); try { scheduleRender(); } catch (e) { /* no view */ } };
    ACT["p2p-open"] = () => { open(); };
  }
  // a device in a group with the switch on: its channel is registered once the app is up (syncNow then runs it)
  if (on() && conf().gid) { const t = setInterval(() => { if (typeof S === "object" && S.ready) { clearInterval(t); load().catch(() => {}); } }, 200); }
  return { conf, on, load, ui, open };
})();
if (typeof module === "object" && module) module.exports = TrellisP2P;
