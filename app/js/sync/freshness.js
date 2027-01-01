/* Sync freshness: last confirmed writes per device, the server's own claims, heartbeats and withholding warnings (prefix sfr,
 * strings sfr.*, locales/lazy.json; docs/SECURITY-MODEL.md section 5 "Withholding and freezing"; CONTRACT.md "Freshness signals").
 * Lazy: js/sync/sync-settings.js loads it before a sync runs (Layers "sync:prepare") and when Settings → Sync is drawn.
 * A classic script and a CommonJS module (the pure part, SyncFresh.core, is what test/sync-freshness.test.js checks).
 *
 * Evidence (device meta "syncFresh"): only what the library's own keyring (SyncEnc.ring, js/sync/sync.js cfg.fresh) opened and
 * authenticated counts: an envelope's sealed {deviceId, ctr} and its sealed "fr" mark, a sealed batch's "fr" mark. The server's
 * words (the device list's lastSeenAt, plain snapshots' savedAt) are kept apart and shown as the server's claims.
 * The "fr" mark, sealed into every envelope and batch this device writes: {v: 1, d: sync device id, s: server device id,
 * n: name, c: counter (max(last + 1, now): the write time on this device's clock), p: when this device last pulled,
 * k: {device id: counter} the newest counters it holds for other devices (at most 32; relayed evidence, still sealed)}.
 * Heartbeat: a device that writes nothing for beatEvery(threshold) (at most 12 h) seals an empty batch with its mark (delta
 * sync; a snapshot exchange writes at every sync anyway), so an active device is never silent for long.
 * Signals (assess): "silent" (the server says device X synced recently, no authenticated write or heartbeat from X for longer
 * than the threshold); "frozen" (no server claim: X used to beat regularly, this device kept syncing, X's counter stays);
 * "own" (another device's sealed mark says it pulled after one of this device's acknowledged writes, yet holds an older
 * counter for this device: the write never reached it). Each warning shows once per incident in Settings → Sync's status
 * area (statusHTML) until dismissed; nothing leaves the device but the mark inside existing sealed channels.
 * API: SyncFresh = {hook(kind, info), synced(ok), statusHTML(), sectionHTML(), title(), state(), assess(), core, rot}. */
