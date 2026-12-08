/* Trellis direct sync between devices: the screens (prefix p2p; docs/P2P-MULTIUSER-PLAN.md 1.9, step P4). Loaded on demand
 * by js/spaces/p2p.js with js/spaces/p2p-app.js. One modal: create a group (the recovery code is shown once), join or answer by pasting
 * (or scanning, where the browser has a BarcodeDetector) the code another device shows, pairing and sync offers shown as
 * text and as a QR code (lib/qr.js), the fingerprint confirmations, the device list with Remove, unlocking the admin key
 * with the recovery code, the optional STUN server, "Connect automatically" (step P6), "On this network" (step P7a, in the apps:
 * the local-network switch, the group's devices found there, pairing a device there), and leaving the group. Names come
 * from other devices: every one goes through esc().
 * Loaded lazily (loaded by js/spaces/p2p.js). ACT: p2p-home, p2p-yes, p2p-no, p2p-pair, p2p-sync, p2p-copy, p2p-scan,
 * p2p-revoke, p2p-leave, form:p2p-create …. Tests: test/p2p.smoke.js, test/r15.smoke.js. */
"use strict";
const TrellisP2PUI = (() => {
  const T = (k, fb, v) => LX("p2p." + k, fb, v);
  const V = { app: null, view: "home", text: "", code: "", msg: "", err: "", confirm: null, busy: false, devs: [], admin: false, scan: null };
  const fp = kid => (String(kid || "").match(/.{1,5}/g) || []).join(" ");
  const errText = e => String((e && (e.message || e.code)) || e);
  const isOpen = () => !!document.querySelector("[data-p2p]");
  const show = html => { if (isOpen()) document.querySelector("[data-p2p]").innerHTML = html; else openModal(`<div class="p2p" data-p2p>${html}</div>`); };
  /** An SVG QR code of text (error correction M, at most version 25); empty when the text does not fit. */
  function qrHTML(text) {
    try { const q = TrellisQR.encode(text, { ecl: "M", maxVersion: 25 }); return `<div class="p2p-qr" data-p2p-qr="${q.version}" aria-hidden="true">${TrellisQR.toSvg(q, { scale: 4 })}</div>`; }
    catch (e) { return ""; }
  }
  const when = t => { if (!t) return T("never", "not seen yet"); try { return new Date(t).toLocaleString(); } catch (e) { return ""; } };
  /** A "Scan a QR code" button where the browser has BarcodeDetector and a camera API; empty otherwise. */
  const scanBtn = () => ("BarcodeDetector" in window && navigator.mediaDevices ? ` <button type="button" class="btn sm" data-act="p2p-scan">${esc(T("scan", "Scan a QR code"))}</button>` : "");
  /** A form (data-form form) with a textarea to paste a pairing code, placeholder ph and submit label. */
  const pasteForm = (form, ph, label) => `<form data-form="${form}" class="stack"><textarea class="ctl" name="code" rows="3" maxlength="4096" spellcheck="false" placeholder="${esc(ph)}" aria-label="${esc(ph)}"></textarea><div class="hstack"><button class="btn primary">${esc(label)}</button>${scanBtn()}</div></form>`;
  /** A read-only textarea with a code to hand to the other device, with a Copy button. */
  const outBox = text => `<textarea class="ctl" id="p2p-out" rows="4" readonly spellcheck="false">${esc(text)}</textarea><div class="hstack"><button type="button" class="btn sm" data-act="p2p-copy">${esc(T("copy", "Copy"))}</button></div>${qrHTML(text)}`;

  /** Re-read the group's devices and whether this device holds the admin key, then redraw. */
  async function refresh() {
    const a = V.app; if (!a) return;
    V.devs = await a.devices().catch(() => []); V.admin = await a.hasAdmin().catch(() => false);
    redraw();
  }
  /** The dialog's heading with the current error and message. */
  function headHTML() {
    let h = `<h2>${esc(T("title", "Sync directly between devices (Labs)"))}</h2>`;
    if (V.err) h += `<p class="p2p-err" role="alert" data-p2p-err>${esc(V.err)}</p>`;
    if (V.msg) h += `<p class="muted" role="status">${esc(V.msg)}</p>`;
    return h;
  }
  /** A pending add / join confirmation: both devices' fingerprints, Confirm and Cancel. */
  const askHTML = ask => `<div class="p2p-ask" data-p2p-ask="${esc(ask.kind)}"><h3>${esc(ask.kind === "add" ? T("confirmAdd", "Add this device to the group?") : T("confirmJoin", "Join this group?"))}</h3>
        ${ask.name ? `<p><b>${esc(ask.name)}</b></p>` : ""}
        <p>${esc(T("fpOther", "Fingerprint of the other device"))}: <code data-p2p-fp>${esc(fp(ask.fp))}</code></p>
        <p>${esc(T("fpMine", "Fingerprint of this device"))}: <code>${esc(fp(ask.mine))}</code></p>
        <p class="muted">${esc(T("fpCheck", "Check that the other device shows the same two fingerprints before you confirm."))}</p>
        <div class="hstack"><button type="button" class="btn primary" data-act="p2p-yes">${esc(T("yes", "Confirm"))}</button><button type="button" class="btn" data-act="p2p-no">${esc(T("no", "Cancel"))}</button></div></div>`;
  /** A new group's recovery code; the same 128 bits as 12 recovery words (js/security/recovery-phrase.js, FULL-ANYTYPE 103)
   * are filled in once they are worked out. Either form unlocks. */
  function codeHTML() {
    Promise.all([TrellisP2PApp.codeSecret(V.code), lzJS("security/recovery-phrase")]).then(([s]) => RecoveryPhrase.bytesToWords(s)).then(ws => { const el = document.querySelector("[data-p2p-words]"); if (el) el.textContent = ws.join(" "); }, () => {});
    return `<h3>${esc(T("codeT", "Recovery code"))}</h3><p><code class="p2p-code" data-p2p-code>${esc(V.code)}</code></p><p class="muted">${esc(LX("rp.p2p", "Or as 12 words:"))}</p><p><code class="p2p-code" data-p2p-words></code></p><p class="muted">${esc(T("codeHelp", "Write this code down and keep it somewhere safe; it is shown only once. Pairing or removing devices on a device that does not remember the admin key needs it."))}</p>
        <button type="button" class="btn primary" data-act="p2p-home">${esc(T("codeDone", "I've written it down"))}</button>`;
  }
  /** A pairing or sync offer to show the other device, with the form for the answer it gives back. */
  const offerHTML = () => `<h3>${esc(T("offerT", "Show this to the other device"))}</h3><p class="muted">${esc(T("offerHelp", "On the other device, open Devices and pairing and paste or scan this code; then paste the answer it shows here."))}</p>${outBox(V.text)}
        ${pasteForm("p2p-accept", T("answerPh", "Paste the answer here"), T("connect", "Connect"))}<button type="button" class="btn sm" data-act="p2p-home">${esc(T("no", "Cancel"))}</button>`;
  /** Step P7a: a pairing code for a new device on this network (no answer to paste back). */
  const lanOfferHTML = () => `<h3>${esc(T("offerT", "Show this to the other device"))}</h3><p class="muted">${esc(T("lanOfferHelp", "On the new device, open Devices and pairing and paste or scan this code: it finds this device on this network and connects."))}</p>${outBox(V.text)}
        <button type="button" class="btn sm" data-act="p2p-home">${esc(T("codeDone2", "Done"))}</button>`;
  /** The answer to another device's offer, to show to that device. */
  const answerHTML = () => `<h3>${esc(T("answerT", "Show this answer to the first device"))}</h3><p class="muted">${esc(T("answerHelp", "Paste or scan it on the device that showed the code; the connection starts once it does."))}</p>${outBox(V.text)}
        <button type="button" class="btn sm" data-act="p2p-home">${esc(T("no", "Cancel"))}</button>`;
  /** No group on this device yet: create one or join one. */
  const noGroupHTML = st => `<p class="muted">${esc(T("noGroup", "This device isn't in a direct-sync group yet."))}</p>${st.lastError ? `<p class="muted" data-p2p-last>${esc(T("lastErr", "The last connection ended: {code}", { code: st.lastError }))}</p>` : ""}
        <h3>${esc(T("createT", "Create a group"))}</h3><form data-form="p2p-create" class="stack"><div class="hstack"><input class="ctl" name="name" maxlength="100" placeholder="${esc(T("namePh", "Group name"))}" aria-label="${esc(T("namePh", "Group name"))}"><button class="btn primary">${esc(T("create", "Create"))}</button></div><label class="switch"><input type="checkbox" name="remember" data-p2p-remember><span>${esc(T("remember", "Remember the admin key on this device"))}</span></label><p class="muted">${esc(T("rememberHelp", "Off by default: once this page closes, pairing or removing a device needs the recovery code. On: anyone who can use this browser can pair and remove devices. The group's admin key can never be changed, so keep the code safe."))}</p></form>
        <h3>${esc(T("joinT", "Join a group"))}</h3>${pasteForm("p2p-answer", T("pastePh", "Paste the code the other device shows"), T("next", "Continue"))}`;
  /** The group's devices: name, fingerprint, state, and Remove (asked twice) for the other active ones. */
  const devicesHTML = () => `<h3>${esc(T("devicesT", "Devices"))}</h3><ul class="p2p-devs">` + V.devs.map(d => {
      const tag = d.me ? T("thisDevice", "this device") : d.status !== "active" ? T("removed", "removed") : d.connected ? T("connectedOne", "connected") : T("lastSeen", "last seen {when}", { when: when(d.seen) });
      const canRm = !d.me && d.status === "active";
      return `<li data-p2p-dev="${esc(d.kid)}" data-p2p-st="${esc(d.status)}"><b>${esc(d.name || fp(d.kid).slice(0, 11))}</b> <code class="muted">${esc(fp(d.kid))}</code> <span class="muted">${esc(tag)}</span>${canRm ? ` <button type="button" class="btn sm" data-act="p2p-revoke" data-v="${esc(d.kid)}">${esc(V.confirm === d.kid ? T("revokeQ", "Click again to remove {name}: it can no longer sync, and the group gets a new key.", { name: d.name || fp(d.kid).slice(0, 11) }) : T("revoke", "Remove"))}</button>` : ""}</li>`;
    }).join("") + `</ul>`;
  /** Step P6: automatic connections (js/spaces/p2p-signal.js). */
  function autoHTML(sg) {
    const line = !sg.on ? "" : sg.state === "listening" ? T("autoListen", "Listening for your devices through your sync server ({host}).", { host: sg.server || "" }) : sg.state === "peers" ? T("autoPeers", "No sync server is set up: devices find each other only through a device both are connected to.")
      : sg.state === "unsupported" ? T("autoNoRelay", "Your sync server does not relay signalling (TRELLIS_SYNC_SIGNAL is off): devices find each other only through a device both are connected to.") : sg.state === "offline" || sg.state === "denied" ? T("autoOffline", "Your sync server can't be reached or refused the request; trying again.") : T("autoWait", "Looking for your devices…");
    return `<h3>${esc(T("autoT", "Connect automatically"))}</h3><label class="switch"><input type="checkbox" data-act-change="p2p-auto" ${sg.on ? "checked" : ""}><span>${esc(T("auto", "Find my paired devices and reconnect while the app is open"))}</span></label>${line ? `<p class="muted" data-p2p-auto="${esc(sg.state)}">${esc(line)}</p>` : ""}<p class="muted">${esc(T("autoHelp", "Paired devices find each other through your sync server (if it relays signalling) or a device both are connected to: no code to copy. The server passes on only sealed messages it can't read, never your data, device names or network addresses. Removed devices can no longer find the group."))}</p>`;
  }
  /** Step P7a: the local network (js/spaces/p2p-lan.js). */
  function lanHTML(ln) {
    let h = `<h3>${esc(T("lanT", "On this network"))}</h3><label class="switch"><input type="checkbox" data-act-change="p2p-lan" ${ln.on ? "checked" : ""}><span>${esc(T("lan", "Find my paired devices on this network and sync with them"))}</span></label><p class="muted" data-p2p-lan-fw>${esc(T("lanFirewall", "Your computer may ask whether Trellis may accept connections on this network; allow it, or devices can't reach this one."))}</p>`;
    if (ln.on) h += ln.found.length ? `<ul class="p2p-devs" data-p2p-lan-list>` + ln.found.map(d => `<li data-p2p-lan="${esc(d.kid)}"><b>${esc(d.name || fp(d.kid).slice(0, 11))}</b> <code class="muted">${esc(fp(d.kid))}</code> ${d.connected ? `<span class="muted">${esc(T("connectedOne", "connected"))}</span>` : `<button type="button" class="btn sm" data-act="p2p-lan-go" data-v="${esc(d.handle)}">${esc(T("connect", "Connect"))}</button>`}</li>`).join("") + `</ul>`
      : `<p class="muted" data-p2p-lan-none>${esc(T("lanNone", "No device of this group found on this network yet."))}</p>`;
    h += `<div class="hstack"><button type="button" class="btn" data-act="p2p-lanpair">${esc(T("lanPair", "Pair a new device on this network"))}</button></div><p class="muted">${esc(T("lanHelp", "Devices of this group on the same network find each other and sync with no server. Other devices on the network see only that a Trellis app is there, not which one or whose."))}</p>`;
    return h;
  }
  /** The group's page: status, devices, pairing, the admin key, the STUN server, automatic and local-network connections, Leave. */
  function groupHTML(a, st) {
    const c = a.conf();
    let h = `<p data-p2p-line>${esc(a.statusLine())}</p>`;
    if (st.lastError) h += `<p class="muted" data-p2p-last>${esc(T("lastErr", "The last connection ended: {code}", { code: st.lastError }))}</p>`;
    if (Object.keys(st.withheld).length) h += `<p class="p2p-err" role="note" data-p2p-withheld>${esc(T("withheld", "Some changes another device holds back have not arrived yet; connect to more of your devices."))}</p>`;
    h += devicesHTML();
    h += `<div class="hstack"><button type="button" class="btn primary" data-act="p2p-sync">${esc(T("syncWith", "Connect to a paired device"))}</button><button type="button" class="btn" data-act="p2p-pair">${esc(T("pair", "Pair a new device"))}</button></div>`;
    h += `<h3>${esc(T("answerDev", "Answer another device"))}</h3>${pasteForm("p2p-answer", T("pastePh", "Paste the code the other device shows"), T("next", "Continue"))}`;
    h += `<h3>${esc(T("adminT", "Admin key"))}</h3>` + (V.admin ? `<p class="muted" data-p2p-admin>${esc(T("adminOn", "The admin key is unlocked on this device."))}</p>`
      : `<form data-form="p2p-unlock" class="stack"><input class="ctl" name="code" autocomplete="off" spellcheck="false" placeholder="${esc(T("unlockPh", "Recovery code"))}" aria-label="${esc(T("unlockPh", "Recovery code"))}"><label class="switch"><input type="checkbox" name="remember"><span>${esc(T("remember", "Remember the admin key on this device"))}</span></label><button class="btn">${esc(T("unlock", "Unlock"))}</button></form>`);
    h += `<h3>${esc(T("stunT", "STUN server (optional)"))}</h3><form data-form="p2p-stun" class="hstack"><input class="ctl" name="stun" maxlength="200" value="${esc(c.stun || "")}" placeholder="stun:stun.example.org:3478" aria-label="${esc(T("stunT", "STUN server (optional)"))}"><button class="btn sm">${esc(T("save", "Save"))}</button></form><p class="muted">${esc(T("stunHelp", "Empty by default: devices then connect only on the same network. A STUN server lets them connect across some networks, and it sees your devices' IP addresses."))}</p>`;
    const sg = a.signal ? a.signal.status() : null; if (sg) h += autoHTML(sg);
    const ln = a.lan && a.lan.available ? a.lan.status() : null; if (ln) h += lanHTML(ln);
    h += `<p><button type="button" class="btn sm" data-act="p2p-leave">${esc(V.confirm === "leave" ? T("leaveQ", "Click again to leave: this device stops syncing directly; its data stays.") : T("leave", "Leave the group on this device"))}</button></p>`;
    return h;
  }
  /** Draw the direct-sync dialog for the current state: the heading with errors and messages, then a pending add / join
   * confirmation, else the open view (recovery code, pairing codes as text and QR), else the group's page (or the page of a
   * device with no group). Does nothing when the dialog is closed. */
  function redraw() {
    if (!isOpen()) return;
    const a = V.app, st = a.status();
    const body = a.ask ? askHTML(a.ask) : V.view === "code" ? codeHTML() : V.view === "offer" ? offerHTML() : V.view === "lanoffer" ? lanOfferHTML() : V.view === "answer" ? answerHTML() : !st.group ? noGroupHTML(st) : groupHTML(a, st);
    show(headHTML() + body);
  }
  /** Run an async UI action once at a time: clears the message, shows a thrown error as text, then refreshes; then(r)
   * gets the result. */
  const busy = async (fn, then) => {
    if (V.busy) return; V.busy = true; V.err = ""; V.msg = "";
    try { const r = await fn(); if (then) then(r); } catch (e) { V.err = errText(e); } finally { V.busy = false; await refresh(); }
  };
  function open() { V.view = "home"; V.err = ""; V.msg = ""; V.confirm = null; openModal(`<div class="p2p" data-p2p></div>`); return refresh().then(() => U); }
  function stopScan() { if (V.scan) { try { V.scan.stream.getTracks().forEach(t => t.stop()); } catch (e) { /* stopped */ } V.scan = null; } }
  /** Scan a QR code with the camera (BarcodeDetector) into the nearest code box. */
  async function scan(el) {
    const form = el.closest("form"); const box = form && form.querySelector("textarea[name=code]"); if (!box) return;
    stopScan();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const video = document.createElement("video"); video.playsInline = true; video.muted = true; video.srcObject = stream; video.className = "p2p-video"; form.appendChild(video); await video.play();
      const det = new window.BarcodeDetector({ formats: ["qr_code"] }); V.scan = { stream }; const t0 = Date.now();
      while (V.scan && Date.now() - t0 < 60000) {
        const found = await det.detect(video).catch(() => []);
        const hit = found.find(f => typeof f.rawValue === "string" && /^TRELLIS-P2P:/i.test(f.rawValue));
        if (hit) { box.value = hit.rawValue.slice(0, 4096); break; }
        await new Promise(r => setTimeout(r, 250));
      }
      video.remove();
    } catch (e) { V.err = errText(e); redraw(); }
    stopScan();
  }
  ACT["p2p-home"] = () => { if (V.view === "offer") V.app.cancel(); V.view = "home"; V.text = ""; V.code = ""; refresh(); };
  ACT["p2p-yes"] = () => { V.view = "home"; V.app.reply(true); };
  ACT["p2p-no"] = () => { V.view = "home"; V.app.reply(false); };
  ACT["p2p-pair"] = () => busy(() => V.app.pairOffer(), t => { V.view = "offer"; V.text = t; });
  ACT["p2p-sync"] = () => busy(() => V.app.syncOffer(), t => { V.view = "offer"; V.text = t; });
  ACT["p2p-copy"] = () => { const i = document.getElementById("p2p-out"); if (!i) return; const done = () => toast(T("copied", "Copied.")); if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(i.value).then(done, () => i.select()); else i.select(); };
  ACT["p2p-scan"] = el => { scan(el); };
  ACT["p2p-revoke"] = (el, e, c) => { if (V.confirm !== c.v) { V.confirm = c.v; redraw(); return; } V.confirm = null; busy(() => V.app.revoke(c.v), () => { V.msg = T("revoked", "Removed. The group has a new key."); }); };
  ACT["p2p-leave"] = () => { if (V.confirm !== "leave") { V.confirm = "leave"; redraw(); return; } V.confirm = null; busy(() => V.app.leave()); };
  ACT["form:p2p-create"] = f => busy(() => V.app.create(f.name.value.trim(), { rememberAdmin: !!(f.remember && f.remember.checked) }), r => { V.view = "code"; V.code = r.code; }); // R15-05: off unless ticked
  ACT["form:p2p-answer"] = f => busy(() => V.app.answer(f.code.value), t => { if (t === null) { V.view = "home"; V.msg = T("lanJoining", "Looking for the other device on this network…"); return; } V.view = "answer"; V.text = t; }); // (null: a local-network pairing code, step P7a)
  ACT["p2p-lan"] = el => busy(() => V.app.lan.set(!!el.checked));
  ACT["p2p-lan-go"] = (el, e, c) => busy(() => V.app.lan.connect(c.v), () => { V.msg = T("connecting", "Connecting…"); });
  ACT["p2p-lanpair"] = () => busy(() => V.app.lan.pairOffer(), t => { V.view = "lanoffer"; V.text = t; });
  ACT["form:p2p-accept"] = f => busy(() => V.app.accept(f.code.value), () => { V.view = "home"; V.text = ""; V.msg = T("connecting", "Connecting…"); });
  ACT["form:p2p-unlock"] = f => busy(() => V.app.unlockAdmin(f.code.value, !!(f.remember && f.remember.checked)), () => { V.msg = T("adminOn", "The admin key is unlocked on this device."); });
  ACT["p2p-auto"] = el => { if (V.app.signal) V.app.signal.set(!!el.checked); };
  ACT["form:p2p-stun"] = f => busy(async () => V.app.setStun(f.stun.value));
  const U = { open, refresh, V };
  return {
    attach(app) {
      if (V.app !== app) { V.app = app; app.on(() => { if (isOpen()) refresh(); else stopScan(); }); }
      return U;
    },
  };
})();
if (typeof module === "object" && module) module.exports = TrellisP2PUI;
