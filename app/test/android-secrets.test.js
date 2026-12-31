/* The mobile apps' secret stores: AES-GCM under the Android Keystore on Android (js/platform/platform-pure.js androidSecrets), the
 * system Keychain on iPhone and iPad.
 *   AND-01 values are kept, replaced, read back and deleted; a missing one reads as null
 *   AND-02 a failure of the native store rejects: never "no value", never "saved" or "deleted"
 *   AND-03 the native method and parameter names are those of the installed plugin version (when mobile/ is installed)
 *   AND-04 the packages: the Android plugin pinned to the version that was read; each app builds every plugin but the other's store
 *   AND-05 platform.js uses the Android store on Android only, and everywhere it keeps a secret
 * Run: node app/test/android-secrets.test.js (also by scripts/run-tests.js --unit) */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { androidSecrets } = require("../js/platform/platform-pure.js");

const ROOT = path.join(__dirname, "..", ".."), MOBILE = path.join(ROOT, "mobile");
let n = 0;
const ok = async (name, f) => { await f(); n++; console.log("  ok - " + name); };

(async () => {
  await ok("AND-01 values are kept, replaced, read back and deleted", async () => {
    const m = new Map(), s = androidSecrets({
      internalGetItem: async a => ({ data: m.has(a.prefixedKey) ? m.get(a.prefixedKey) : null }),
      internalSetItem: async a => { assert.equal(typeof a.data, "string"); assert.equal(a.sync, false); m.set(a.prefixedKey, a.data); },
      internalRemoveItem: async a => ({ success: m.delete(a.prefixedKey) }),
    });
    assert.deepEqual(await s.get({ key: "a" }), { value: null });
    await s.set({ key: "a", value: "one" }); await s.set({ key: "a", value: "tw\u00f6 \u{1F511}" });
    assert.deepEqual(await s.get({ key: "a" }), { value: "tw\u00f6 \u{1F511}" }); assert.deepEqual([...m.keys()], ["trellis:a"]);
    await s.remove({ key: "a" }); assert.equal(m.size, 0); await s.remove({ key: "a" }); // nothing there: fine
  });

  await ok("AND-02 a failure rejects", async () => {
    const f = async () => { throw new Error("native failure"); }, s = androidSecrets({ internalGetItem: f, internalSetItem: f, internalRemoveItem: f });
    for (const p of [s.get({ key: "a" }), s.set({ key: "a", value: "v" }), s.remove({ key: "a" })]) await assert.rejects(p, /native failure/);
  });

  const pkg = JSON.parse(fs.readFileSync(path.join(MOBILE, "package.json"), "utf8")), NEW = "@aparajita/capacitor-secure-storage", OLD = "capacitor-secure-storage-plugin";
  const java = path.join(MOBILE, "node_modules", NEW, "android/src/main/java/com/aparajita/capacitor/securestorage/SecureStorage.java");
  if (fs.existsSync(java)) await ok("AND-03 the native names are those of the installed plugin", async () => {
    const src = fs.readFileSync(java, "utf8");
    for (const s of ['@CapacitorPlugin(name = "SecureStorage")', "void internalGetItem(", "void internalSetItem(", "void internalRemoveItem(", 'getString("prefixedKey")', 'getString("data")', 'result.put("data"']) assert.ok(src.includes(s), s);
  }); else console.log("  skip - AND-03 (npm ci in mobile/ first)");

  await ok("AND-04 one version that was read, and each app without the other's store", async () => {
    assert.equal(pkg.dependencies[NEW], "9.0.0", "the version whose code was read: its native methods are called directly, so check a new one (npm ci in mobile/ runs AND-03; read SecureStorage.java) before changing this line");
    const cfg = JSON.parse(fs.readFileSync(path.join(MOBILE, "capacitor.config.json"), "utf8"));
    const plugins = Object.keys(pkg.dependencies).filter(x => !/^@capacitor\/(core|android|ios)$/.test(x));
    assert.deepEqual(cfg.ios.includePlugins.slice().sort(), plugins.filter(x => x !== NEW).sort());
    assert.deepEqual(cfg.android.includePlugins.slice().sort(), plugins.filter(x => x !== OLD).sort());
  });

  await ok("AND-05 platform.js takes the Android store on Android only, and everywhere it keeps a secret", async () => {
    const src = fs.readFileSync(path.join(ROOT, "app/js/platform/platform.js"), "utf8"), code = /const secureStore = .*\n/.exec(src)[0];
    const pick = (kind, plugins) => new Function("env", "capPlugin", "PP", code + "return secureStore();")(() => ({ kind }), x => plugins[x] || null, { androidSecrets: a => ["android", a] });
    const O = { old: 1 }, N = { now: 1 };
    assert.deepEqual(pick("android", { SecureStorage: N }), ["android", N]); assert.equal(pick("ios", { SecureStoragePlugin: O, SecureStorage: N }), O); assert.equal(pick("web", {}), null);
    assert.equal(src.split('capPlugin("SecureStoragePlugin")').length, 2, "no other place goes to a plugin directly");
  });

  console.log(`android-secrets.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
