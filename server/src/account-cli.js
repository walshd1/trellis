"use strict";
/**
 * The operator's command line for hosted accounts (package p-accounts; docs/saas.md "Operator commands"). It works on the
 * data directory directly, so the server must be stopped (one process per data directory: refused while DATA_DIR/
 * _server.lock names a live server). Every change goes to the audit log with actor "cli".
 *
 *   trellis-sync-server account list [--data-dir DIR]
 *   trellis-sync-server account export <email> [--out FILE] [--data-dir DIR]   the account's GDPR export (ZIP; default
 *                                                                              ./trellis-account-<date>.zip)
 *   trellis-sync-server account delete <email> [--now] [--force] [--data-dir DIR]
 *        schedule the deletion with the grace period (TRELLIS_SYNC_SAAS_DELETE_GRACE_DAYS, default 7); --now deletes at
 *        once; an account that owns organisations is refused unless --force (its organisations are then deleted too)
 *   trellis-sync-server account cancel-delete <email> [--data-dir DIR]
 *
 * API: main(argv, io) → exit code (io: {env, out, err} for tests). Tests: test/accounts-gdpr.test.js.
 */
const fs = require("node:fs");
const path = require("node:path");
const { loadConfig } = require("./config");
const { Store } = require("./store");
const { requestContext } = require("./security");
const { createAudit } = require("./audit-log");
const BK = require("./backup");

const USAGE = "usage: trellis-sync-server account list | export <email> [--out FILE] | delete <email> [--now] [--force] | cancel-delete <email>  [--data-dir DIR]";

async function main(argv, io = {}) {
  const env = io.env || process.env, out = io.out || (s => console.log(s)), err = io.err || (s => console.error(s));
  const args = argv.slice(); const flag = n => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
  const opt = n => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v || ""; };
  const dataDir = path.resolve(opt("--data-dir") || env.TRELLIS_SYNC_DATA_DIR || "./data");
  const outFile = opt("--out"); const now = flag("--now"), force = flag("--force");
  const cmd = args[0], email = args[1];
  if (!["list", "export", "delete", "cancel-delete"].includes(cmd) || (cmd !== "list" && !email)) { err(USAGE); return 2; }
  const live = BK.liveServer(dataDir);
  if (live) { err(`a sync server (process ${live.pid}) is running on ${dataDir}: stop it first (one process per data directory)`); return 1; }
  const config = loadConfig(Object.assign({}, env, { TRELLIS_SYNC_SAAS: "1", TRELLIS_SYNC_DATA_DIR: dataDir }));
  const store = new Store(dataDir, { secretsJournalMin: config.secretsJournalMin });
  const audit = createAudit(config, null);
  const nsSet = new Set();
  const devices = require("./devices").createDevices({ store, config, audit, nsSet });
  const accounts = require("./accounts").createAccounts({ store, config, audit, nsSet, devices, publicBase: () => config.publicUrl || "http://localhost", clientIp: () => "cli" });
  return requestContext.run({ actor: "cli" }, async () => {
    await accounts.ready;
    if (cmd === "list") {
      const list = await accounts.list({ limit: 1000 });
      for (const a of list) out(`${a.id}  ${a.email}  ${a.plan}  created ${String(a.createdAt).slice(0, 10)}${a.deletion ? "  deletion " + String(a.deletion).slice(0, 10) : ""}`);
      out(`${list.length} account(s)`); return 0;
    }
    const hit = await accounts.findByEmail(email);
    if (!hit) { err("no account has that address"); return 1; }
    if (cmd === "export") {
      const file = path.resolve(outFile || `trellis-account-${new Date().toISOString().slice(0, 10)}.zip`);
      const ws = fs.createWriteStream(file, { mode: 0o600 });
      const r = await accounts.exportTo(hit.ns, ws);
      await new Promise((resolve, reject) => { ws.on("error", reject); ws.end(resolve); });
      audit("account.export", { target: "account:" + hit.accountId, via: "cli" });
      out(`wrote ${file} (${r.files} files)`); return 0;
    }
    if (cmd === "cancel-delete") { await accounts.cancelDelete(hit.ns); out("deletion cancelled"); return 0; }
    const a = await accounts.loadAccount(hit.ns);
    const owned = await accounts.orgs.ownedBy(a);
    if (owned.length && !force) { err(`the account owns ${owned.length} organisation(s) (${owned.map(o => o.name).join(", ")}): transfer them first, or add --force to delete them too`); return 1; }
    if (now) { const r = await accounts.purge(hit.ns, "operator"); out(`deleted: ${r.secrets} index entries, ${r.spaces} shared space(s), ${r.files} file(s)`); return 0; }
    if (owned.length) for (const o of owned) { const x = await accounts.orgs.load(o.id); if (x) await accounts.orgs.dropMember(o.id, a, { purge: true }); }
    const d = await accounts.scheduleDelete(hit.ns, { by: "operator" });
    out(`deletion scheduled for ${d.deletion.purgeAt} (the running server deletes it then; --now deletes at once)`); return 0;
  });
}

module.exports = { main, USAGE };
