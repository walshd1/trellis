/* Trellis shared spaces, the live channel on the device (docs/P2P-MULTIUSER-PLAN.md 2.7, step S6; CONTRACT.md "Shared
 * spaces on the device", "Live channel"; the server: server/src/live.js). Prefix live. Loaded on demand by js/spaces/spaces.js
 * (loadLive) once this device is an active member of a space; never loaded otherwise, so personal use and devices without
 * spaces pay nothing.
 *
 * Per joined space (the engines of js/spaces/spaces.js, TrellisSpaces.T.engines), one Server-Sent Events stream (GET /v1/live, read
 * with fetch so the member token goes in a header; at most 3 streams per server host, the open workspace's first: browsers
 * allow six HTTP/1.1 connections per host):
 *   - "changed" from another member runs TrellisSpaces.sync(wsId) at once (100–300 ms jitter, coalesced; one more run when
 *     a sync was already running), so an edit reaches the others in about a second instead of the 30 s poll;
 *   - "member" (the roster changed) and "bye" (this member was removed or the space deleted) read the space again; "member"
 *     with event "access" (a project role or restriction changed: what this member may see) also syncs at once
 *     (TrellisSpaces.refresh: a removal becomes the "removed" state);
 *   - presence and cursors of the other members are kept in memory (30 s without news drops them) and shown only for the
 *     open workspace (TrellisSpaces.openWs()).
 * A server without /v1/live (404) or a refused stream leaves the space on its periodic sync (js/spaces/spaces.js, every 30 s while
 * visible); the stream retries with back-off (2 s doubling to 60 s, 10 min after a 404).
 *
 * Sending (POST /v1/live, only while the space's stream is up): presence {view, rec} when the open workspace is a space,
 * on every change of route or open record and every 20 s while visible ({on: false} when hidden or closed); block-editor
 * cursors and selections of the editor holding the caret (at most every 50 ms, trailing). Viewers send presence and cursors
 * too (the server refuses their ops). Whiteboards (step S9): js/spaces/live-board.js, loaded only once a board of a space is open,
 * sends the pointer and selection in board coordinates and draws the others' (registered as TrellisLive.board).
 *
 * Positions survive edits: a point in a block editor is {b, n, i, o, pre}: b = the block's id (its explicit " ^id" as
 * "b<id>", else "h" + a hash of its text), n = which of the blocks with that id, i = the block's ordinal in the editor, o =
 * the text offset in the block, pre = up to 16 characters before the point. The receiver finds the block by id; when its
 * text changed meanwhile (the id no longer matches) it takes the block at ordinal i and places the point after `pre` (the
 * nearest occurrence), else at the clamped offset; a point whose block cannot be found is dropped, and so is a cursor 30 s
 * old, of a member who left the record, or of a record no longer on screen.
 *
 * Member-supplied text (names, the context text) is only ever set with textContent after control and bidi characters are
 * removed; ids are checked against strict patterns and go through CSS.escape; colours come from a fixed palette by member
 * id, never from a message.
 *
 * Live co-editing (step S7): this module loads lib/yjs.js, lib/live-text.js and js/spaces/live-edit.js, which turn typing in a block into "op"
 * messages and merge the others' (see js/spaces/live-edit.js); "op" and "sync" events go to the hooks registered with onOp /
 * onSync, and onHello hooks run whenever a stream (re)connects. Op and sync messages hold on their own after a 429 (the
 * server gives them their own budget).
 *
 * End-to-end encrypted spaces (step S8): every message this module sends is sealed first (TrellisSpaces.e2eSeal, js/spaces/spaces-e2e.js
 * sealLive, in order per space) and posted as {kind: "sealed"}; "sealed" events are opened in order (e2eOpen: roster member,
 * counter, 30 s window, signature for op and sync) and then handled as the message they hold.
 *
 *   TrellisLive = {state(wsId), peers(wsId), cursors(wsId), posOf(ed, node, offset), resolve(ed, pos), blocks(ed),
 *     send(wsId, msg), onOp(fn), onSync(fn), onHello(fn), e2e(wsId), isLive(wsId), blockOf, textNodes, ctxOf, edOf,
 *     editorsFor, here, editReady, test} — registered with TrellisSpaces.registerLive. */
