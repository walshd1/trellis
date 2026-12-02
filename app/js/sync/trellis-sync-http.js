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
 * Loads at start-up (index.html; TrellisSyncHttp; Node: module.exports). Tests: test/wave11-sec.test.js. */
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
  function createSelfHostedProvider({ baseUrl, token, fetch: fetchImpl, timeoutMs = 30000, maxBytes = DEFAULT_MAX } = {}) {
    if (!baseUrl) throw new Error("baseUrl is required");
    const base = String(baseUrl).replace(/\/+$/, "").replace(/\/v1$/, "");
    const doFetch = fetchImpl || (typeof fetch !== "undefined" ? fetch.bind(globalThis) : null);
    if (!doFetch) throw new Error("no fetch implementation available");

    async function request(method, path, { body, headers = {}, auth = true } = {}) {
      const h = Object.assign({ Accept: "application/json" }, headers);
      if (auth) { if (!token) throw httpError("token is required", 401); h.Authorization = `Bearer ${token}`; }
      if (body !== undefined) h["Content-Type"] = "application/json";
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
      let res;
      try {
        res = await doFetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl ? ctl.signal : undefined, cache: "no-store" });
      } catch (e) {
        throw httpError(`Trellis Sync server unreachable: ${e && e.message ? e.message : e}`, 0);
      } finally { if (timer) clearTimeout(timer); }
      const text = await readText(res, maxBytes > 0 ? maxBytes : DEFAULT_MAX);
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

  return { createSelfHostedProvider, createConnectorProvider };
})();
if (typeof module !== "undefined") module.exports = TrellisSyncHttp;
