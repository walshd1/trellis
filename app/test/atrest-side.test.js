/* js/security/atrest-side.js: the small localStorage values beside the library while it is encrypted (CONTRACT.md
   "Encryption at rest" → Side values), on a stand-in Storage. Run: node app/test/atrest-side.test.js
     ARS-01 while on, side values are stored sealed under their own key and read back plain; other keys are untouched
     ARS-02 a plain value from before is sealed by open(); before open() a side key reads as missing
     ARS-03 a sealed value opens only under its own key name: one copied to another key reads as missing
     ARS-04 quick writes: the last one is what is stored; a removed value stays removed
     ARS-05 a value written before open() (its module saw nothing stored) never replaces the stored one; with nothing stored it
            is kept, sealed
     ARS-06 stop() leaves every value plain and gives Storage its own functions back
     ARS-07 once mayWrite() is false (turned off in another tab) or setItem is replaced (an erase), nothing is written */
"use strict";
const assert = require("node:assert");
class Storage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(String(k)) ? this.m.get(String(k)) : null; }
  setItem(k, v) { this.m.set(String(k), String(v)); }
  removeItem(k) { this.m.delete(String(k)); }
  key(i) { return [...this.m.keys()][i] ?? null; }
  get length() { return this.m.size; }
}
const own = { get: Storage.prototype.getItem, set: Storage.prototype.setItem, remove: Storage.prototype.removeItem };
const ls = new Storage(), other = new Storage();
Object.defineProperty(globalThis, "localStorage", { value: ls, configurable: true });
Object.assign(globalThis, { Storage, AtRestCore: require("../lib/atrest.js"), addEventListener() {}, removeEventListener() {} });
require("../js/security/atrest-side.js"); const Side = globalThis.AtRestSide;
const CHAT = "w10a-chats-v1", INBOX = "trellis-plx-inbox-v1", PR = "trellis-plx-pr-last:p1";
const disk = k => own.get.call(ls, k);
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };

(async () => {
  const { key } = await AtRestCore.create("correct horse battery"); let may = true;
  ls.setItem(CHAT, "chat from before"); ls.setItem("trellis-theme", "dark");
  await ok("ARS-02 before open() missing, then sealed", async () => {
    Side.start(() => may); assert.strictEqual(ls.getItem(CHAT), null);
    await Side.open(key); assert.strictEqual(ls.getItem(CHAT), "chat from before"); assert.match(disk(CHAT), /^tra1\./);
  });
  await ok("ARS-01 sealed on disk, plain to the page", async () => {
    ls.setItem(INBOX, "secret inbox"); ls.setItem(PR, "pull request"); ls.setItem("trellis-theme", "light"); other.setItem(CHAT, "another storage"); await Side.flush();
    for (const k of [INBOX, PR]) assert.match(disk(k), /^tra1\./);
    assert.strictEqual(ls.getItem(INBOX), "secret inbox"); assert.strictEqual(ls.getItem(PR), "pull request");
    assert.strictEqual(disk("trellis-theme"), "light"); assert.strictEqual(own.get.call(other, CHAT), "another storage");
  });
  await ok("ARS-03 bound to its key name", async () => {
    const text = disk(INBOX); ls.removeItem(PR); own.set.call(ls, PR, text); await Side.open(key); assert.strictEqual(ls.getItem(PR), null);
    ls.removeItem(PR);
  });
  await ok("ARS-04 the last write wins; removed stays removed", async () => {
    for (let i = 0; i < 20; i++) ls.setItem(INBOX, "v" + i);
    ls.setItem(PR, "gone"); ls.removeItem(PR); await Side.flush();
    assert.strictEqual(await AtRestCore.open(key, "side|" + INBOX, disk(INBOX)), "v19"); assert.strictEqual(disk(PR), null); assert.strictEqual(ls.getItem(PR), null);
  });
  await ok("ARS-06 stop() leaves plain values", async () => {
    await Side.stop(); assert.strictEqual(disk(CHAT), "chat from before"); assert.strictEqual(disk(INBOX), "v19");
    assert.strictEqual(Storage.prototype.getItem, own.get); assert.strictEqual(Storage.prototype.setItem, own.set); assert.strictEqual(Storage.prototype.removeItem, own.remove);
  });
  await ok("ARS-05 a value written before open()", async () => {
    Side.start(() => may); ls.setItem(CHAT, "early"); ls.setItem(PR, "early"); await Side.open(key);
    assert.strictEqual(ls.getItem(CHAT), "chat from before"); assert.strictEqual(await AtRestCore.open(key, "side|" + CHAT, disk(CHAT)), "chat from before");
    assert.strictEqual(ls.getItem(PR), "early"); assert.match(disk(PR), /^tra1\./);
  });
  await ok("ARS-07 no write once this page may not", async () => {
    const before = disk(CHAT); may = false; ls.setItem(CHAT, "too late"); await Side.flush(); assert.strictEqual(disk(CHAT), before);
    may = true; ls.setItem(CHAT, "being erased"); Storage.prototype.setItem = function () {}; await Side.flush(); assert.strictEqual(disk(CHAT), before);
  });
  console.log("atrest-side.test.js: " + n + " checks passed");
})().catch(e => { console.error(e); process.exit(1); });