"use strict";
const SyncFresh = (() => {
  const DAY = 864e5, HOUR = 36e5, MAX_K = 32, MAX_ACKS = 40, MAX_SYNCS = 40, ID_RE = /^[\w.:-]{1,64}$/;
  const plain = o => Object.prototype.toString.call(o) === "[object Object]"; // a JSON object (not an array, not null)
  const num = v => (typeof v === "number" && isFinite(v) && v > 0 ? v : 0);
  const okId = v => typeof v === "string" && ID_RE.test(v);

  /* ---------- the pure part (SyncFresh.core) ---------- */
  /** The warning threshold in ms from the device's setting {days, ms} (ms: tests only); default 3 days. */
  function thresholdOf(cfg) {
    const c = plain(cfg) ? cfg : {};
    if (num(c.ms)) return Math.max(1000, c.ms);
    const d = Number(c.days); return (Number.isFinite(d) && d >= 1 && d <= 30 ? d : 3) * DAY;
  }
  /** How often an otherwise idle device seals its heartbeat: a third of the threshold, at most 12 hours. */
  const beatEvery = T => Math.min(12 * HOUR, Math.max(1000, Math.floor(T / 3)));
  /** The clock-skew and in-flight margin for "pulled after this write": a sixth of the threshold, at most an hour. */
  const margin = T => Math.min(HOUR, Math.floor(T / 6));
  /** A clean state from whatever device meta holds (unknown fields dropped, bounded). */
  function norm(s) {
    const o = plain(s) ? s : {};
    const ev = {}; if (plain(o.ev)) Object.entries(o.ev).slice(0, 256).forEach(([id, e]) => { if (okId(id) && plain(e) && num(e.c)) ev[id] = { c: e.c, got: num(e.got), via: e.via === "r" ? "r" : "d", s: okId(e.s) ? e.s : "", n: typeof e.n === "string" ? e.n.slice(0, 80) : "", beats: num(e.beats), gap: num(e.gap) }; });
    const views = {}; if (plain(o.views)) Object.entries(o.views).slice(0, 256).forEach(([id, v]) => { if (okId(id) && plain(v)) views[id] = { me: num(v.me), p: num(v.p), c: num(v.c), got: num(v.got) }; });
    const acks = Array.isArray(o.acks) ? o.acks.filter(a => plain(a) && num(a.c) && num(a.at)).slice(-MAX_ACKS) : [];
    const srv = plain(o.srv) && Array.isArray(o.srv.list) ? { at: num(o.srv.at), list: o.srv.list.filter(d => plain(d) && okId(d.id)).slice(0, 256) } : null;
    const dismissed = {}; if (plain(o.dismissed)) Object.entries(o.dismissed).slice(-200).forEach(([k, t]) => { if (num(t)) dismissed[String(k).slice(0, 200)] = t; });
    return { c: num(o.c), pend: num(o.pend), acks, ev, views, srv, syncs: Array.isArray(o.syncs) ? o.syncs.filter(num).slice(-MAX_SYNCS) : [], since: num(o.since), last: num(o.last), dismissed };
  }
  /** The mark to seal into this device's next write (me: {id, srv, name}); st.c moves on and the write waits for its
   * acknowledgement (ack). The relayed counters are the newest held, at most MAX_K. → {st, fr}. */
  function seal(st, me, now) {
    const c = Math.max(st.c + 1, Math.floor(now)); st.c = c; st.pend = c;
    const k = {}; Object.entries(st.ev).filter(([id]) => id !== me.id).sort((a, b) => b[1].c - a[1].c).slice(0, MAX_K).forEach(([id, e]) => { k[id] = e.c; });
    const fr = Object.assign({ v: 1, d: me.id, c, p: st.last || 0, k }, okId(me.srv) ? { s: me.srv } : {}, me.name ? { n: String(me.name).slice(0, 40) } : {});
    return { st, fr };
  }
  /** The server stored the write sealed last: remember its counter with the time (a short history, for "own"). */
  function ack(st, now) {
    if (!st.pend) return st;
    st.acks = st.acks.concat({ c: st.pend, at: Math.floor(now) }).slice(-MAX_ACKS); st.pend = 0; return st;
  }
  /** Newer evidence c for device id (via "d" its own write, "r" relayed in another device's mark). A counter from more than
   * a day in the future (a broken clock) is refused. */
  function bump(st, id, c, via, now, extra) {
    if (!okId(id) || !num(c) || c > now + DAY) return false;
    const e = st.ev[id] || { c: 0, got: 0, via: "d", s: "", n: "", beats: 0, gap: 0 };
    if (extra && okId(extra.s)) e.s = extra.s; if (extra && typeof extra.n === "string" && extra.n) e.n = extra.n.slice(0, 80);
    if (c > e.c) { e.gap = e.c ? c - e.c : 0; e.beats++; e.c = c; e.got = Math.floor(now); e.via = via; }
    st.ev[id] = e; return true;
  }
  /** Evidence from something the keyring opened and authenticated (info: {deviceId, ctr, fr} of a v2 envelope, or {fr} of a
   * sealed batch). The writer is the envelope's sealed deviceId (its mark must name the same device) or the batch mark's d.
   * This device's own copies add nothing. → whether anything was taken. */
  function take(st, me, info, now) {
    if (!plain(info)) return false;
    let fr = plain(info.fr) && info.fr.v === 1 && okId(info.fr.d) && num(info.fr.c) ? info.fr : null;
    const env = typeof info.deviceId === "string" && info.deviceId;
    if (env && fr && fr.d !== info.deviceId) fr = null; // a mark naming another writer than the envelope: not used
    const who = env || (fr && fr.d); if (!okId(who)) return false;
    st.last = Math.max(st.last, Math.floor(now));
    if (who === me.id) return false;
    const c = fr ? fr.c : num(info.ctr); if (!c) return false;
    bump(st, who, c, "d", now, fr ? { s: fr.s, n: fr.n } : null);
    if (fr && plain(fr.k)) {
      Object.entries(fr.k).slice(0, 64).forEach(([id, v]) => { if (id !== me.id && id !== who) bump(st, id, num(v), "r", now); });
      st.views[who] = { me: num(fr.k[me.id]), p: num(fr.p), c: fr.c, got: Math.floor(now) };
    }
    return true;
  }
  /** The server's device list (GET /v1/devices) as claims in this device's time: the list's own entry for this device was
   * stamped at this request, so each other device's lastSeenAt is taken as an age against it (no trust in the server's clock). */
  function server(st, list, now) {
    if (!Array.isArray(list)) return st;
    const t = d => Date.parse((d && d.lastSeenAt) || "") || 0;
    const mine = list.find(d => d && d.current), ref = mine && t(mine);
    st.srv = { at: Math.floor(now), list: list.filter(d => plain(d) && okId(d.id)).slice(0, 256).map(d => ({ id: d.id, name: String(d.name || "").slice(0, 80), current: !!d.current,
      seen: t(d) ? Math.floor(ref ? now - Math.max(0, ref - t(d)) : t(d)) : 0, created: Date.parse(d.createdAt || "") ? Math.floor(ref ? now - Math.max(0, ref - Date.parse(d.createdAt)) : Date.parse(d.createdAt)) : 0 })) };
    return st;
  }
  /** One sync ended well (its time is kept, a short history). */
  function synced(st, now) { st.syncs = st.syncs.concat(Math.floor(now)).slice(-MAX_SYNCS); st.last = Math.max(st.last, Math.floor(now)); if (!st.since) st.since = Math.floor(now); return st; }
  /** Whether an idle device should seal its heartbeat now: nothing of its own was acknowledged for beatEvery(T). */
  const beatDue = (st, T, now) => { const a = st.acks[st.acks.length - 1]; return !a || now - a.at >= beatEvery(T); };
  /** The devices and the open incidents. opt: {me: {id, srv}, T, now, e2e (the library is end-to-end encrypted here),
   * plainDevs ([{deviceId, deviceName, savedAt}]: the server's word, for a library without encryption)}.
   * → {rows: [{id, srv, name, auth, via, claim, plainAt}], incidents: [{id, kind, name, auth, claim, ack, syncs}]}. */
  function assess(st, opt) {
    const { me, T, now } = opt; const rows = []; const out = [];
    const srvFresh = st.srv && now - st.srv.at < 2 * T ? st.srv : null;
    const byS = {}; Object.entries(st.ev).forEach(([id, e]) => { if (e.s) byS[e.s] = id; });
    const used = new Set();
    (srvFresh ? srvFresh.list : []).forEach(d => {
      if (d.current || (me.srv && d.id === me.srv)) return;
      const id = byS[d.id] || ""; const e = id ? st.ev[id] : null; if (id) used.add(id);
      rows.push({ id, srv: d.id, name: d.name || (e && e.n) || "", auth: e ? Math.min(e.c, now) : 0, via: e ? e.via : "", claim: d.seen, created: d.created, e });
    });
    Object.entries(st.ev).forEach(([id, e]) => { if (!used.has(id) && id !== me.id) rows.push({ id, srv: e.s, name: e.n, auth: Math.min(e.c, now), via: e.via, claim: 0, created: 0, e }); });
    if (!opt.e2e) (opt.plainDevs || []).forEach(p => { if (!plain(p) || p.deviceId === me.id) return; const r = rows.find(x => x.id === p.deviceId); const at = num(p.savedAt); if (r) r.plainAt = at; else rows.push({ id: String(p.deviceId || ""), srv: "", name: String(p.deviceName || ""), auth: 0, via: "", claim: 0, created: 0, plainAt: at, e: null }); });
    if (opt.e2e) {
      rows.forEach(r => {
        const label = r.name || r.id || r.srv;
        if (r.claim) { // (a) the server says it synced recently; nothing authenticated from it for longer than the threshold
          const known = r.auth || (r.created && now - r.created > T && st.since && now - st.since > T ? 0 : -1);
          if (known >= 0 && now - r.claim < T && r.claim - r.auth > T) out.push({ id: "silent:" + r.srv + ":" + r.auth, kind: "silent", name: label, auth: r.auth, claim: r.claim });
        } else if (r.e && !srvFresh) { // no server claim to compare with: a device that beat regularly has gone still while this one kept syncing
          const e = r.e, after = st.syncs.filter(t => t > e.got);
          if (e.beats >= 2 && e.gap && e.gap <= 2 * beatEvery(T) && now - r.auth > T && after.length >= 3 && after[after.length - 1] - after[0] >= T / 2)
            out.push({ id: "frozen:" + r.id + ":" + e.c, kind: "frozen", name: label, auth: r.auth, syncs: after.length });
        }
      });
      // (b) this device's own writes: another device pulled well after one was acknowledged, yet its sealed mark lacks it
      const m = margin(T);
      for (const [id, v] of Object.entries(st.views)) {
        const miss = st.acks.filter(a => v.p > a.at + m && v.me < a.c && now - a.at < 4 * T); if (!miss.length) continue;
        const e = st.ev[id]; const a = miss[miss.length - 1];
        out.push({ id: "own:" + id + ":" + miss[0].c, kind: "own", name: (e && e.n) || (rows.find(r => r.id === id) || {}).name || id, ack: a.at, auth: v.c });
      }
    }
    return { rows, incidents: out.filter(i => !st.dismissed[i.id]) };
  }
  const core = { thresholdOf, beatEvery, margin, norm, seal, ack, take, server, synced, beatDue, assess, bump };

  /* ---------- the app part (needs the page) ---------- */
  if (typeof TrellisStorage === "undefined") return { core };
  const M = () => TrellisStorage.meta;
  const T_ = LXP("sfr.");
  let st = norm(M().get("syncFresh", null)); let dirty = false, saveT = 0;
  const save = () => { dirty = true; if (!saveT) saveT = setTimeout(() => { saveT = 0; if (dirty) { dirty = false; M().set("syncFresh", st); } }, 50); };
  const cfg = () => M().get("syncFreshCfg", {}) || {};
  const T = () => thresholdOf(cfg());
  const devCfg = () => (typeof TrellisDevices === "object" && TrellisDevices ? TrellisDevices.cfg() : M().get("w5dServer", {}) || {});
  /** This device: its sync device id, its server device id (w5dServer.deviceId) and its name (sealed in its mark). */
  const me = () => ({ id: TrellisStorage.deviceId(), srv: devCfg().deviceId || "", name: String(M().get("deviceName", "") || (typeof defaultDeviceName === "function" ? defaultDeviceName() : "")).slice(0, 40) });
  const e2e = () => typeof SyncEnc === "object" && !!SyncEnc.state().on;
  /** The keyring's hook (SyncEnc.ring cfg.fresh): "seal" → the mark to seal; "open" → evidence; "ack" → the write was
   * stored; "due" → whether an idle device should send its heartbeat. Never throws into a sync. */
  function hook(kind, info) {
    const now = Date.now();
    if (kind === "seal") { const r = seal(st, me(), now); save(); const rot = api.rot && api.rot.record(); return rot ? Object.assign(r.fr, { rot }) : r.fr; } // rot: the signed key changes (js/sync/sync-rot.js)
    if (kind === "ack") { ack(st, now); save(); return undefined; }
    if (kind === "due") return beatDue(st, T(), now);
    if (kind === "open") { if (take(st, me(), info, now)) save(); return undefined; }
    return undefined;
  }
  let listAt = 0;
  /** After a sync (js/sync/sync-settings.js Hooks "sync:after"): a success is noted, the server's device list is read when
   * due (at most every min(6 h, threshold / 3), only with a device credential of its own), Settings redraws when the
   * warnings changed. */
  async function afterSync(ok) {
    const before = JSON.stringify(assess(st, opts()).incidents.map(i => i.id));
    if (ok) { synced(st, Date.now()); save(); }
    const c = devCfg(), prov = (M().get("sync", {}) || {}).provider;
    if (ok && prov === "selfhosted-web" && c.url && c.token && c.deviceId && Date.now() - Math.max(listAt, (st.srv && st.srv.at) || 0) >= Math.min(6 * HOUR, T() / 3)) {
      listAt = Date.now();
      try {
        const r = await fetch(String(c.url).replace(/(?<!\/)\/+$/, "") + "/v1/devices", { headers: { Authorization: "Bearer " + c.token }, cache: "no-store" });
        if (r.ok) { const j = SafeJSON.or(await r.text(), null, { maxBytes: 1048576, maxDepth: 8 }); if (j && Array.isArray(j.devices)) { server(st, j.devices, Date.now()); save(); } }
      } catch (e) { /* offline: next time */ }
    }
    if (JSON.stringify(assess(st, opts()).incidents.map(i => i.id)) !== before) redraw();
  }
  const opts = () => ({ me: me(), T: T(), now: Date.now(), e2e: e2e(), plainDevs: Object.values((M().get("sync", {}) || {}).devices || {}) });
  /** Redraw Settings when it is the page shown (warnings or rows changed). */
  const redraw = () => { try { if (typeof S === "object" && /^settings(\/|$)/.test(S.route || "") && window.refreshSettings) refreshSettings(); } catch (e) { /* no settings page */ } };
  /** "3 hours ago" in the interface language. */
  function ago(t) {
    if (!t) return "";
    const d = Date.now() - t, a = Math.abs(d); let rtf = null;
    try { rtf = new Intl.RelativeTimeFormat((typeof I18n === "object" && I18n.lang) || undefined, { numeric: "auto" }); } catch (e) { rtf = null; }
    const [v, u] = a < 60000 ? [0, "minute"] : a < HOUR ? [Math.round(d / 60000), "minute"] : a < DAY ? [Math.round(d / HOUR), "hour"] : [Math.round(d / DAY), "day"];
    return rtf ? rtf.format(-v, u) : new Date(t).toLocaleString();
  }
  /** The text of one incident: what was seen and what it may mean. */
  function text(i) {
    const why = T_("why", "Either that device can't finish syncing (it may be waiting for the passphrase, or run an older version), or the sync server or the network is holding back its data. Check {name}: open Trellis there and sync.", { name: i.name });
    if (i.kind === "silent" && !i.auth) return T_("silentNever", "The sync server says {name} synced {claim}, but no end-to-end confirmed change or heartbeat from it has ever arrived here.", { name: i.name, claim: ago(i.claim) }) + " " + why;
    if (i.kind === "silent") return T_("silent", "The sync server says {name} synced {claim}, but the newest end-to-end confirmed change or heartbeat from it that arrived here was written {auth}.", { name: i.name, claim: ago(i.claim), auth: ago(i.auth) }) + " " + why;
    if (i.kind === "frozen") return T_("frozen", "The newest change from {name} that arrived here was written {auth}, although it used to sync regularly and this device has synced {n} times since. It may simply be switched off, or the sync server or the network may be holding back its data. Check {name}.", { name: i.name, auth: ago(i.auth), n: i.syncs });
    return T_("own", "Changes this device sent {ack} haven't reached {name}, although {name} has synced since. The sync server or the network may be holding back this device's data, or the server was restored from a backup. Check {name}.", { name: i.name, ack: ago(i.ack) });
  }
  /** The quiet warnings in Settings → Sync's status area (js/sync/sync-settings.js pxSyncHTML): one per open incident. */
  function statusHTML() {
    const list = assess(st, opts()).incidents, rot = api.rot ? api.rot.statusHTML() : ""; // a key change to check (js/sync/sync-rot.js)
    return rot + list.map(i => `<div class="px-msg sfr-warn" role="status" data-sfr="${esc(i.kind)}" data-sfr-id="${esc(i.id)}"><span>${esc(text(i))}</span> <button type="button" class="btn sm ghost" data-act="sfr-x" data-v="${esc(i.id)}">${esc(T_("dismiss", "Dismiss"))}</button></div>`).join("");
  }
  const SVG = { lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', cloud: '<path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 9.5 4.25 4.25 0 0 0 7 18z"/>' };
  const icon = n => `<svg class="i mini" viewBox="0 0 24 24" aria-hidden="true">${SVG[n]}</svg>`;
  /** Settings → Sync → "Last confirmed writes": per device the newest authenticated write (lock: end to end; cloud: the
   * server's word only), the server's last-seen claim, the threshold, and what the signals mean. */
  function sectionHTML() {
    const prov = (M().get("sync", {}) || {}).provider; if (!prov) return `<p class="muted dv-small">${esc(T_("off", "Sync is off on this device."))}</p>`;
    const A = assess(st, opts()), on = e2e(); const days = Math.round(T() / DAY) || 0;
    const rows = A.rows.map(r => {
      const auth = r.auth ? T_("conf", "last confirmed write: {when}", { when: ago(r.auth) }) + (r.via === "r" ? " " + T_("viaOther", "(passed on by another of your devices)") : "") : on ? T_("noConf", "no confirmed write yet") : "";
      const claim = r.claim ? T_("claim", "server says last seen {when}", { when: ago(r.claim) }) : r.plainAt ? T_("plainAt", "last write {when}, as the server reports it", { when: ago(r.plainAt) }) : "";
      const ic2 = r.auth ? `<span class="sfr-ic" data-sfr-auth="e2e" title="${esc(T_("icE2e", "Confirmed end to end"))}">${icon("lock")}</span>` : `<span class="sfr-ic" data-sfr-auth="server" title="${esc(T_("icSrv", "Reported by the server only"))}">${icon("cloud")}</span>`;
      return `<div class="sfr-row" data-sfr-dev="${esc(r.srv || r.id)}">${ic2}<b>${esc(r.name || T_("aDevice", "A device"))}</b> <span class="muted dv-small">${esc([auth, claim].filter(Boolean).join(" · "))}</span></div>`;
    }).join("");
    const p2p = p2pRows().map(d => `<div class="sfr-row" data-sfr-p2p="${esc(d.kid)}"><span class="sfr-ic" data-sfr-auth="signed" title="${esc(T_("icSig", "Signed by that device (direct sync)"))}">${icon("lock")}</span><b>${esc(d.name || T_("aDevice", "A device"))}</b> <span class="muted dv-small">${esc(d.seen ? T_("p2pSeen", "direct sync: last signed contact {when}", { when: ago(d.seen) }) : T_("p2pNone", "direct sync: no signed contact yet"))}</span></div>`).join("");
    const opt = [1, 3, 7, 14].map(d => `<option value="${d}" ${d === days ? "selected" : ""}>${esc(T_("days", "{n} days", { n: d }))}</option>`).join("");
    return `<p class="muted dv-small">${esc(on ? T_("intro", "The newest change or heartbeat from each of your other devices that this device could verify end to end. The sync server can't fake these, but it can hold them back: if a device the server reports as active stays silent here, Trellis warns you in Sync.") : T_("plain", "This library isn't end-to-end encrypted, so these times are only what the sync server reports: it could hide newer data or make times up, and Trellis can't tell. Turn on sync encryption to have them confirmed."))}</p>
      <div class="sfr-list">${rows + p2p || `<p class="muted">${esc(T_("none", "No other devices yet."))}</p>`}</div>
      <label class="fl-inline dv-small">${esc(T_("thr", "Warn when a device stays silent for"))} <select class="ctl" data-act-change="sfr-days" aria-label="${esc(T_("thr", "Warn when a device stays silent for"))}">${opt}</select></label>
      <p class="muted dv-small">${esc(T_("help", "Each device sends a tiny encrypted heartbeat at least every 12 hours while it syncs. A device that is switched off, or that never synced since it was added, also shows as silent; this check can't tell an old copy from a device this one has never heard from."))}</p>`;
  }
  const P2P = { list: [], at: 0, busy: false };
  /** Direct sync (js/spaces/p2p-app.js, when its group is open): each other device's last contact this device verified with
   * that device's own signature (a batch or a signed HAVE), read at most every 30 s; Settings redraws when it arrives. */
  function p2pRows() {
    const app = typeof TrellisP2PApp === "object" && TrellisP2PApp && TrellisP2PApp.current;
    if (!app || typeof app.devices !== "function") return [];
    if (!P2P.busy && Date.now() - P2P.at > 30000) {
      P2P.busy = true;
      Promise.resolve(app.devices()).then(l => { const before = JSON.stringify(P2P.list); P2P.list = (Array.isArray(l) ? l : []).filter(d => d && !d.me && d.status === "active"); P2P.at = Date.now(); if (JSON.stringify(P2P.list) !== before) redraw(); }, () => { P2P.at = Date.now(); }).finally(() => { P2P.busy = false; });
    }
    return P2P.list;
  }
  ACT["sfr-x"] = el => { st.dismissed[el.dataset.v] = Date.now(); save(); redraw(); };
  ACT["sfr-days"] = el => { const d = Number(el.value); M().set("syncFreshCfg", Object.assign({}, cfg(), { days: d, ms: undefined })); redraw(); };
  addStyle(`.sfr-row{display:flex;gap:6px;align-items:baseline;flex-wrap:wrap;padding:3px 0}.sfr-ic{flex:none;align-self:center}.sfr-warn{display:flex;gap:8px;align-items:baseline;justify-content:space-between}.sfr-warn>span{min-width:0;overflow-wrap:anywhere}`);
  /** rot: set by js/sync/sync-rot.js ({record(), statusHTML(), may()}: the signed key changes sealed in the mark, its question, and the keyring's gate). */
  const api = { hook, synced: afterSync, statusHTML, sectionHTML, title: () => T_("title", "Last confirmed writes"), state: () => st, assess: () => assess(st, opts()), core, rot: /** @type {any} */ (null) };
  return api;
})();
if (typeof module === "object" && module.exports) module.exports = SyncFresh;
else globalThis.SyncFresh = SyncFresh;
