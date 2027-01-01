"use strict";
/**
 * What is kept on the server: the libraries with their tokens, devices and setup keys, the shared spaces, and hosted
 * accounts. Each handler answers one row of src/admin/routes.js.
 * Loaded by: src/admin.js. Tests: test/admin-second-factor.test.js, test/admin-consoles.test.js, test/accounts.test.js.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const { HttpError } = require("../trellis");
const { sha256 } = require("../store");
const { safeJsonParse } = require("../security");

const TOKEN_KINDS = ["api", "capture", "calendar", "mcp", "broker", "email", "hookin", "slackin", "recovery"]; // revocable by an admin

/** core: what src/admin.js shares with its parts; getAccounts(): the hosted-accounts module or null → the handlers. */
function createLibraries({ store, devices, spaces, nsSet, dir, checkWrite, getAccounts }) {
  const nsList = () => [...nsSet];
  /** The ns a route names: the full namespace or a unique prefix of 8+ hex characters (404 otherwise). */
  function nsOf(x) {
    const s = String(x || "").toLowerCase(); if (!/^[a-f0-9]{8,64}$/.test(s)) throw new HttpError(404, "no such library");
    const hit = nsList().filter(n => n.startsWith(s)); if (hit.length !== 1) throw new HttpError(404, "no such library"); return hit[0];
  }
  /** The libraries (configured namespaces) with their device and token counts. */
  async function libraries() {
    const all = await store.loadSecrets(); const out = new Map(nsList().map(n => [n, { ns: n, id: n.slice(0, 12), retired: devices.retired(n), setupKey: false, devices: 0, tokens: 0, lastSeenAt: null }]));
    for (const e of Object.values(all)) {
      const l = out.get(e.ns); if (!l) continue;
      if (e.kind === "device") { l.devices++; if (e.lastSeenAt && (!l.lastSeenAt || e.lastSeenAt > l.lastSeenAt)) l.lastSeenAt = e.lastSeenAt; }
      else if (e.kind === "setup") l.setupKey = true;
      else if (TOKEN_KINDS.includes(e.kind)) l.tokens++;
    }
    return [...out.values()];
  }
  /** One library's tokens (no secrets: kind, id, label, dates, scopes) and devices. */
  async function library(ns) {
    const all = await store.loadSecrets(); const tokens = [];
    for (const e of Object.values(all)) if (e.ns === ns && TOKEN_KINDS.includes(e.kind)) tokens.push({ kind: e.kind, id: e.id, label: e.label || null, createdAt: e.createdAt, scopes: e.scopes || undefined, expiresAt: e.expiresAt || undefined, lastUsedAt: e.lastUsedAt || undefined, viaDevice: e.viaDevice ? String(e.viaDevice).split(":")[1] : undefined });
    const { live } = await devices.entries(ns);
    return { ns, id: ns.slice(0, 12), retired: devices.retired(ns), tokens, devices: (await devices.listAll()).filter(d => d.ns === ns).map(d => Object.assign({}, d, { ns: undefined })), deviceCount: live.length };
  }
  /** The shared spaces on this server (read-only): id, name, e2e, members, the creating library. */
  async function spaceList() {
    if (!spaces) return [];
    let idx = { spaces: {} }; try { idx = safeJsonParse(await fsp.readFile(path.join(dir, "_spaces.json"), "utf8")) || idx; } catch (e) { /* none */ }
    const out = [];
    for (const [id, x] of Object.entries(idx.spaces || {})) {
      const sp = await spaces.load(sha256("space:" + id)).catch(() => null); if (!sp) continue;
      const members = Object.values(sp.members || {}).filter(m => !m.removedAt);
      out.push({ id, name: sp.name || "", e2e: !!sp.e2e, members: members.length, pending: Object.keys(sp.pending || {}).length, roles: members.reduce((o, m) => { o[m.role] = (o[m.role] || 0) + 1; return o; }, {}), creator: String((x && x.creator) || "").slice(0, 12), createdAt: x && x.createdAt ? new Date(x.createdAt).toISOString() : null });
    }
    return out;
  }

  /** GET libraries. */
  const listLibraries = async ({ res, send }) => send(res, 200, { libraries: await libraries() });
  /** GET libraries/:id. */
  const showLibrary = async ({ res, send, params }) => send(res, 200, await library(nsOf(params.id)));

  /** POST libraries/:id/setup-key: a new setup key (every device still using the configured token is signed out). */
  async function rotateSetupKey({ res, send, body, params }) {
    const ns = nsOf(params.id);
    const b = await body(); if (b.confirm !== true) throw new HttpError(400, "send {confirm: true}: every device still using the configured token is signed out", { code: "confirm" });
    const key = await devices.rotateSetupKey(ns);
    return send(res, 201, { key, retired: true });
  }

  /** DELETE libraries/:id/tokens/:kind/:tid. */
  async function revokeToken({ req, res, send, sess, params }) {
    const ns = nsOf(params.id);
    checkWrite(req, sess);
    if (!TOKEN_KINDS.includes(params.kind)) throw new HttpError(400, "that kind of token cannot be revoked here", { code: "bad_kind" });
    const n = await store.revokeSecret(ns, params.kind, params.tid); // audited by auditSecrets (actor: this admin)
    if (!n) throw new HttpError(404, "no such token");
    return send(res, 200, { ok: true });
  }

  /** DELETE libraries/:id/devices/:did (?wipe=1: also ask the device to erase its data). */
  async function removeDevice({ req, res, send, sess, params, q }) {
    const ns = nsOf(params.id);
    checkWrite(req, sess);
    const n = await devices.removeByAdmin(ns, params.did, q.wipe === undefined ? null : q.wipe === "1" || q.wipe === "true");
    if (n < 0) throw new HttpError(404, "no such device");
    return send(res, 200, { ok: true, revoked: n });
  }

  /** GET devices: every library's devices. */
  const listDevices = async ({ res, send }) => send(res, 200, { devices: (await devices.listAll()).map(d => Object.assign(d, { library: d.ns.slice(0, 12) })) });
  /** GET spaces. */
  const listSpaces = async ({ res, send }) => send(res, 200, { enabled: !!spaces, spaces: await spaceList() });

  /* ---------- hosted accounts (src/accounts.js, TRELLIS_SYNC_SAAS=1) ---------- */
  /** The hosted-accounts module; 404 when it is off. */
  function hosted() {
    const accounts = getAccounts(); if (!accounts) throw new HttpError(404, "hosted accounts are off on this server");
    return accounts;
  }
  /** The library of the account a route names; 404 when there is none. */
  async function accountNs(accounts, id) {
    const ns = /^[A-Za-z0-9_-]{22}$/.test(id) ? await accounts.nsOfAccount(id) : null;
    if (!ns) throw new HttpError(404, "no such account");
    return ns;
  }
  /** GET accounts. */
  const listAccounts = async ({ res, send, q }) => send(res, 200, { accounts: await hosted().list({ limit: Number(q.limit) || 200 }) });
  /** GET accounts/:id. */
  async function showAccount({ res, send, params }) {
    const accounts = hosted(), ns = await accountNs(accounts, params.id);
    const a = await accounts.loadAccount(ns), plan = a.plan || "free";
    return send(res, 200, { id: a.id, email: a.email, createdAt: a.createdAt, plan, limits: accounts.limitsFor({ kind: "account", id: a.id, plan }), orgs: a.orgs, deletion: a.deletion || null, devices: (await devices.entries(ns)).live.length });
  }
  /** POST accounts/:id/delete: schedule the deletion. */
  async function deleteAccount({ res, send, body, params }) {
    const accounts = hosted(), ns = await accountNs(accounts, params.id);
    const b = await body(); if (b.confirm !== true) throw new HttpError(400, "send {confirm: true}", { code: "confirm" });
    const a = await accounts.scheduleDelete(ns, { by: "admin" });
    return send(res, 202, { ok: true, deletion: a.deletion });
  }
  /** POST accounts/:id/delete/cancel. */
  async function keepAccount({ res, send, body, params }) {
    const accounts = hosted(), ns = await accountNs(accounts, params.id);
    await body(); await accounts.cancelDelete(ns);
    return send(res, 200, { ok: true });
  }

  return { listLibraries, showLibrary, rotateSetupKey, revokeToken, removeDevice, listDevices, listSpaces, listAccounts, showAccount, deleteAccount, keepAccount };
}

module.exports = { createLibraries };