"use strict";
const TrellisLive = (() => {
  // the app's globals are lexical (const in classic scripts), not window properties: read them by name
  const W = window, SPX = typeof TrellisSpaces === "object" ? TrellisSpaces : null;
  if (!SPX || !SPX.registerLive || !W.document || !W.fetch) return null;
  const L = LXP("live.");
  const edg = () => (typeof Edgeless === "object" && Edgeless ? Edgeless : null);
  const TAB = Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, "") || "t";
  const KEEP_MS = 30000, CURSOR_MS = 50, PRESENCE_MS = 20000, MAX_PER_HOST = 3;
  const MID_RE = /^m[0-9a-f]{16}$/, RID_RE = /^[A-Za-z0-9_.:-]{1,80}$/, BLOCK_RE = /^[A-Za-z0-9_-]{1,40}$/, TAB_RE = /^[a-z0-9]{1,16}$/;
  const PALETTE = ["#e8590c", "#1c7ed6", "#2f9e44", "#ae3ec9", "#d6336c", "#0c8599", "#f08c00", "#5c7cfa"];
  const T = { subs: new Map(), peers: new Map(), unsupported: new Map(), syncAt: new Map(), ops: [], syncs: [], hellos: [], sent: 0, recv: 0, test: { noTimers: false } };
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  /** Member-supplied text for display: no control, bidi-override or line-separator characters, capped. */
  const clean = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069\u2028\u2029]/g, "").trim().slice(0, max) : "");
  const fnv = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  const colourOf = id => PALETTE[parseInt(fnv(String(id)), 36) % PALETTE.length];
  const S_ = () => (typeof S === "object" ? S : null);
  const openWs = () => (SPX.openWs ? SPX.openWs() : "default");
  const spaceOf = wsId => { const s = SPX.get(wsId); return s && s.status === "active" && s.role !== "guest" ? s : null; }; // (round 10: guests have no live channel)
  const nameOf = (wsId, member, fallback) => { const n = SPX.memberName ? SPX.memberName(member) : null; return clean(n || fallback || "", 40) || L("someone", "Someone"); };
  /** Load a script by URL (in order, not async); resolves when it has run. */
  const load = src => new Promise((res, rej) => { const s = W.document.createElement("script"); s.src = src; s.async = false; s.onload = res; s.onerror = rej; W.document.head.appendChild(s); });
  /** One or two upper-case initials of a member's name (first and last word), "?" when there is none. */
  const initials = name => { const w = clean(name, 40).split(/\s+/).map(x => (/[\p{L}\p{N}]/u.exec(x) || [""])[0]).filter(Boolean); return ((w[0] || "?") + (w.length > 1 ? w[w.length - 1] : "")).toUpperCase(); };

  /* ======================================================================
     STREAMS (one per active space; at most MAX_PER_HOST per host, the open workspace first)
     ====================================================================== */
  function wanted() {
    const ws = openWs();
    const list = SPX.list().filter(s => s.status === "active" && s.role !== "guest" && !(T.unsupported.get(s.host) > Date.now()));
    list.sort((a, b) => (b.wsId === ws) - (a.wsId === ws) || String(a.wsId).localeCompare(String(b.wsId)));
    const perHost = new Map(); const out = new Set();
    for (const s of list) { const n = perHost.get(s.host) || 0; if (n >= MAX_PER_HOST) continue; perHost.set(s.host, n + 1); out.add(s.wsId); }
    return out;
  }
  /** Periodic upkeep: stop streams of spaces no longer wanted, connect the wanted ones that have no stream or pending
   * retry, send presence and drop stale peers. */
  function tick() {
    if (!S_() || !S_().ready || SPX.test.noLive) return;
    const want = wanted();
    for (const [ws, sub] of T.subs) if (!want.has(ws)) stop(ws, sub.state === "removed" ? "removed" : "off");
    for (const ws of want) { const sub = T.subs.get(ws); if (!sub || (!sub.ctl && !sub.timer && !sub.connecting)) connect(ws); }
    presenceTick();
    sweep();
  }
  /** Close the live stream of space ws, forget its peers and redraw (state: off, removed, unsupported …). */
  function stop(ws, state) {
    const sub = T.subs.get(ws); if (!sub) return;
    clearTimeout(sub.timer); sub.timer = null;
    if (sub.ctl) { try { sub.ctl.abort(); } catch (e) { /* closed */ } }
    sub.ctl = null; sub.state = state || "off";
    T.subs.delete(ws); T.peers.delete(ws); render();
  }
  /** Reconnect space ws after wait ms (unless the subscription was replaced meanwhile). */
  function retry(ws, sub, wait) {
    clearTimeout(sub.timer);
    sub.timer = T.test.noTimers ? null : setTimeout(() => { sub.timer = null; if (T.subs.get(ws) === sub) connect(ws); }, wait);
  }
  /** Open the live event stream of space ws (GET /v1/live with the member token) and read it until it ends. Afterwards:
   * a 404 marks the host unsupported for 10 minutes (the periodic sync carries on), 401 / 403 re-reads the space and
   * retries in 5 minutes, anything else retries with back-off from 2 s doubling to 60 s; an abort ends quietly. */
  async function connect(ws) {
    const s = spaceOf(ws); if (!s) return;
    let sub = T.subs.get(ws); if (!sub) { sub = { state: "connecting", retryMs: 2000, ctl: null, timer: null, connecting: false, buf: "" }; T.subs.set(ws, sub); }
    if (sub.ctl || sub.connecting) return;
    sub.connecting = true; sub.state = "connecting";
    const c = new AbortController(); sub.ctl = c;
    try {
      const r = await SPX.authFetch(ws, "/v1/live?tab=" + TAB, { headers: { Accept: "text/event-stream" }, signal: c.signal });
      sub.connecting = false;
      if (!r.ok || !r.body || !/event-stream/.test(r.headers.get("content-type") || "")) throw Object.assign(new Error("HTTP " + r.status), { status: r.status });
      sub.retryMs = 2000; sub.connects = (sub.connects || 0) + 1;
      const reader = r.body.getReader(); const dec = new TextDecoder(); sub.buf = "";
      for (;;) { const { value, done } = await reader.read(); if (done) break; parse(ws, sub, dec.decode(value, { stream: true })); }
      throw new Error("closed");
    } catch (e) {
      sub.connecting = false;
      const aborted = c.signal.aborted; if (sub.ctl === c) sub.ctl = null;
      if (aborted || T.subs.get(ws) !== sub) return;
      const st = e && e.status;
      T.peers.delete(ws); render();
      if (sub.state === "removed") return; // bye: the space was read again; tick() drops the stream
      if (st === 404) { sub.state = "unsupported"; T.unsupported.set(s.host, Date.now() + 10 * 60000); stop(ws, "unsupported"); return; } // no live channel: the periodic sync carries on
      if (st === 401 || st === 403) { sub.state = "refused"; SPX.refresh(ws).catch(() => {}); retry(ws, sub, 5 * 60000); return; }
      sub.state = "polling"; retry(ws, sub, sub.retryMs + Math.floor(Math.random() * 500)); sub.retryMs = Math.min(60000, sub.retryMs * 2);
    }
  }
  /** Feed stream text into the subscription's buffer and dispatch each complete event (event: / data: lines; data up to
   * 16 KB parsed with SafeJSON limits). A buffer past 1 MB is dropped. */
  function parse(ws, sub, chunk) {
    sub.buf += chunk; if (sub.buf.length > 1 << 20) { sub.buf = ""; return; }
    let i;
    while ((i = sub.buf.indexOf("\n\n")) >= 0) {
      const block = sub.buf.slice(0, i); sub.buf = sub.buf.slice(i + 2);
      let ev = "message", data = "";
      block.split("\n").forEach(l => { if (l.startsWith("event:")) ev = l.slice(6).trim(); else if (l.startsWith("data:")) data += l.slice(5).trim(); });
      if (!data || data.length > 16384) continue;
      // the inbound boundary (lib/inbound.js): a short event name and a JSON object (keep() then checks every field it reads)
      if (TrellisInbound.text(ev, { max: 32, pattern: /^[a-z][a-z0-9_-]*$/ }) === null) continue;
      const d = TrellisInbound.json("live.space", data, { type: "object", extra: "allow" }, { maxBytes: 16384, maxDepth: 8 }); if (d === undefined) continue;
      if (isObj(d)) { T.recv++; try { onEvent(ws, sub, ev, d); } catch (e) { console.error(e); } }
    }
  }
  function peersOf(ws) { let m = T.peers.get(ws); if (!m) { m = new Map(); T.peers.set(ws, m); } return m; }
  /** A presence or cursor message from the server → the entry kept for it (validated again: never trust the wire). */
  function keep(ws, kind, d) {
    if (!MID_RE.test(d.member || "")) return;
    const s = spaceOf(ws); if (!s || d.member === s.memberId) return;
    const tab = typeof d.tab === "string" && TAB_RE.test(d.tab) ? d.tab : "t";
    const k = d.member + "|" + tab; const m = peersOf(ws); const e = m.get(k) || { member: d.member, tab };
    e.name = nameOf(ws, d.member, d.name); e.at = Date.now();
    const rec = isObj(d.rec) && /^(tasks|projects|pages)$/.test(d.rec.coll) && RID_RE.test(d.rec.id || "") ? { coll: d.rec.coll, id: d.rec.id } : null;
    if (kind === "presence") { if (d.on === false) { m.delete(k); return; } e.presence = { view: clean(d.view, 40), rec }; if (e.cursor && (!rec || !e.cursor.rec || e.cursor.rec.id !== rec.id)) delete e.cursor; }
    else if (rec) {
      if (isObj(d.canvas)) e.cursor = { rec, canvas: { x: +d.canvas.x || 0, y: +d.canvas.y || 0 }, sel: Array.isArray(d.sel) ? d.sel.filter(x => typeof x === "string" && RID_RE.test(x)).slice(0, 50) : [], out: d.out === true, at: Date.now() };
      else e.cursor = { rec, field: d.field === "notes" || d.field === "body" ? d.field : "body", seg: Number.isInteger(d.seg) && d.seg >= 0 && d.seg < 1000 ? d.seg : 0, a: posIn(d.a), h: posIn(d.h) };
      if (!e.presence) e.presence = { view: "", rec };
    }
    m.set(k, e);
  }
  /** A received editor position checked and normalised ({b, n, i, o, pre}); null when it is malformed. */
  const posIn = p => (isObj(p) && BLOCK_RE.test(p.b || "") && Number.isInteger(p.i) && Number.isInteger(p.o) && p.o >= 0 && p.i >= 0 ? { b: p.b, n: Number.isInteger(p.n) && p.n >= 0 ? p.n : 0, i: p.i, o: p.o, pre: clean(p.pre, 16) } : null);
  /** Red team R13-08: whether a space is end-to-end encrypted comes from this device's own record of it (made when it
      joined or created the space), never from the server's hello. */
  const isE2E = ws => { const s = SPX.get(ws); return !!(s && s.e2e); };
  /** One event. opened: a message that came out of a sealed one (js/spaces/spaces-e2e.js openLive); in an e2e space nothing else
      that carries presence, cursors, edits or sync answers is taken (the server could write any of it). */
  function onEvent(ws, sub, ev, d, opened) {
    const s = spaceOf(ws); const e2e = isE2E(ws);
    if (e2e && !opened && /^(presence|cursor|op|sync|leave)$/.test(ev)) return;
    if (ev === "hello") {
      sub.state = "live"; sub.me = d.me; sub.e2e = e2e; T.peers.delete(ws); T.hellos.forEach(f => { try { f(ws); } catch (e) { console.error(e); } });
      if (!e2e) { // the server's word on who is here: only in a plain space (an e2e space learns it from sealed presence)
        (Array.isArray(d.peers) ? d.peers : []).slice(0, 200).forEach(p => isObj(p) && keep(ws, "presence", p));
        (Array.isArray(d.cursors) ? d.cursors : []).slice(0, 200).forEach(p => isObj(p) && keep(ws, "cursor", p));
      }
      lastPresence = ""; presenceTick(); render(); return;
    }
    if (ev === "changed") { if (s && d.by && d.by === s.memberId) return; pull(ws); return; }
    if (ev === "presence" || ev === "cursor") { keep(ws, ev, d); render(); return; }
    if (ev === "leave") { const m = T.peers.get(ws); if (m && MID_RE.test(d.member || "")) [...m.keys()].forEach(k => { if (k.startsWith(d.member + "|") && (!d.tab || k === d.member + "|" + d.tab)) m.delete(k); }); render(); return; }
    if (ev === "member") { SPX.refresh(ws).catch(() => {}); if (d.event === "access") SPX.sync(ws).catch(() => {}); if (s && d.member && d.member !== s.memberId) { const m = T.peers.get(ws); if (m && d.event !== "role" && d.event !== "approved" && d.event !== "transfer" && d.event !== "access") [...m.keys()].forEach(k => { if (k.startsWith(d.member + "|")) m.delete(k); }); render(); } return; }
    if (ev === "bye") { sub.state = "removed"; SPX.refresh(ws).catch(() => {}).then(() => tick()); return; }
    if (ev === "op" || ev === "sync") { (ev === "op" ? T.ops : T.syncs).forEach(f => { try { f(ws, d); } catch (e) { console.error(e); } }); return; }
    // round "collab": a chat operation or a notice for this member (only its number travels): js/spaces/collab.js reads them
    if (ev === "chat" || ev === "notify") { const C = SPX.collab(); if (C) C.nudge(ws, ev, d); return; }
    // step S8: a sealed message of an end-to-end encrypted space: opened in order (js/spaces/spaces-e2e.js openLive: roster member,
    // counter, 30 s window, signature for op and sync), then handled as the message it holds; a refused one is dropped
    if (ev === "sealed" && e2e && !opened && SPX.e2eOpen) {
      openQ.set(ws, (openQ.get(ws) || Promise.resolve()).then(() => SPX.e2eOpen(ws, d)).then(m => { if (m && /^(presence|cursor|op|sync)$/.test(m.kind) && T.subs.get(ws) === sub) onEvent(ws, sub, m.kind, m, true); }, () => {}));
    }
  }
  /** "changed": pull the space now (coalesced; once more if a sync was already running). */
  function pull(ws) {
    const t = T.syncAt.get(ws); if (t && t.timer) return;
    const o = { timer: setTimeout(() => {
      o.timer = null;
      Promise.resolve(SPX.T && SPX.T.busy && SPX.T.busy.get(ws)).then(busy => {
        const run = () => SPX.sync(ws).catch(() => {});
        return busy ? run().then(run) : run();
      });
    }, 100 + Math.floor(Math.random() * 200)) };
    T.syncAt.set(ws, o);
  }
  /** Drop peers of every space not heard from for KEEP_MS and redraw when any went. */
  function sweep() {
    const t = Date.now(); let gone = false;
    for (const [ws, m] of T.peers) for (const [k, e] of m) if (t - e.at > KEEP_MS) { m.delete(k); gone = true; }
    if (gone) render();
  }

  /* ======================================================================
     SENDING
     ====================================================================== */
  const live = ws => { const sub = T.subs.get(ws); return !!sub && sub.state === "live"; };
  const holdUntil = new Map(), sealQ = new Map(), openQ = new Map();
  /** POST a live message to space ws while its stream is up; in an end-to-end space it is sealed first, in order, and
   * never sent in the clear when sealing is impossible. A 429 holds further sends (ops and sync messages on their own
   * hold) for a second; a 404 marks the host unsupported. Resolves to whether the server took it. */
  function send(ws, msg, opts) {
    // op and sync messages (step S7, js/spaces/live-edit.js) have their own budget on the server, so their own hold after a 429
    const hk = msg && (msg.kind === "op" || msg.kind === "sync") ? ws + "|op" : ws;
    if (!live(ws) || (holdUntil.get(hk) || 0) > Date.now()) return Promise.resolve(false);
    T.sent++;
    const post = body => SPX.authFetch(ws, "/v1/live", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: !!(opts && opts.keepalive) });
    // step S8: an end-to-end encrypted space gets every message sealed (js/spaces/spaces-e2e.js sealLive), in order.
    // R13-08: never in the clear in an e2e space (this device's record decides): when sealing is impossible, nothing is sent
    let sent;
    if (isE2E(ws)) {
      if (!SPX.e2eSeal) return Promise.resolve(false);
      sent = (sealQ.get(ws) || Promise.resolve()).catch(() => null).then(() => SPX.e2eSeal(ws, msg, TAB)).then(d => (isObj(d) && d.kind === "sealed" && typeof d.data === "string" ? post(d) : { ok: false, status: 0 }));
      sealQ.set(ws, sent);
    } else sent = post(Object.assign({ tab: TAB }, msg));
    return sent
      .then(r => { if (r.status === 429) holdUntil.set(hk, Date.now() + 1000); if (r.status === 404) { const s = SPX.get(ws); if (s) T.unsupported.set(s.host, Date.now() + 10 * 60000); } return r.ok; }, () => false);
  }
  /** Where this device is: the open workspace (a space), its view and the record on screen (the task drawer first). */
  function here() {
    const st = S_(); const ws = openWs(); if (!st || !spaceOf(ws)) return null;
    const route = String(st.route || "");
    const recOk = (coll, id) => { const r = id ? Store.get(coll, id) : null; return r && r.workspaceId === ws ? { coll, id } : null; };
    let rec = null, m;
    if (st.openId && W.document.getElementById("drawer") && !W.document.getElementById("drawer").hidden) rec = recOk("tasks", st.openId);
    if (!rec && (m = /^page-(.+)$/.exec(route))) rec = recOk("pages", m[1]);
    if (!rec && (m = /^taskpage-(.+)$/.exec(route))) rec = recOk("tasks", m[1]);
    if (rec && !RID_RE.test(rec.id)) rec = null;
    const view = (route.split(/[-:]/)[0] || "app").replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 40) || "app";
    return { ws, view, rec };
  }
  let lastPresence = "", lastWs = null, presenceAt = 0;
  /** Send presence {view, rec} for the open space when it changed or every PRESENCE_MS (force: now), and {on: false} to
   * the previous space when the view left it or the page is hidden. */
  function presenceTick(force) {
    if (SPX.test.noLive) return;
    const visible = W.document.visibilityState !== "hidden";
    const h = visible ? here() : null;
    if (lastWs && (!h || h.ws !== lastWs)) { send(lastWs, { kind: "presence", on: false }); lastWs = null; lastPresence = ""; }
    if (!h) return;
    const key = JSON.stringify(h);
    if (!force && key === lastPresence && Date.now() - presenceAt < PRESENCE_MS) return;
    if (!live(h.ws)) return;
    lastPresence = key; lastWs = h.ws; presenceAt = Date.now();
    send(h.ws, { kind: "presence", view: h.view, rec: h.rec });
  }

  /* ---------- block-editor positions ---------- */
  /** The blocks of an editor, in order: list items and the editor's other top-level children. */
  const blocks = ed => [...ed.querySelectorAll(":scope > :not(ul):not(ol), :scope li")];
  /** The block a node belongs to (its nearest list item, else its top-level child of the editor), or null. */
  function blockOf(ed, node) {
    let el = node && node.nodeType === 1 ? node : node && node.parentNode;
    while (el && el !== ed) { if (el.tagName === "LI" || el.parentNode === ed) return el.tagName === "UL" || el.tagName === "OL" ? null : el; el = el.parentNode; }
    return null;
  }
  /** A block's own text nodes (not those of list items nested in it). */
  function textNodes(ed, el) {
    const out = []; const tw = W.document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) if (blockOf(ed, n) === el) out.push(n);
    return out;
  }
  const textOf = (ed, el) => textNodes(ed, el).map(n => n.nodeValue).join("").replace(/\u200b/g, "");
  const keyOf = (ed, el) => (el.dataset && /^[a-z0-9]{4,12}$/.test(el.dataset.bid || "") ? "b" + el.dataset.bid : "h" + fnv(textOf(ed, el)));
  /** A DOM point in an editor → {b, n, i, o, pre}, or null outside any block. */
  function posOf(ed, node, offset) {
    const el = blockOf(ed, node); if (!el) return null;
    const all = blocks(ed); const i = all.indexOf(el); if (i < 0) return null;
    const b = keyOf(ed, el); let n = 0; for (let j = 0; j < i; j++) if (keyOf(ed, all[j]) === b) n++;
    const r = W.document.createRange(); try { r.setStart(node, offset); } catch (e) { return null; } r.collapse(true);
    let o = 0;
    for (const t of textNodes(ed, el)) {
      if (t === node) { o += t.nodeValue.slice(0, offset).replace(/\u200b/g, "").length; break; }
      if (r.comparePoint(t, t.nodeValue.length) <= 0) o += t.nodeValue.replace(/\u200b/g, "").length; else break;
    }
    const txt = textOf(ed, el);
    return { b, n, i, o, pre: txt.slice(Math.max(0, o - 16), o) };
  }
  /** {b, n, i, o, pre} → a DOM point {node, offset, exact} in the editor, or null (stale: drop it). */
  function resolve(ed, pos) {
    if (!pos) return null;
    const all = blocks(ed); let el = null, exact = false;
    if (pos.b[0] === "b") el = ed.querySelector(`[data-bid="${CSS.escape(pos.b.slice(1))}"]`);
    else { let n = 0; for (const x of all) if (keyOf(ed, x) === pos.b) { if (n === pos.n) { el = x; break; } n++; } }
    if (el) exact = true; else el = all[pos.i] || null;
    if (!el) return null;
    const txt = textOf(ed, el); let o = Math.min(pos.o, txt.length);
    if (!exact) {
      if (pos.pre) { let best = -1, at = txt.indexOf(pos.pre); while (at >= 0) { const end = at + pos.pre.length; if (best < 0 || Math.abs(end - pos.o) < Math.abs(best - pos.o)) best = end; at = txt.indexOf(pos.pre, at + 1); } if (best >= 0) o = best; else if (pos.o > txt.length) return null; }
      else if (pos.o > txt.length) return null;
    }
    let left = o;
    for (const t of textNodes(ed, el)) { const v = t.nodeValue; const len = v.replace(/\u200b/g, "").length; if (left <= len) { let k = 0, c = 0; while (k < v.length && c < left) { if (v[k] !== "\u200b") c++; k++; } return { node: t, offset: k, exact }; } left -= len; }
    return { node: el, offset: 0, exact };
  }
  /** The record and field a block editor shows: the task drawer's notes, or a segment of a page / task page body. */
  function ctxOf(ed) {
    const st = S_(); if (!ed || !st) return null;
    if (ed.id === "ux-rich" && ed.closest("#drawer")) return st.openId && RID_RE.test(st.openId) ? { rec: { coll: "tasks", id: st.openId }, field: "notes", seg: 0 } : null;
    const host = ed.closest(".afp-seg[data-afp-doc]"); if (!host) return null;
    const doc = host.dataset.afpDoc || "", seg = +host.dataset.afpI || 0;
    if (doc.startsWith("t:")) return RID_RE.test(doc.slice(2)) ? { rec: { coll: "tasks", id: doc.slice(2) }, field: "notes", seg } : null;
    return RID_RE.test(doc) ? { rec: { coll: "pages", id: doc }, field: "body", seg } : null;
  }
  /** The editable block editor (page editor or the drawer's rich notes) that contains node, or null. */
  const edOf = node => { const el = node && (node.nodeType === 1 ? node : node.parentNode); return el && el.closest ? el.closest(".afe-ed[contenteditable=true], #drawer #ux-rich[contenteditable=true]") : null; };
  let curTimer = null, curPending = null, curLast = "", curWs = null;
  /** Send this device's caret and selection in the block editor that holds them (positions that survive edits) when
   * they changed; when the caret left the editors, send one cleared cursor. */
  function cursorTick() {
    curTimer = null;
    const h = here(); if (!h || !live(h.ws)) return;
    const sel = W.getSelection ? W.getSelection() : null;
    let msg = null;
    const ed = sel && sel.rangeCount ? edOf(sel.anchorNode) : null;
    const ctx = ed && ctxOf(ed);
    if (ed && ctx && edOf(sel.focusNode) === ed) {
      const r = Store.get(ctx.rec.coll, ctx.rec.id);
      if (r && r.workspaceId === h.ws) { const a = posOf(ed, sel.anchorNode, sel.anchorOffset), f = posOf(ed, sel.focusNode, sel.focusOffset); if (a && f) msg = Object.assign({ kind: "cursor" }, ctx, { a, h: f }); }
    }
    if (!msg) { if (curLast && curLast !== "none" && curWs) { const prev = JSON.parse(curLast); send(curWs, Object.assign(prev, { a: null, h: null })); } curLast = curLast ? "none" : ""; return; }
    const k = JSON.stringify(msg); if (k === curLast) return;
    curLast = k; curWs = h.ws; send(h.ws, msg);
  }
  const cursorSoon = () => { if (!curTimer) curTimer = setTimeout(cursorTick, CURSOR_MS); };

  /* ---------- whiteboards (step S9): js/spaces/live-board.js, once a board of a space is open ---------- */
  let boardP = null;
  /** Load js/spaces/live-board.js once a whiteboard of a page in a shared space is open. */
  function wantBoard() {
    const E = edg(); const st = E && E.state; if (boardP || !st || !st.pid) return;
    const p = Store.get("pages", st.pid); if (!p || !spaceOf(p.workspaceId)) return;
    boardP = load("js/spaces/live-board.js").catch(e => { boardP = null; console.error(e); });
  }

  /* ======================================================================
     ON SCREEN: who is here, their carets and selections
     ====================================================================== */
  let layer = null, strip = null, drawQueued = false;
  /** The overlay layer for others' cursors (aria-hidden, appended to the body once). */
  function ensureLayer() {
    if (layer && layer.isConnected) return layer;
    layer = W.document.createElement("div"); layer.className = "live-layer"; layer.setAttribute("aria-hidden", "true");
    W.document.body.appendChild(layer); return layer;
  }
  const render = () => { if (drawQueued) return; drawQueued = true; W.requestAnimationFrame(() => { drawQueued = false; try { draw(); } catch (e) { console.error(e); } }); };
  function others(ws) { const m = T.peers.get(ws); return m ? [...m.values()] : []; }
  /** Redraw the presence strip and the others' carets in the open space's editors, then the board cursors through
   * TrellisLive.board. */
  function draw() {
    const h = here();
    drawStrip(h);
    const lay = ensureLayer(); lay.textContent = "";
    if (!h) return;
    for (const e of others(h.ws)) {
      if (!e.cursor || Date.now() - e.at > KEEP_MS) continue;
      if (!e.cursor.canvas) drawCaret(lay, e);
    }
    if (API.board) API.board.draw(lay, others(h.ws));
  }
  /** The editors on screen that show a cursor's record and segment: the drawer's rich notes for a task's notes and the
   * page editors of that document segment. */
  function editorsFor(c) {
    const st = S_(); const out = [];
    if (c.rec.coll === "tasks" && c.seg === 0 && st && st.openId === c.rec.id) { const d = W.document.querySelector("#drawer #ux-rich"); if (d) out.push(d); }
    const doc = c.rec.coll === "tasks" ? "t:" + c.rec.id : c.rec.id;
    W.document.querySelectorAll(`#viewBody .afp-seg[data-afp-doc="${CSS.escape(doc)}"][data-afp-i="${c.seg}"] .afe-ed`).forEach(x => out.push(x));
    return out;
  }
  /** Add a positioned coloured box (caret, selection, outline) with class cls to the layer at rectangle r. */
  function box(lay, cls, colour, r) {
    const d = W.document.createElement("div"); d.className = cls; d.style.left = Math.round(r.left) + "px"; d.style.top = Math.round(r.top) + "px"; d.style.width = Math.max(2, Math.round(r.width)) + "px"; d.style.height = Math.max(2, Math.round(r.height)) + "px"; d.style.setProperty("--live-c", colour);
    lay.appendChild(d); return d;
  }
  /** Add a member's name label (textContent only) at x, y in the member's colour. */
  function label(lay, e, x, y, colour) {
    const t = W.document.createElement("div"); t.className = "live-name"; t.textContent = e.name; t.style.left = Math.round(x) + "px"; t.style.top = Math.round(y) + "px"; t.style.setProperty("--live-c", colour); t.dataset.liveMember = e.member;
    lay.appendChild(t);
  }
  /** Draw one member's caret (with name label) and selection in every editor showing the record; an approximate
   * position is marked live-approx and points that no longer resolve are skipped. */
  function drawCaret(lay, e) {
    const c = e.cursor; if (!c.h) return;
    const colour = colourOf(e.member);
    for (const ed of editorsFor(c)) {
      const er = ed.getBoundingClientRect(); if (!er.width) continue;
      const head = resolve(ed, c.h); if (!head) continue;
      const anchor = c.a ? resolve(ed, c.a) : head;
      const rg = W.document.createRange();
      if (anchor && (anchor.node !== head.node || anchor.offset !== head.offset)) {
        try {
          const p = W.document.createRange(); p.setStart(anchor.node, anchor.offset); p.collapse(true);
          const before = p.comparePoint(head.node, head.offset) < 0;
          rg.setStart(before ? head.node : anchor.node, before ? head.offset : anchor.offset); rg.setEnd(before ? anchor.node : head.node, before ? anchor.offset : head.offset);
          [...rg.getClientRects()].slice(0, 60).forEach(r => { if (r.bottom >= er.top && r.top <= er.bottom) box(lay, "live-sel", colour, r); });
        } catch (x) { /* a point that no longer exists */ }
      }
      const k = W.document.createRange(); k.setStart(head.node, head.offset); k.collapse(true);
      let r = k.getClientRects()[0] || k.getBoundingClientRect();
      if ((!r || !r.height) && head.node.nodeType === 1) r = head.node.getBoundingClientRect();
      if (!r || !r.height || r.bottom < er.top || r.top > er.bottom) continue;
      const caret = box(lay, "live-caret" + (head.exact ? "" : " live-approx"), colour, { left: r.left - 1, top: r.top, width: 2, height: r.height });
      caret.dataset.liveMember = e.member;
      label(lay, e, r.left - 1, r.top - 16, colour);
    }
  }
  /** Avatars of the members on the same record (or, with none open, in the same view) of the open space. */
  function drawStrip(h) {
    const list = h ? others(h.ws).filter(e => e.presence && Date.now() - e.at <= KEEP_MS && (h.rec ? e.presence.rec && e.presence.rec.coll === h.rec.coll && e.presence.rec.id === h.rec.id : !e.presence.rec && e.presence.view === h.view)) : [];
    const seen = new Set(); const people = list.filter(e => (seen.has(e.member) ? false : seen.add(e.member)));
    if (!people.length) { if (strip) { strip.remove(); strip = null; } return; }
    const drawer = W.document.getElementById("drawer");
    const host = h.rec && h.rec.coll === "tasks" && drawer && !drawer.hidden && S_().openId === h.rec.id ? drawer : W.document.getElementById("viewBody");
    if (!host) return;
    if (!strip) { strip = W.document.createElement("div"); strip.className = "live-peers"; strip.setAttribute("role", "status"); }
    if (strip.parentNode !== host || host.firstChild !== strip) host.insertBefore(strip, host.firstChild);
    strip.textContent = "";
    strip.setAttribute("aria-label", L("here", "Also here: {names}", { names: people.map(e => e.name).join(", ") }));
    people.slice(0, 8).forEach(e => { const a = W.document.createElement("span"); a.className = "live-av"; a.textContent = initials(e.name); a.title = e.name; a.dataset.liveMember = e.member; a.style.setProperty("--live-c", colourOf(e.member)); strip.appendChild(a); });
    if (people.length > 8) { const m = W.document.createElement("span"); m.className = "live-av live-more"; m.textContent = "+" + (people.length - 8); strip.appendChild(m); }
  }

  /* ======================================================================
     WIRING
     ====================================================================== */
  const css = W.document.createElement("style"); css.id = "live-style";
  css.textContent = `.live-layer{position:fixed;inset:0;pointer-events:none;z-index:25;overflow:hidden}
.live-caret{position:fixed;background:var(--live-c);border-radius:1px}.live-caret.live-approx{opacity:.55}
.live-sel{position:fixed;background:color-mix(in srgb,var(--live-c) 22%,transparent);border-radius:2px}
.live-name{position:fixed;padding:0 5px;border-radius:4px;font:600 10.5px/15px var(--f-body,system-ui);color:#fff;background:var(--live-c);white-space:nowrap;max-width:160px;overflow:hidden;text-overflow:ellipsis}
.live-peers{display:flex;gap:4px;justify-content:flex-end;padding:4px 8px 0;flex-wrap:wrap}
.live-av{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--live-c,#888);color:#fff;font:700 10.5px var(--f-body,system-ui);box-shadow:0 0 0 2px var(--surface,#fff)}.live-more{background:var(--muted,#888)}`;
  (W.document.head || W.document.documentElement).appendChild(css);
  W.document.addEventListener("selectionchange", () => { if (T.subs.size) cursorSoon(); });
  W.document.addEventListener("input", () => { if (T.subs.size) { cursorSoon(); render(); } }, true);
  W.addEventListener("scroll", () => { if (T.peers.size) render(); }, true);
  W.addEventListener("resize", () => { if (T.peers.size) render(); });
  W.document.addEventListener("visibilitychange", () => { presenceTick(true); if (W.document.visibilityState === "visible") tick(); });
  W.addEventListener("pagehide", () => { if (lastWs) send(lastWs, { kind: "presence", on: false }, { keepalive: true }); });
  AFTER.push(() => { presenceTick(); wantBoard(); render(); });
  const E0 = edg(); if (E0 && E0._ && E0._.hooks && Array.isArray(E0._.hooks.mounted)) E0._.hooks.mounted.push(() => setTimeout(wantBoard, 0));
  Store.on("change", () => { if (T.peers.size) render(); }, Store.PRIO.OBSERVE);
  setInterval(() => { try { tick(); wantBoard(); if (T.peers.size) render(); } catch (e) { console.error(e); } }, 1000);
  tick();

  const API = {
    state: ws => { const s = T.subs.get(ws); return s ? s.state : "off"; },
    peers: ws => others(ws).filter(e => e.presence).map(e => ({ member: e.member, name: e.name, tab: e.tab, view: e.presence.view, rec: e.presence.rec })),
    cursors: ws => others(ws).filter(e => e.cursor).map(e => Object.assign({ member: e.member, name: e.name }, e.cursor)),
    posOf, resolve, blocks, send, tick, presenceTick, render, TAB,
    onOp: fn => { if (fn instanceof Function) T.ops.push(fn); },
    /* live co-editing (step S7, js/spaces/live-edit.js) */
    onSync: fn => { if (fn instanceof Function) T.syncs.push(fn); },
    onHello: fn => { if (fn instanceof Function) T.hellos.push(fn); },
    e2e: ws => isE2E(ws),
    isLive: live, blockOf, textNodes, ctxOf, edOf, editorsFor, here, clean, MID_RE, TAB_RE, RID_RE,
    /* for js/spaces/live-board.js (step S9) */
    colourOf, box, label, initials, KEEP_MS, board: null,
    T, test: T.test,
  };
  SPX.registerLive(API);
  // live co-editing (step S7): lib/yjs.js (the Yjs library), lib/live-text.js and js/spaces/live-edit.js, loaded with this module (only on devices in a space)
  API.editReady = (typeof TrellisLiveText === "object" ? Promise.resolve() : load("lib/yjs.js").then(() => load("lib/live-text.js"))).then(() => (typeof TrellisLiveEdit === "object" ? null : load("js/spaces/live-edit.js"))).catch(e => console.error(e));
  return API;
})();
