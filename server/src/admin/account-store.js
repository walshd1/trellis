"use strict";
/**
 * The account file as a running server uses it: changes one at a time under an in-process lock, and on a warm standby
 * only its own sessions and factor counters are written. Tests: test/admin-second-factor.test.js, test/ha-fence.test.js.
 * Loaded by: src/admin.js.
 */
const fs = require("node:fs");
const path = require("node:path");
const { HttpError } = require("../trellis");
const { safeJsonParse } = require("../security");
const { writeState } = require("../durable-file");
const { loadDb, saveDb, passkeysOf } = require("./account-file");

/** opts: {dir (DATA_DIR), ha (src/ha.js or null)} → {load(), edit(fn)}. */
function createAccountStore({ dir, ha }) {
  let chain = Promise.resolve();
  /* A standby (package n-ha, src/ha.js) reads the accounts the primary replicates but keeps its own sessions, and the TOTP
     steps and passkey counters used on it, in DATA_DIR/_admin-local.json (never replicated; moved into _admin.json at
     promotion). Account changes are refused there (409 standby): make them on the primary. */
  const LOCAL = path.join(dir, "_admin-local.json");
  const localMode = () => !!ha && ha.role() === "standby";
  /** Bring the code steps and passkey counters used on this standby into j, where they are ahead of the primary's. */
  function addUsed(j, used) {
    for (const [id, u] of Object.entries(used)) {
      const a = Object.hasOwn(j.admins, id) ? j.admins[id] : null; if (!a || !u || typeof u !== "object") continue;
      if (a.totp && Number(u.step) > Number(a.totp.lastStep || 0)) a.totp.lastStep = Number(u.step);
      for (const pk of passkeysOf(a)) { const c = u.pk && Number(u.pk[pk.id]); if (c > Number(pk.signCount || 0)) pk.signCount = c; }
    }
  }
  /** The account file as this node uses it (see above). */
  function load() {
    const j = loadDb(dir);
    if (!localMode()) return j;
    let l = null; try { l = safeJsonParse(fs.readFileSync(LOCAL, "utf8")); } catch (e) { l = null; }
    j.sessions = l && l.sessions && typeof l.sessions === "object" && !Array.isArray(l.sessions) ? l.sessions : {};
    addUsed(j, l && l.used && typeof l.used === "object" ? l.used : {});
    return j;
  }
  /** An administrator list without what using a factor changes (for the standby's "no account changes" check). */
  const accountsOf = j => JSON.stringify(Object.values(j.admins).map(a => Object.assign({}, a, { totp: a.totp ? Object.assign({}, a.totp, { lastStep: 0 }) : a.totp, passkeys: passkeysOf(a).map(pk => Object.assign({}, pk, { signCount: 0, lastUsedAt: null, bs: null })) }))) + JSON.stringify(j.settings);
  /** Write the account file (on a standby: only the local sessions and counters). */
  function save(j) {
    if (!localMode()) return saveDb(dir, j);
    if (accountsOf(j) !== accountsOf(load())) throw new HttpError(409, "this server is a standby: change administrator accounts on the primary", { code: "standby" });
    const used = {};
    for (const a of Object.values(j.admins)) used[a.id] = { step: a.totp ? Number(a.totp.lastStep || 0) : 0, pk: Object.fromEntries(passkeysOf(a).map(pk => [pk.id, Number(pk.signCount || 0)])) };
    writeState(LOCAL, JSON.stringify({ v: 1, sessions: j.sessions, used }));
  }
  /** Change the account file under an in-process lock (fn edits it in place; its answer is returned). */
  function edit(fn) {
    const run = chain.then(async () => { const j = load(); const r = await fn(j); save(j); return r; });
    chain = run.catch(() => {}); return run;
  }
  return { load, edit };
}

module.exports = { createAccountStore };
