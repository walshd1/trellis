"use strict";
/**
 * GDPR for hosted accounts (src/accounts.js; docs/saas.md "Export and deletion"): the self-service export (a ZIP of
 * everything the server holds about an account) and the hard deletion of a library at the end of its grace period (or at
 * once by the operator's command line, src/account-cli.js). Node built-ins only; works with a live server (hooks for the
 * spaces cache, quota totals, delta log and event streams) and offline (the command line: store only).
 *
 * The export (README.txt inside says the same): account.json (no passphrase hash, no passkey keys), sessions.json,
 * devices.json, secrets.json (what kinds of tokens exist, never their values or hashes), library/… (every file of the
 * library's folder: data.json as stored, possibly end-to-end encrypted, attachments, blobs, device activity, integration
 * settings), spaces/<id>/… (the shared spaces the library created), orgs.json (memberships; the record of organisations
 * the account owns), audit.json (the audit log's entries about the account or its library). The ZIP is written as a
 * stream and switches to ZIP64 where it must (an entry or the archive past 4 GiB, 65535 entries or more; src/account-zip.js).
 *
 * The deletion: every secret of the library (device credentials, API and capture tokens, sessions, the e-mail lookup, the
 * anchor) and every secret a device of it created elsewhere (viaDevice / viaRecovery tags), the shared spaces it created
 * (their member tokens, data and index entries), its published pages' index entries, then its folder. The audit log keeps
 * its hash-chained entries (they name the account's random id, never its address).
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const { safeJsonParse } = require("./security");
const { atomicWrite } = require("./store");
const U = require("./account-util");
const AuditLog = require("./audit-log");
const HAF = require("./ha-feed");

const NS_RE = /^[a-f0-9]{64}$/;
const SPACE_ID_RE = /^[A-Za-z0-9_-]{22}$/;
const FILES_MAX = 500000; // per folder walked; the ZIP itself takes up to a million entries (ZIP64)

async function readJsonFile(f, d) { try { return safeJsonParse(await fsp.readFile(f, "utf8")) || d; } catch (e) { return d; } }
/** Every file under dir (relative, forward slashes), depth first, never following links. */
async function walk(dir, rel = "", out = []) {
  let list = []; try { list = await fsp.readdir(path.join(dir, rel), { withFileTypes: true }); } catch (e) { return out; }
  for (const d of list) {
    const r = rel ? rel + "/" + d.name : d.name;
    if (d.isDirectory()) await walk(dir, r, out); else if (d.isFile()) out.push(r);
    if (out.length > FILES_MAX) throw new Error("too many files to export");
  }
  return out;
}
const spaceNs = id => U.sha256("space:" + id);
/** The ids of the shared spaces library ns created (DATA_DIR/_spaces.json). */
async function spacesOf(dataDir, ns) {
  const idx = await readJsonFile(path.join(dataDir, "_spaces.json"), {});
  return Object.entries(idx.spaces || {}).filter(([id, s]) => SPACE_ID_RE.test(id) && s && s.creator === ns).map(([id]) => id);
}

