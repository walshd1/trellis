/* Trellis Sync client providers (browser + Node 18+, no dependencies). MIT.
 *
 *   const p = TrellisSyncHttp.createSelfHostedProvider({ baseUrl: "https://sync.example.com", token });
 *   const { snapshot, etag } = await p.pull();
 *   const result = await p.push(mergedSnapshot, { ifMatch: etag });   // {ok, stats, clockSkewWarning, etag}
 *   await p.health();                                                 // {ok:true, version, ...}
 *
 *   // Inside the claude.ai Artifact page, through the "Trellis Sync" custom connector:
 *   const c = TrellisSyncHttp.createConnectorProvider(mcp);           // mcp = the artifact `mcp` capability
 *
 * Errors are thrown as Error objects with `.status` (HTTP status, or 0 for network
 * failures) and `.body` (parsed JSON error body when available). A push that loses an
 * If-Match race throws with status 412: pull again, merge locally, push again.
 * Failover (package n-ha; docs/OPERATIONS.md "High availability (warm standby)"): createFailoverProvider({mainUrl,
 * backupUrl, token, state}) is the same client over a main and an optional backup address. It remembers the highest server
 * epoch it has seen (X-Trellis-Epoch), sends it as X-Trellis-Min-Epoch and refuses an answer from a lower epoch (409
 * stale_epoch); on a network error, a time-out, a 502 / 504, or a 503 standby / fenced it asks the other address's
 * /v1/health and switches only to a primary whose epoch is not lower, stays there at least minStayMs, and goes back to
 * the main address only when that answers as a primary with an epoch at least the current one (checked at most every
 * backoffMs, doubling up to 30 minutes), or when goMain() finds it so.
 * Server identity (docs/SECURITY-MODEL.md 5h): in the page, every request to a known Trellis Sync server's API (an address in
 * this device's pins, or the configured server) goes through TrellisTrust (js/sync/server-trust.js, Lazy group "trust"):
 * pinned on first use, every answer's signature checked, device proofs added. trustFor(base, fetch) wraps a fetch for one
 * server (the sync client, failover probes; native apps pass their own fetch); viaTrust(f, input, init) is what the page's
 * one fetch wrapper (js/security/redaction.js) calls, so every other caller's request to the server goes the same way. A pinned server whose checks can't load fails closed (status 0, never a removal); an unpinned one passes.
 * Loads at start-up (index.html; TrellisSyncHttp; Node: module.exports). Tests: test/render-safety.test.js, test/sync-failover.test.js, test/server-trust.test.js. */
