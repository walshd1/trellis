"use strict";
/* What a server still holds of a library once it is end-to-end encrypted (docs/SECURITY-MODEL.md section 5): the thief's case, a
   copy of the whole data directory searched for the library's words.
   ELO-01 task titles and notes are gone: from data.json, the delta log and the webhook events that were still waiting
   ELO-02 a form's answers wait sealed: nothing of them is on the disk, a device with the key opens them, a changed or
          swapped one does not open; an update by a device that sends no seal keeps the one the form has; a bad seal is ignored
   Run: cd server && node --test test/e2e-leftovers.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), http = require("node:http"), crypto = require("node:crypto");
const { startApp, snap, task } = require("./helpers");

const ENV = { format: "trellis-sync-enc", v: 1, kdf: { name: "PBKDF2", iter: 1 }, salt: "c2FsdA==", iv: "aXY=", data: "ZW5jcnlwdGVk" };
/** The files under dir that hold word. */
const holding = (dir, word) => fs.readdirSync(dir, { recursive: true }).map(f => path.join(dir, String(f))).filter(f => fs.statSync(f).isFile() && fs.readFileSync(f).includes(word)).map(f => path.relative(dir, f));
/** Turn the library of h end-to-end encrypted, as a device does. */
async function encrypt(h) { const d = await h.api("GET", "/v1/data"); const r = await h.api("PUT", "/v1/data", { body: ENV, headers: d.status === 200 ? { "If-Match": d.headers.get("etag") } : {} }); assert.equal(r.status, 200, r.text); await h.app.pushHooks.idle(); }

test("ELO-01 no title or note of the plain library stays on the disk", async () => {
  const hook = http.createServer((q, s) => { q.resume(); s.writeHead(500); s.end(); }); await new Promise(r => hook.listen(0, "127.0.0.1", r)); // a receiver that is down: its events wait
  const h = await startApp({ TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1" });
  try {
    await h.api("PUT", "/v1/data", { body: snap("dev1", { t1: task("t1", "First") }) });
    const r = await h.api("PATCH", "/v1/hooks", { body: { outgoing: [{ url: `http://127.0.0.1:${hook.address().port}/in` }] } }); assert.equal(r.status, 200, r.text);
    const cur = await h.api("GET", "/v1/data"); await h.api("PUT", "/v1/data", { body: snap("dev1", { t2: task("t2", "See the DIVORCELAWYER", { notes: "about the HIDDENMONEY" }) }), headers: { "If-Match": cur.headers.get("etag") } }); await h.app.pushHooks.idle();
    assert.ok(holding(h.dataDir, "DIVORCELAWYER").length >= 2, "while it is plain: the library and the waiting event");
    await encrypt(h);
    for (const w of ["DIVORCELAWYER", "HIDDENMONEY"]) assert.deepEqual(holding(h.dataDir, w), []);
    assert.equal((await h.api("GET", "/v1/hooks")).json.queued, 0); assert.equal((await h.api("GET", "/v1/hooks")).json.outgoing.length, 1, "the webhook itself stays");
  } finally { await h.close(); hook.close(); }
});

/** What js/notes/form-seal.js does on the device: a pair whose private half only this test holds, and the opening of an answer. */
function device() {
  const k = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }), pub = k.publicKey.export({ type: "spki", format: "der" });
  const open = (formId, a) => {
    const epk = Buffer.from(a.sealed.epk, "base64"), key = Buffer.from(crypto.hkdfSync("sha256", crypto.diffieHellman({ privateKey: k.privateKey, publicKey: crypto.createPublicKey({ key: epk, format: "der", type: "spki" }) }), Buffer.concat([epk, pub]), "trellis-form-answer-v1", 32));
    const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(a.sealed.iv, "base64")), b = Buffer.from(a.sealed.data, "base64"); d.setAAD(Buffer.from(`${formId}|${a.id}|${a.at}`)); d.setAuthTag(b.subarray(-16));
    return JSON.parse(d.update(b.subarray(0, -16), undefined, "utf8") + d.final("utf8")).fields;
  };
  return { seal: { v: 1, pub: pub.toString("base64"), salt: "c2FsdA==", priv: Buffer.from("sealed on the device").toString("base64") }, open };
}

test("ELO-02 form answers wait sealed", async () => {
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_PUBLISH_MIN_FILL_MS: "0" }), dev = device();
  const fields = [{ label: "Question", type: "text", required: true }];
  const say = async (f, text) => { const t = /name="t" value="([^"]+)"/.exec(await (await fetch(h.base + f.path)).text())[1]; const r = await fetch(h.base + f.path, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ f0: text, t }).toString() }); assert.equal(r.status, 200); };
  const waiting = async f => (await h.api("GET", `/v1/publish/${f.id}/submissions`)).json.items;
  try {
    await encrypt(h);
    const f = (await h.api("POST", "/v1/publish", { body: { kind: "form", ref: "form:p1", title: "Ask", doc: { fields, seal: dev.seal } } })).json; assert.equal(f.sealSalt, "c2FsdA==");
    await say(f, "my WHISTLEBLOWER report"); await say(f, "a second one");
    assert.deepEqual(holding(h.dataDir, "WHISTLEBLOWER"), []); const list = await waiting(f); assert.equal(list.length, 2); assert.equal(list[0].fields, undefined);
    assert.equal(dev.open(f.id, list[0])[0].value, "my WHISTLEBLOWER report"); assert.equal(list[0].sealed.priv, dev.seal.priv);
    assert.throws(() => device().open(f.id, list[0]), "another key"); assert.throws(() => dev.open("another form", list[0])); assert.throws(() => dev.open(f.id, Object.assign({}, list[0], { id: list[1].id })), "swapped");
    await h.api("PUT", "/v1/publish/" + f.id, { body: { title: "Ask again", doc: { fields } } }); await say(f, "still WHISTLEBLOWER"); assert.deepEqual(holding(h.dataDir, "WHISTLEBLOWER"), []); assert.equal((await waiting(f)).length, 3);
    assert.ok(!(await (await fetch(h.base + f.path)).text()).includes(dev.seal.priv), "the visitor's page does not show it");
    const rsa = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ type: "spki", format: "der" }).toString("base64");
    for (const seal of [null, "x", {}, Object.assign({}, dev.seal, { pub: rsa }), Object.assign({}, dev.seal, { v: 2 }), Object.assign({}, dev.seal, { priv: "<b>" })]) assert.equal((await h.api("POST", "/v1/publish", { body: { kind: "form", ref: "form:p2", title: "x", doc: { fields, seal } } })).json.sealSalt, undefined);
  } finally { await h.close(); }
});
