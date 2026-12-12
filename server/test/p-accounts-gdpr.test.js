"use strict";
/* Hosted accounts: the GDPR export, deletion with a grace period, the hard delete and the operator's command line
 * (package p-accounts, src/account-gdpr.js, src/account-cli.js). Local fakes only. Test ids PG-xx. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { snap, task } = require("./helpers");
const { startSaas, newDevice, PASS } = require("./p-accounts-helpers");
const U = require("../src/account-util");
const AuditLog = require("../src/audit-log");

const DAY = 24 * 3600 * 1000;

describe("export and deletion", () => {
  let h, t = Date.now();
  before(async () => { h = await startSaas({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SPACES: "1" }, { clock: () => new Date(t) }); });
  after(() => h.close());

  test("PG-01 the export holds the account, devices, the library's files, created spaces, organisations and audit entries", async () => {
    const c = await h.signup("exp@example.org");
    const d = newDevice();
    await c.call("POST", "/account/api/devices", Object.assign({ name: "Phone" }, d));
    await h.api("PUT", "/v1/data", { token: d.credential, body: snap("d1", { t1: task("t1", "Export me") }) });
    const att = await h.api("PUT", "/v1/attachments/note.txt", { token: d.credential, raw: "attached text", headers: { "Content-Type": "text/plain" } });
    const sp = await h.api("POST", "/v1/spaces", { token: d.credential, body: { name: "Mine", node: "n1", memberName: "Me" } });
    assert.equal(sp.status, 201);
    await c.call("POST", "/account/api/orgs", { name: "Exporters" });
    assert.equal((await c.call("POST", "/account/api/export", { passphrase: "wrong passphrase" })).status, 401, "step-up");
    const r = await c.call("POST", "/account/api/export", { passphrase: PASS });
    assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "application/zip");
    const files = Object.fromEntries(U.readZip(r.buf).map(f => [f.name, f.data]));
    for (const n of ["README.txt", "account.json", "sessions.json", "devices.json", "secrets.json", "library/data.json", "orgs.json", "audit.json"]) assert.ok(files[n], n);
    const acct = JSON.parse(files["account.json"]);
    assert.equal(acct.email, "exp@example.org"); assert.equal(acct.pw, undefined);
    assert.ok(!r.buf.toString("latin1").includes("scrypt$"), "no passphrase hash anywhere");
    assert.ok(files["library/data.json"].toString().includes("Export me"));
    assert.ok([200, 201].includes(att.status), att.text);
    assert.ok(Object.keys(files).some(n => n.startsWith("library/attachments/")), "attachments included");
    assert.ok(Object.keys(files).some(n => n.startsWith("spaces/" + sp.json.spaceId + "/")), "the created space");
    assert.equal(JSON.parse(files["devices.json"]).devices[0].name, "Phone");
    assert.equal(JSON.parse(files["orgs.json"])[0].record.name, "Exporters");
    const audit = JSON.parse(files["audit.json"]);
    assert.ok(audit.some(e => e.event === "account.create"));
    assert.ok(!JSON.stringify(JSON.parse(files["secrets.json"])).match(/[a-f0-9]{64}/), "no hashes in secrets.json");
  });

  test("PG-02 deletion: refused for an organisation owner; scheduled with a grace period; devices stop; cancel restores", async () => {
    const c = await h.signup("del@example.org");
    const d = newDevice(); await c.call("POST", "/account/api/devices", d);
    const org = (await c.call("POST", "/account/api/orgs", { name: "Mine" })).json;
    assert.equal((await c.call("POST", "/account/api/delete", { passphrase: PASS })).status, 409);
    assert.equal((await c.call("DELETE", "/account/api/orgs/" + org.id, { passphrase: PASS })).status, 200);
    const r = await c.call("POST", "/account/api/delete", { passphrase: PASS });
    assert.equal(r.status, 202, r.text);
    assert.equal(Date.parse(r.json.deletion.purgeAt) - Date.parse(r.json.deletion.requestedAt), 7 * DAY);
    await h.waitMail({ to: "del@example.org", kind: "account-delete" });
    assert.equal((await h.api("GET", "/v1/tasks", { token: d.credential })).status, 401, "the library is off while it waits");
    assert.equal((await c.call("GET", "/account/api/me")).json.deletion.purgeAt, r.json.deletion.purgeAt);
    assert.equal((await c.call("POST", "/account/api/devices", newDevice())).status, 409, "no new devices meanwhile");
    assert.equal((await c.call("POST", "/account/api/delete/cancel", {})).status, 200);
    assert.equal((await h.api("GET", "/v1/tasks", { token: d.credential })).status, 200, "back after cancelling");
    const audit = AuditLog.read(h.dataDir, { action: "account.delete" });
    assert.ok(audit.some(e => e.event === "account.delete-requested") && audit.some(e => e.event === "account.delete-cancelled"));
  });

  test("PG-03 after the grace period the sweep deletes data, secrets, attachments, spaces and index entries for good", async () => {
    const c = await h.signup("gone@example.org");
    const other = await h.signup("stays@example.org");
    const d = newDevice(); await c.call("POST", "/account/api/devices", d);
    const d2 = newDevice(); await other.call("POST", "/account/api/devices", d2);
    await h.api("PUT", "/v1/data", { token: d.credential, body: snap("d1", { t1: task("t1", "Bye") }) });
    const sp = await h.api("POST", "/v1/spaces", { token: d.credential, body: { name: "Doomed", node: "n1", memberName: "Me" } });
    const tok = await h.api("POST", "/v1/api-tokens", { token: d.credential, body: { label: "cli", scopes: ["read"] } });
    const ns = c.ns;
    assert.ok(fs.existsSync(path.join(h.dataDir, ns)));
    assert.equal((await c.call("POST", "/account/api/delete", { passphrase: PASS })).status, 202);
    assert.equal((await h.app.accounts.sweep()).purged, 0, "not before the grace period ends");
    t += 7 * DAY + 1000;
    const s = await h.app.accounts.sweep();
    assert.equal(s.purged, 1);
    assert.ok(!fs.existsSync(path.join(h.dataDir, ns)), "the library folder is gone");
    assert.equal(h.app.store.secretsOf(ns).length, 0, "no index entry of the library is left");
    const all = await h.app.store.loadSecrets();
    assert.ok(!Object.values(all).some(e => e.ns === h.app.spaces.spaceNs(sp.json.spaceId)), "the space's member tokens are gone");
    assert.ok(!fs.existsSync(path.join(h.dataDir, h.app.spaces.spaceNs(sp.json.spaceId))), "the space's folder is gone");
    const idx = JSON.parse(fs.readFileSync(path.join(h.dataDir, "_spaces.json"), "utf8"));
    assert.ok(!idx.spaces[sp.json.spaceId]);
    assert.equal(await h.app.accounts.findByEmail("gone@example.org"), null);
    assert.equal((await h.client().call("POST", "/account/api/signin", { email: "gone@example.org", passphrase: PASS })).status, 401);
    assert.equal((await h.api("GET", "/v1/tasks", { token: d.credential })).status, 401);
    assert.equal(tok.status, 201, tok.text);
    assert.equal((await h.api("GET", "/v1/tasks", { token: tok.json.token })).status, 401);
    assert.equal((await h.api("GET", "/v1/tasks", { token: d2.credential })).status, 200, "other accounts untouched");
    assert.ok(AuditLog.read(h.dataDir, { action: "account.purge" }).length === 1);
    // the address can sign up again: a new, different library
    const again = await h.signup("gone@example.org");
    assert.notEqual(again.ns, ns);
  });
});

describe("operator command line", () => {
  let h, dataDir;
  before(async () => {
    h = await startSaas({ TRELLIS_SYNC_WEB_DIR: "off" });
    const c = await h.signup("cli@example.org"); const d = newDevice(); await c.call("POST", "/account/api/devices", d);
    await h.api("PUT", "/v1/data", { token: d.credential, body: snap("d1", { t1: task("t1", "From the CLI") }) });
    await h.signup("cli2@example.org");
    dataDir = h.dataDir;
    await new Promise(r => h.app.server.close(r));
  });
  after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const run = async (...argv) => { const out = [], err = []; const code = await require("../src/account-cli").main(argv.concat(["--data-dir", dataDir]), { env: { TRELLIS_SYNC_SAAS_SECRET: "test-saas-secret-0123456789abcdefghijklmnop" }, out: s => out.push(s), err: s => err.push(s) }); return { code, out: out.join("\n"), err: err.join("\n") }; };

  test("PG-10 account list / export / delete --now / unknown address", async () => {
    const l = await run("list"); assert.equal(l.code, 0); assert.match(l.out, /cli@example\.org/); assert.match(l.out, /2 account\(s\)/);
    const file = path.join(os.tmpdir(), "trellis-export-" + process.pid + ".zip");
    const e = await run("export", "cli@example.org", "--out", file);
    assert.equal(e.code, 0, e.err);
    const files = U.readZip(fs.readFileSync(file)); fs.rmSync(file);
    assert.ok(files.find(f => f.name === "library/data.json").data.toString().includes("From the CLI"));
    assert.equal((await run("export", "nobody@example.org")).code, 1);
    assert.equal((await run("bogus")).code, 2);
    const s = await run("delete", "cli2@example.org");
    assert.equal(s.code, 0, s.err); assert.match(s.out, /scheduled/);
    assert.equal((await run("cancel-delete", "cli2@example.org")).code, 0);
    const d = await run("delete", "cli@example.org", "--now");
    assert.equal(d.code, 0, d.err); assert.match(d.out, /deleted/);
    assert.match((await run("list")).out, /1 account\(s\)/);
    assert.ok(AuditLog.read(dataDir, { action: "account.purge" }).some(x => x.actor === "cli" || x.actor === "server"));
  });
  test("PG-11 refused while a server runs on the data directory", async () => {
    fs.writeFileSync(path.join(dataDir, "_server.lock"), JSON.stringify({ pid: process.ppid }));
    try { const r = await run("list"); assert.equal(r.code, 1); assert.match(r.err, /running/); } finally { fs.rmSync(path.join(dataDir, "_server.lock")); }
  });
});