const TrellisSyncHttp = (() => {
  "use strict";
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)

  function httpError(message, status, body) {
    const e = new Error(message);
    e.status = status; e.body = body;
    return e;
  }

  /* Answers larger than maxBytes are refused (declared Content-Length first, then while reading), so a hostile server can't
     exhaust the device's memory (wave 11, red team CRY-03). Default 50 MB, like the server's own upload limit. */
  const DEFAULT_MAX = 50 * 1024 * 1024;
  /** Read a response body as text but at most max bytes: a larger Content-Length or a body that grows past max is
   * cancelled and throws a too_large HTTP error (413). */
  async function readText(res, max) {
    const declared = Number(res.headers && typeof res.headers.get === "function" ? res.headers.get("content-length") : NaN);
    const big = n => httpError(`The Trellis Sync server's answer is larger than ${Math.round(max / 1048576)} MB, so it was not read.`, 413, { code: "too_large", size: n, limit: max });
    if (Number.isFinite(declared) && declared > max) { try { if (res.body && res.body.cancel) await res.body.cancel(); } catch (e) { /* closed */ } throw big(declared); }
    if (res.body && typeof res.body.getReader === "function" && typeof TextDecoder !== "undefined") {
      const rd = res.body.getReader(); const dec = new TextDecoder(); let n = 0, out = "";
      for (;;) { const { value, done } = await rd.read(); if (done) break; n += value.length; if (n > max) { try { await rd.cancel(); } catch (e) { /* closed */ } throw big(n); } out += dec.decode(value, { stream: true }); }
      return out + dec.decode();
    }
    const t = await res.text(); if (t.length > max) throw big(t.length); return t;
  }

  /** A client for a Trellis Sync server at baseUrl with a bearer token: {pull, push, health, capture, delta, request}.
   * Requests time out after timeoutMs and answers are capped at maxBytes; errors carry the HTTP status. Throws without
   * baseUrl or a fetch. */
  function createSelfHostedProvider({ baseUrl, token, fetch: fetchImpl, timeoutMs = 30000, maxBytes = DEFAULT_MAX, trusted = false } = {}) {
    if (!baseUrl) throw new Error("baseUrl is required");
    const base = String(baseUrl).replace(/(?<!\/)\/+$/, "").replace(/\/v1$/, "");
    const doFetch0 = fetchImpl || (typeof fetch !== "undefined" ? fetch.bind(globalThis) : null);
    if (!doFetch0) throw new Error("no fetch implementation available");
    const doFetch = trusted || !API.trustFor ? doFetch0 : API.trustFor(base, doFetch0); // pin + signed answers + device proofs (5h)

    async function request(method, path, { body, headers = {}, auth = true } = {}) {
      const h = Object.assign({ Accept: "application/json" }, headers);
      if (auth) { if (!token) throw httpError("token is required", 401); h.Authorization = `Bearer ${token}`; }
      if (body !== undefined) h["Content-Type"] = "application/json";
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
      let res, text;
      // the time limit covers reading the answer too: it used to end once the headers came, so an answer that stalled halfway
      // kept the request (and every sync queued behind it) waiting for ever
      try {
        try {
          res = await doFetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl ? ctl.signal : undefined, cache: "no-store" });
        } catch (e) {
          if (e && e.code === "server_untrusted") throw Object.assign(httpError(e.message, 0), { code: e.code, reason: e.reason }); // a hard stop (5h), not an outage
          throw httpError(`Trellis Sync server unreachable: ${e && e.message ? e.message : e}`, 0);
        }
        try { text = await readText(res, maxBytes > 0 ? maxBytes : DEFAULT_MAX); } catch (e) {
          if (e && e.status) throw e; // too large
          throw httpError(`Trellis Sync server unreachable: ${e && e.message ? e.message : e}`, 0);
        }
      } finally { if (timer) clearTimeout(timer); }
      let json = null;
      json = text ? SJ.or(text, null, { maxDepth: 1024 }) : null;
      if (!res.ok && res.status !== 304) throw httpError((json && json.error) || `HTTP ${res.status}`, res.status, json);
      return { status: res.status, json, etag: res.headers.get("ETag"), bytes: text.length };
    }

    return {
      kind: "self-hosted", base,
      /** @returns {Promise<{snapshot:object, etag:string|null}>} */
      async pull() {
        const r = await request("GET", "/v1/data");
        return { snapshot: r.json, etag: r.etag };
      },
      /** Upload a snapshot; the server merges it with its copy. @returns {Promise<object>} */
      async push(snapshot, { ifMatch, query } = {}) {
        // query: delta sync's ?delta=<node>:<seq> / ?vector=<…> (sync-delta.js); an older server ignores it
        const r = await request("PUT", "/v1/data" + (query ? "?" + query : ""), { body: snapshot, headers: ifMatch ? { "If-Match": ifMatch } : {} });
        return Object.assign({}, r.json, { etag: r.etag });
      },
      async health() { return (await request("GET", "/health", { auth: false })).json; },
      async capture(text) { return (await request("POST", "/v1/capture", { body: { text } })).json; },
      /** Delta sync (POST /v1/delta; sync-delta.js): {json, bytes (answer), sent (request)}. */
      async delta(body) { const sent = JSON.stringify(body).length; const r = await request("POST", "/v1/delta", { body }); return { json: r.json, bytes: r.bytes, sent }; },
      request,
    };
  }

  /**
   * Provider over the MCP connector. `mcp` is the claude.ai artifact `mcp` capability
   * (anything exposing callTool(serverName, toolName, args) works).
   */
  function createConnectorProvider(mcp, serverName = "Trellis Sync") {
    if (!mcp || typeof mcp.callTool !== "function") throw new Error("an mcp object with callTool(serverName, tool, args) is required");
    async function call(tool, args) {
      let r;
      try { r = await mcp.callTool(serverName, tool, args || {}); } catch (e) { throw httpError(`Trellis Sync connector call failed: ${e && e.message ? e.message : e}`, 0); }
      const data = unwrap(r);
      if ((r && r.isError) || (data && data.error)) throw httpError((data && data.error) || "Trellis Sync tool error", (data && data.status) || 500, data);
      return data;
    }
    function unwrap(r) {
      if (!r) return null;
      if (r.structuredContent && typeof r.structuredContent === "object") return r.structuredContent;
      const text = Array.isArray(r.content) ? r.content.filter(c => c && c.type === "text").map(c => c.text).join("") : typeof r === "string" ? r : null;
      if (text != null) { const r = SJ.parse(text, { maxDepth: 1024 }); return r.ok ? r.value : { text }; }
      return r;
    }
    return {
      kind: "connector",
      async pull() {
        const d = await call("trellis_get_data", {});
        const etag = d && d.etag ? d.etag : null;
        const snapshot = Object.assign({}, d); delete snapshot.etag;
        return { snapshot, etag };
      },
      async push(snapshot, { ifMatch } = {}) { return call("trellis_put_data", ifMatch ? { snapshot, ifMatch } : { snapshot }); },
      async health() { await call("trellis_search", { query: "", limit: 1 }); return { ok: true, via: "connector", serverName }; },
      async capture(text) { return call("trellis_capture", { text }); },
      async search(query) { return call("trellis_search", { query }); },
    };
  }

  /* ---------- failover between a main and a backup server (package n-ha; see the header) ---------- */
  const epochOf = v => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n < 1e15 ? n : null; }; // (X-Trellis-Min-Epoch takes 15 digits)
  /** A fetch that sends the highest epoch seen (when above 0) and refuses an answer from a lower one (a 409 stale_epoch
   * answer instead), learning a higher one. st: {get() → state, set(patch)}. In the page the epoch comes only from an answer
   * whose signature covers it (server-trust.js drops it otherwise); one remembered before that (no ev: state from before
   * signed epochs) gives way once (the request asked again when the server refused that epoch). The first signed epoch
   * closes that window, whatever its value (ev), so a lower epoch is never taken after it. */
  function epochFetch(f, st) {
    const run = async (u, init) => {
      const ev = st.get().ev, seen = st.get().epoch || 0;
      const i = Object.assign({}, init); if (seen > 0) i.headers = Object.assign({}, i.headers || {}, { "X-Trellis-Min-Epoch": String(seen) });
      const res = await f(u, i);
      const e = epochOf(res.headers.get("x-trellis-epoch"));
      if (e !== null && (e > seen || (e < seen && !ev))) { st.set({ epoch: e, ev: 1 }); if (e < seen && res.status === 409) return run(u, init); }
      else if (e === seen && !ev) st.set({ ev: 1 });
      else if (e !== null && e < seen) return new Response(JSON.stringify({ error: "This server is older than one this device has already used, so Trellis won't sync with it.", code: "stale_epoch", epoch: e, seen }), { status: 409, headers: { "Content-Type": "application/json" } });
      return res;
    };
    return run;
  }
  /** In-memory failover state (tests, or no storage): {get, set}. */
  function memoryState(init) { let s = Object.assign({ active: "main", epoch: 0 }, init || {}); return { get: () => s, set: p => { s = Object.assign({}, s, p); } }; }
  /** Whether an error from the active server is a reason to try the other address. */
  const failoverWorthy = e => !!e && (e.status === 0 || e.status === 502 || e.status === 504 || (e.status === 503 && !!e.body && (e.body.code === "standby" || e.body.code === "fenced")) || (e.status === 409 && !!e.body && e.body.code === "stale_epoch"));
  /**
   * The self-hosted client over a main and an optional backup address (see the header). opts: {mainUrl, backupUrl, token,
   * fetch, timeoutMs, maxBytes, state ({get, set}; default in memory), minStayMs (5 min), backoffMs (1 min), now, onSwitch(to,
   * epoch)}. Returns the provider ({pull, push, health, capture, delta, request, base}) plus failover: {active(), epoch(),
   * goMain() → Promise<{ok, reason?}>, probe(which)}.
   */
  function createFailoverProvider(opts = {}) {
    const raw = opts.fetch || globalThis.fetch.bind(globalThis);
    const st = opts.state || memoryState();
    const now = opts.now || (() => Date.now());
    const minStay = opts.minStayMs == null ? 5 * 60000 : opts.minStayMs, backoff0 = opts.backoffMs == null ? 60000 : opts.backoffMs;
    const urls = { main: String(opts.mainUrl || "").replace(/(?<!\/)\/+$/, ""), backup: String(opts.backupUrl || "").replace(/(?<!\/)\/+$/, "") };
    if (!urls.main) throw new Error("baseUrl is required");
    // per address: the server identity checks (5h) under the epoch check, so the epoch's own 409 answer is never mistaken for an unsigned one
    const tf = w => (API.trustFor ? API.trustFor(urls[w], raw) : raw);
    const provs = {};
    const prov = w => provs[w] || (provs[w] = API.createSelfHostedProvider({ // through the exported factory, so wrappers (live-push.js X-Trellis-Device) apply
      baseUrl: urls[w], token: opts.token, fetch: epochFetch(tf(w), st), timeoutMs: opts.timeoutMs, maxBytes: opts.maxBytes, trusted: true }));
    const active = () => (urls.backup && st.get().active === "backup" ? "backup" : "main");
    /** /v1/health of one address (no token) → {role, epoch} or null. */
    async function probe(w) {
      if (!urls[w]) return null;
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
      try { const r = await tf(w)(urls[w] + "/v1/health", { headers: { Accept: "application/json" }, signal: ctl.signal, cache: "no-store" }); const j = SJ.or(await readText(r, 65536), null, { maxDepth: 8 }); return j && typeof j === "object" ? { role: typeof j.role === "string" ? j.role : (j.ok ? "primary" : null), epoch: epochOf(j.epoch) || 0, ok: r.ok } : null; }
      catch (e) { return null; } finally { clearTimeout(t); }
    }
    /** Whether a health answer is a primary this device may use (not a lower epoch than it has seen). */
    const usable = h => !!h && h.ok !== false && h.role === "primary" && h.epoch >= (st.get().epoch || 0);
    function switchTo(w, h) {
      st.set({ active: w, switchedAt: now(), retryAt: now() + Math.max(minStay, backoff0), backoff: backoff0, epoch: Math.max(st.get().epoch || 0, h.epoch), ev: 1 });
      if (opts.onSwitch) { try { opts.onSwitch(w, h.epoch); } catch (e) { /* the switch stands */ } }
    }
    /** On the backup: try the main address again when the minimum stay and the back-off allow (never flapping). */
    async function maybeReturn() {
      const s = st.get();
      if (active() !== "backup" || now() < (s.retryAt || 0)) return;
      const h = await probe("main");
      if (usable(h)) { switchTo("main", h); return; }
      const b = Math.min((s.backoff || backoff0) * 2, 30 * 60000); st.set({ retryAt: now() + b, backoff: b });
    }
    /** Run op on the active server; on a failover-worthy error try the other address once (see the header). */
    async function run(op) {
      await maybeReturn();
      const cur = active();
      try { return await op(prov(cur)); }
      catch (e) {
        if (!urls.backup || !failoverWorthy(e)) throw e;
        const other = cur === "main" ? "backup" : "main";
        const h = await probe(other);
        if (!usable(h)) throw e;
        switchTo(other, h);
        return op(prov(other));
      }
    }
    return {
      kind: "self-hosted",
      get base() { return urls[active()]; },
      pull: () => run(p => p.pull()),
      push: (snap, o) => run(p => p.push(snap, o)),
      health: () => run(p => p.health()),
      capture: text => run(p => p.capture(text)),
      delta: body => run(p => p.delta(body)),
      request: (m, path, o) => run(p => p.request(m, path, o)),
      failover: {
        active, epoch: () => st.get().epoch || 0, probe,
        /** Go back to the main address now if it answers as a primary with an epoch at least the current one. */
        async goMain() { if (active() === "main") return { ok: true }; const h = await probe("main"); if (!usable(h)) return { ok: false, reason: !h ? "unreachable" : h.role !== "primary" ? "not_primary" : "older" }; switchTo("main", h); return { ok: true }; },
      },
    };
  }

  const API = { createSelfHostedProvider, createConnectorProvider, createFailoverProvider, memoryState, failoverWorthy, trustFor: null, serverBaseOf: null, viaTrust: null, normBase: null };
  /* ---------- server identity in the page (see the header; the checks themselves: js/sync/server-trust.js) ---------- */
  if (typeof window !== "undefined" && typeof window.fetch === "function") {
    const PINS = "trellis-server-pins";
    /** A server address as the pins record keys it: trimmed, no trailing slash (js/sync/server-trust.js keys them the same way). */
    API.normBase = b => String(b || "").trim().replace(/(?<!\/)\/+$/, "");
    /** Pinned server addresses and the configured ones. */
    const known = () => {
      let pins = {}; try { pins = SJ.or(localStorage.getItem(PINS) || "{}", {}, { maxDepth: 4 }) || {}; } catch (e) { /* none */ }
      const c = (() => { try { return TrellisStorage.meta.get("w5dServer", {}) || {}; } catch (e) { return {}; } })();
      return Object.keys(pins).concat([c.url, c.backupUrl].filter(Boolean).map(API.normBase));
    };
    const pinned = base => { try { return !!(SJ.or(localStorage.getItem(PINS) || "{}", {}, { maxDepth: 4 }) || {})[API.normBase(base)]; } catch (e) { return false; } };
    /** The known server whose API the address u calls, or null. */
    API.serverBaseOf = u => { let s; try { s = new URL(String(u), location.href).href; } catch (e) { return null; } let best = null; for (const b of known()) if (b && s.startsWith(b + "/") && /^\/(?:v1(?:[/?]|$)|health(?:\?|$)|\.well-known\/trellis-server-key)/.test(s.slice(b.length)) && (!best || b.length > best.length)) best = b; return best; };
    API.trustFor = (base, f) => async (u, init) => {
      let TT = null;
      try { await Lazy.load("trust"); TT = globalThis.TrellisTrust; } catch (e) { TT = null; }
      if (!TT) { if (pinned(base)) throw Object.assign(new Error("The sync server's identity checks didn't load, so Trellis won't use it now."), { status: 0, code: "server_untrusted" }); return f(u, init); }
      return TT.fetch(base, u, init, f);
    };
    const hasCh = h => !!h && (typeof h.has === "function" ? h.has("x-trellis-challenge") : Object.keys(h).some(k => k.toLowerCase() === "x-trellis-challenge"));
    /** fetch(input, init) for the page's one fetch wrapper (js/security/redaction.js): a request to a known server's API goes
     *  through TrellisTrust with f (the fetch underneath) for the wire; anything else, and a request that already carries a
     *  challenge (TrellisTrust's own), goes straight to f. */
    API.viaTrust = (f, input, init) => {
      try {
        const b = !hasCh(init && init.headers) && API.serverBaseOf(typeof input === "string" || input instanceof URL ? input : input && input.url);
        if (b) return API.trustFor(b, f)(input, init);
      } catch (e) { /* not one of ours */ }
      return f(input, init);
    };
  }
  return API;
})();
if (typeof module !== "undefined") module.exports = TrellisSyncHttp;