/** Write the export ZIP of library ns (account a) to the writable out. ctx: {store, config, ns, account, devices, orgs}. */
async function exportZip({ store, config, ns, account, devices = null, orgs = null, out }) {
  if (!NS_RE.test(String(ns))) throw new Error("bad namespace");
  const z = U.zipWriter(out); const now = new Date();
  const json = v => JSON.stringify(v, null, 2);
  const a = account || {};
  await z.add("README.txt", `Trellis account export\n\nMade ${now.toISOString()} for account ${a.id || "?"} (${a.email || "?"}).\n\naccount.json   your account (no passphrase hash, no passkey key material)\nsessions.json  signed-in browsers\ndevices.json   your library's devices\nsecrets.json   the kinds of tokens and links your library has (never their values)\nlibrary/       every file of your library as the server keeps it (data.json may be end-to-end encrypted:\n               open it with the Trellis app and your passphrase); attachments and large files included\nspaces/        the shared spaces your library created\norgs.json      your organisations (and the full record of those you own)\naudit.json     the server's audit-log entries about your account or library\n`);
  await z.add("account.json", json({ id: a.id, email: a.email, createdAt: a.createdAt, verifiedAt: a.verifiedAt, plan: a.plan || "free", pwChangedAt: a.pwChangedAt, deletion: a.deletion || null,
    passkeys: (a.passkeys || []).map(pk => ({ id: pk.id, name: pk.name, createdAt: pk.createdAt, lastUsedAt: pk.lastUsedAt || null })), orgs: a.orgs || {} }));
  await store.loadSecrets();
  const mine = store.secretsOf(ns);
  await z.add("sessions.json", json(mine.filter(([, e]) => e.kind === "account-session").map(([, e]) => ({ id: e.id, browser: e.label, createdAt: e.createdAt, lastSeenAt: e.seen ? new Date(e.seen).toISOString() : null, network: e.ip || null }))));
  let devs = { live: [], dead: [] }; if (devices) devs = await devices.entries(ns);
  await z.add("devices.json", json({ devices: devs.live.map(e => ({ id: e.id, name: e.label, platform: e.platform, how: e.how, createdAt: e.createdAt, lastSeenAt: e.lastSeenAt || null, network: e.lastIp || null })), removed: devs.dead.map(e => ({ id: e.id, name: e.label, removedAt: e.removedAt || null })) }));
  await z.add("secrets.json", json(mine.filter(([, e]) => !["account-session", "device", "device-removed"].includes(e.kind)).map(([, e]) => ({ kind: e.kind, id: e.id, label: e.label || null, createdAt: e.createdAt, scopes: e.scopes, expiresAt: e.expiresAt || undefined }))));
  const dir = store.nsDir(ns);
  // files are streamed (two passes over one open handle, src/account-zip.js), never read whole: ZIP64 past 4 GiB
  for (const f of await walk(dir)) {
    if (f === "account.json" || f.endsWith(".tmp")) continue;
    await z.addFile("library/" + f, path.join(dir, f));
  }
  for (const id of await spacesOf(config.dataDir, ns)) {
    const sdir = path.join(config.dataDir, spaceNs(id));
    for (const f of await walk(sdir)) { if (f.endsWith(".tmp")) continue; await z.addFile(`spaces/${id}/${f}`, path.join(sdir, f)); }
  }
  await z.add("orgs.json", json(orgs && account ? await orgs.exportFor(account) : []));
  const seen = new Set(); const entries = [];
  for (const q of [a.id, ns.slice(0, 12)].filter(Boolean)) for (const e of AuditLog.read(config.dataDir, { q, limit: 1000 })) if (!seen.has(e.seq)) { seen.add(e.seq); entries.push(e); }
  entries.sort((x, y) => (x.seq || 0) - (y.seq || 0));
  await z.add("audit.json", json(entries));
  await z.finish();
  return { files: z.count };
}

/**
 * Delete library ns for good (see the header). ctx: {store, config, ns, spaces?, quota?, service?, w10d?, live?, leave?(ns)}.
 * → {secrets, spaces, files}.
 */
async function purgeLibrary({ store, config, ns, spaces = null, quota = null, service = null, w10d = null, live = null, leave = null }) {
  if (!NS_RE.test(String(ns))) throw new Error("bad namespace");
  if (leave) leave(ns);
  if (w10d && w10d.endNs) w10d.endNs(ns);
  const dataDir = config.dataDir; let nSpaces = 0;
  // the shared spaces the library created: member tokens, folder, index entry
  const ids = await spacesOf(dataDir, ns);
  for (const id of ids) {
    const sns = spaceNs(id);
    await store.revokeWhere(e => e && e.ns === sns);
    if (live && live.closeSpace) { try { live.closeSpace(sns, "deleted"); } catch (e) { /* closed */ } }
    await store.withLock("ns:" + sns, async () => { await fsp.rm(path.join(dataDir, sns), { recursive: true, force: true }); HAF.noteDelete(path.join(dataDir, sns)); });
    if (spaces && spaces.forget) spaces.forget(sns);
    if (quota) quota.reset(sns);
    if (service && service.deltaLog && service.deltaLog.forget) service.deltaLog.forget(sns);
    nSpaces++;
  }
  if (ids.length) await store.withLock("spaces-index", async () => { const f = path.join(dataDir, "_spaces.json"); const idx = await readJsonFile(f, null); if (!idx || !idx.spaces) return; for (const id of ids) delete idx.spaces[id]; await atomicWrite(f, JSON.stringify(idx)); });
  // published pages' slugs
  await store.withLock("published-index", async () => { const f = path.join(dataDir, "_published.json"); const ix = await readJsonFile(f, null); if (!ix) return; let n = 0; for (const h of Object.keys(ix)) if (ix[h] && ix[h].ns === ns) { delete ix[h]; n++; } if (n) await atomicWrite(f, JSON.stringify(ix)); });
  // every secret of the library, and what its devices or phrase sign-in created elsewhere
  const pre = ns + ":";
  const secrets = await store.revokeWhere(e => !!e && (e.ns === ns || (typeof e.viaDevice === "string" && e.viaDevice.startsWith(pre)) || e.viaRecovery === ns));
  // the folder: data, attachments, blobs, delta log, devices.json, account.json
  let files = 0;
  await store.withLock("ns:" + ns, async () => { const d = path.join(dataDir, ns); try { files = (await walk(d)).length; } catch (e) { files = -1; } await fsp.rm(d, { recursive: true, force: true }); HAF.noteDelete(d); });
  if (quota) quota.reset(ns);
  if (service && service.deltaLog && service.deltaLog.forget) service.deltaLog.forget(ns);
  return { secrets, spaces: nSpaces, files };
}

module.exports = { exportZip, purgeLibrary, spacesOf };
