"use strict";
/**
 * Leadership locks for the control node (package o-scale; docs/OPERATIONS.md "Cluster", "Control node failover"). Node
 * built-ins only, no client library. One control replica is active: the one holding the lock, renewed before it expires.
 *
 * - File lock (TRELLIS_CONTROL_LOCK=file, the default; one host or a shared folder): DATA_DIR/_control.lock holds
 *   {id, url, expiresAt}. Taking or renewing it runs inside a mutex made with mkdir (atomic on POSIX; a mutex older than
 *   the lock's lifetime, at most 10 s and at least 1 s, is stale and removed: a holder killed inside it must not delay a
 *   take-over past the lifetime it was configured with): free, expired or already ours → written (temporary file, fsync,
 *   rename) with a new expiry.
 * - Kubernetes Lease (TRELLIS_CONTROL_LOCK=k8s-lease): the coordination.k8s.io/v1 Lease TRELLIS_CONTROL_LEASE_NAME in the
 *   service account's namespace, through the in-cluster API (https://kubernetes.default.svc, or KUBERNETES_SERVICE_HOST /
 *   _PORT) with the mounted token and CA (/var/run/secrets/kubernetes.io/serviceaccount/). Create when missing; renew when
 *   ours; take over when its renewTime + leaseDurationSeconds has passed; every update sends the resourceVersion read, so
 *   two replicas racing for it cannot both win (409). Release clears holderIdentity. The holder identity is
 *   "<id>|<advertised url>" so a follower knows where the leader is. Test seams: TRELLIS_K8S_API, TRELLIS_K8S_TOKEN_FILE,
 *   TRELLIS_K8S_CA_FILE, TRELLIS_K8S_NAMESPACE_FILE.
 *
 * API: createFileLock({file, id, url, ttlMs, now}) (now: the clock of the lock's expiry, Date.now by default) / createLeaseLock({name, id, url, ttlMs, env}) → {acquire() → Promise<bool>,
 * renew() → Promise<bool>, release() → Promise, holder() → Promise<{id, url, expiresAt} | null>, kind}. Tests:
 * test/cluster-control.test.js.
 */
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const https = require("node:https");
const crypto = require("node:crypto");
const { safeJsonParse } = require("../security");

/** A file lock (see the header). */
function createFileLock({ file, id, url = null, ttlMs = 15000, now = Date.now }) {
  const mutex = file + ".mutex", staleMs = Math.min(10000, Math.max(1000, ttlMs));
  /** Run fn inside the mkdir mutex (a stale mutex, older than staleMs, is removed). */
  async function withMutex(fn) {
    for (let i = 0; i < 200; i++) {
      try { fs.mkdirSync(mutex); break; }
      catch (e) {
        if (e.code !== "EEXIST") throw e;
        try { if (Date.now() - fs.statSync(mutex).mtimeMs > staleMs) fs.rmdirSync(mutex); } catch (x) { /* gone */ }
        if (i === 199) return false;
        await new Promise(r => setTimeout(r, 10));
      }
    }
    try { return await fn(); } finally { try { fs.rmdirSync(mutex); } catch (e) { /* a mutex left behind is removed as stale after staleMs */ } }
  }
  const read = () => { try { const j = safeJsonParse(fs.readFileSync(file, "utf8")); return j && typeof j.id === "string" ? j : null; } catch (e) { return null; } };
  function write(j) {
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    const fd = fs.openSync(tmp, "w", 0o600);
    try { fs.writeSync(fd, JSON.stringify(j)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  }
  /** Take or renew: free, expired or ours → true. */
  async function take(onlyOurs) {
    return withMutex(() => {
      const cur = read(); const t = now();
      if (cur && cur.id !== id && cur.expiresAt > t) return false;
      if (onlyOurs && (!cur || cur.id !== id)) return false;
      write({ id, url, expiresAt: t + ttlMs, at: new Date(t).toISOString() });
      return true;
    });
  }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  return {
    kind: "file",
    acquire: () => take(false),
    renew: () => take(true),
    async release() { await withMutex(() => { const cur = read(); if (cur && cur.id === id) fs.rmSync(file, { force: true }); return true; }); },
    async holder() { const c = read(); return c && c.expiresAt > now() ? { id: c.id, url: c.url || null, expiresAt: c.expiresAt } : null; },
  };
}

/** A Kubernetes Lease lock (see the header). */
function createLeaseLock({ name, id, url = null, ttlMs = 15000, env = process.env }) {
  if (!/^[a-z0-9]([-a-z0-9.]{0,251}[a-z0-9])?$/.test(String(name || ""))) throw new Error("TRELLIS_CONTROL_LEASE_NAME must be a Kubernetes object name");
  const SA = "/var/run/secrets/kubernetes.io/serviceaccount/";
  const api = String(env.TRELLIS_K8S_API || (env.KUBERNETES_SERVICE_HOST ? `https://${env.KUBERNETES_SERVICE_HOST.includes(":") ? "[" + env.KUBERNETES_SERVICE_HOST + "]" : env.KUBERNETES_SERVICE_HOST}:${env.KUBERNETES_SERVICE_PORT || 443}` : "https://kubernetes.default.svc")).replace(/(?<!\/)\/+$/, "");
  const tokenFile = env.TRELLIS_K8S_TOKEN_FILE || SA + "token";
  const caFile = env.TRELLIS_K8S_CA_FILE || SA + "ca.crt";
  const nsFile = env.TRELLIS_K8S_NAMESPACE_FILE || SA + "namespace";
  const namespace = String(fs.readFileSync(nsFile, "utf8")).trim();
  if (!/^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/.test(namespace)) throw new Error("the service account namespace is not valid");
  const holderId = id + "|" + (url || "");
  const durationS = Math.max(1, Math.round(ttlMs / 1000));
  const base = `${api}/apis/coordination.k8s.io/v1/namespaces/${namespace}/leases`;
  let ca = null; try { ca = fs.readFileSync(caFile); } catch (e) { ca = null; }
  /** One API call → {status, json}. The token is read on every call (Kubernetes rotates projected tokens). */
  function call(method, p, body) {
    return new Promise((resolve, reject) => {
      const u = new URL(base + p);
      const tok = String(fs.readFileSync(tokenFile, "utf8")).trim();
      const payload = body ? Buffer.from(JSON.stringify(body)) : null;
      const mod = u.protocol === "https:" ? https : http;
      const req = mod.request(u, { method, headers: Object.assign({ Authorization: "Bearer " + tok, Accept: "application/json" }, payload ? { "Content-Type": "application/json", "Content-Length": String(payload.length) } : {}), ca: ca || undefined, timeout: 5000 }, res => {
        const chunks = []; res.on("data", c => chunks.push(c));
        res.on("end", () => { let json = null; try { json = safeJsonParse(Buffer.concat(chunks).toString("utf8"), { maxBytes: 1 << 20 }); } catch (e) { json = null; } resolve({ status: res.statusCode, json }); });
      });
      req.on("timeout", () => req.destroy(new Error("timed out")));
      req.on("error", reject);
      req.end(payload || undefined);
    });
  }
  const micro = t => new Date(t).toISOString().replace(/\.(\d{3})Z$/, ".$1000Z"); // MicroTime
  /** Take (create, renew ours, or take over an expired one) → true when we hold it. */
  async function take(onlyOurs) {
    const t = Date.now();
    const g = await call("GET", "/" + name);
    if (g.status === 404) {
      if (onlyOurs) return false;
      const c = await call("POST", "", { apiVersion: "coordination.k8s.io/v1", kind: "Lease", metadata: { name, namespace }, spec: { holderIdentity: holderId, leaseDurationSeconds: durationS, acquireTime: micro(t), renewTime: micro(t), leaseTransitions: 0 } });
      return c.status === 201 || c.status === 200;
    }
    if (g.status !== 200 || !g.json || !g.json.spec) throw new Error("lease read answered " + g.status);
    const spec = g.json.spec; const holder = spec.holderIdentity || "";
    const renewed = Date.parse(spec.renewTime || spec.acquireTime || 0) || 0;
    const expired = !holder || renewed + (Number(spec.leaseDurationSeconds) || durationS) * 1000 < t;
    const ours = holder === holderId;
    if (onlyOurs && !ours) return false;
    if (!ours && !expired) return false;
    const next = Object.assign({}, g.json, { spec: Object.assign({}, spec, { holderIdentity: holderId, leaseDurationSeconds: durationS, renewTime: micro(t) }, ours ? {} : { acquireTime: micro(t), leaseTransitions: (Number(spec.leaseTransitions) || 0) + 1 }) });
    const u = await call("PUT", "/" + name, next); // metadata.resourceVersion from the read: a racing writer gets 409
    return u.status === 200;
  }
  return {
    kind: "k8s-lease",
    acquire: () => take(false),
    renew: () => take(true),
    async release() {
      const g = await call("GET", "/" + name).catch(() => null);
      if (!g || g.status !== 200 || !g.json || !g.json.spec || g.json.spec.holderIdentity !== holderId) return;
      await call("PUT", "/" + name, Object.assign({}, g.json, { spec: Object.assign({}, g.json.spec, { holderIdentity: null, renewTime: null }) })).catch(() => null);
    },
    async holder() {
      const g = await call("GET", "/" + name);
      if (g.status !== 200 || !g.json || !g.json.spec || !g.json.spec.holderIdentity) return null;
      const s = g.json.spec; const exp = (Date.parse(s.renewTime || s.acquireTime || 0) || 0) + (Number(s.leaseDurationSeconds) || durationS) * 1000;
      if (exp < Date.now()) return null;
      const [hid, hurl] = String(s.holderIdentity).split("|");
      return { id: hid, url: hurl || null, expiresAt: exp };
    },
  };
}

module.exports = { createFileLock, createLeaseLock };
