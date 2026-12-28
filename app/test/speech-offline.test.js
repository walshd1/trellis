/* Wave H (offline speech engine): the parts that can be checked without a browser or a phone.
   Ids HS-xx: HS-01 the native bridge (js/ai/stt-native.js) with a stub TrellisSpeech plugin: registration, available() only
   for on-device recognition, the PCM it sends, the text it returns · HS-02 cancel reaches the plugin and rejects as cancelled
   · HS-03 no plugin / not on the device / a plugin that throws: not offered · HS-04 the built-in runtime's pins agree
   (js/ai/stt-local.js BUILTIN, scripts/build-web.js VENDOR, package.json, the vendored copy when present) · HS-05 the native
   sources are wired: setup-native.js registers TrellisSpeechPlugin, the iOS bridge registers it, the usage texts and the
   on-device flags are there.
   The plugins themselves (Java / Swift) can't run here: docs/native.md "Manual device checklist" lists what to check on a phone.
   Run: node app/test/speech-offline.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const ROOT = path.join(__dirname, "..", "..");
const { pcm16Base64, create } = require("../js/ai/stt-native.js");

let pass = 0, fail = 0; const failures = []; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const cancelled = () => Object.assign(new Error("Transcription cancelled."), { name: "AbortError" });
/** A stub plugin: answers as configured and records every call. */
function stub(o = {}) {
  const calls = [];
  return { calls, available: async a => { calls.push(["available", a]); if (o.throws) throw new Error("boom"); return o.answer || { available: true, onDevice: true }; },
    transcribe: a => { calls.push(["transcribe", a]); return o.hang ? new Promise(() => {}) : Promise.resolve({ text: "  water the plants " }); },
    cancel: async () => { calls.push(["cancel"]); return {}; } };
}
const deps = (P, pcm) => ({ plugin: () => P, pcmOf: async () => pcm || new Float32Array([0, 0.5, -0.5, 1, -1, 2]), label: () => "On-device (test)", cancelled });

test("HS-01 bridge: registers once, offered only after an on-device answer, sends 16-bit PCM and returns the text", async () => {
  const H = {}; const P = stub(); const n = create(H, deps(P));
  assert.strictEqual(H.TrellisSttEngines.length, 1); assert.strictEqual(H.TrellisSttEngines[0], n.engine);
  assert.strictEqual(n.engine.id, "device"); assert.strictEqual(String(n.engine.label), "On-device (test)");
  assert.strictEqual(n.engine.available(), false, "not offered before the plugin answered");
  await n.probe(); assert.strictEqual(n.engine.available(), true);
  create(H, deps(P)); assert.strictEqual(H.TrellisSttEngines.length, 1, "a second load doesn't add a second engine");
  let prog = null;
  const text = await n.engine.transcribe({}, { lang: "en", onProgress: d => { prog = d; } });
  assert.strictEqual(text, "water the plants"); assert.strictEqual(prog, 1);
  const t = P.calls.find(c => c[0] === "transcribe")[1];
  assert.strictEqual(t.sampleRate, 16000); assert.strictEqual(t.lang, "en");
  const pcm = Buffer.from(t.audio, "base64"); assert.strictEqual(pcm.length, 12);
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5].map(i => pcm.readInt16LE(i * 2)), [0, 16383, -16384, 32767, -32768, 32767], "clamped little-endian 16-bit samples");
  assert.strictEqual(pcm16Base64(new Float32Array(0)), "");
});
test("HS-02 bridge: cancel calls the plugin's cancel and rejects as cancelled", async () => {
  const H = {}; const P = stub({ hang: true }); const n = create(H, deps(P)); await n.probe();
  const c = new AbortController(); const run = n.engine.transcribe({}, { signal: c.signal });
  await new Promise(r => setTimeout(r, 10)); c.abort();
  await assert.rejects(run, e => e.name === "AbortError" && /cancelled/.test(e.message));
  assert.ok(P.calls.some(x => x[0] === "cancel"), "the plugin was told to stop");
  const c2 = new AbortController(); c2.abort();
  await assert.rejects(n.engine.transcribe({}, { signal: c2.signal }), e => e.name === "AbortError", "an already cancelled call never reaches the plugin");
  assert.strictEqual(P.calls.filter(x => x[0] === "transcribe").length, 1);
});
test("HS-03 bridge: no plugin, recognition not on the device, or an error: not offered, and transcribe refuses", async () => {
  for (const [P, why] of [[null, "no plugin"], [stub({ answer: { available: true, onDevice: false } }), "server recognition only"], [stub({ answer: { available: false, onDevice: false, reason: "needs Android 13" } }), "unavailable"], [stub({ throws: true }), "plugin error"]]) {
    const H = { TrellisSttEngines: [{ id: "other" }] }; const n = create(H, deps(P)); await n.probe();
    assert.strictEqual(n.engine.available(), false, why); assert.strictEqual(H.TrellisSttEngines.length, 2, "added next to engines already there");
    await assert.rejects(n.engine.transcribe({}, {}), /isn't available/, why);
  }
});
test("HS-04 the built-in runtime's pins agree everywhere", () => {
  const sl = fs.readFileSync(path.join(ROOT, "app", "js", "ai", "stt-local.js"), "utf8");
  const B = require(path.join(ROOT, "scripts", "build-web.js"));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const vs = B.VENDOR.filter(v => v.pkg === "@fugood/node-whisper-wasm");
  assert.deepStrictEqual(vs.map(v => v.file).sort(), ["whisper-node.js", "whisper-node.wasm"]);
  for (const v of vs) {
    assert.strictEqual(v.version, pkg.devDependencies["@fugood/node-whisper-wasm"], "package.json pins the same version");
    assert.ok(v.optional, "a build without it still succeeds");
    assert.ok(sl.includes(`name: "${v.file}", url: "vendor/${v.file}", integrity: "${v.integrity}"`), "stt-local.js BUILTIN has " + v.file + " with the same SHA-384");
    const f = path.join(ROOT, "app", "vendor", v.file);
    if (fs.existsSync(f)) {
      const b = fs.readFileSync(f); assert.strictEqual("sha384-" + crypto.createHash("sha384").update(b).digest("base64"), v.integrity, "app/vendor/" + v.file + " is the pinned file");
      assert.ok(sl.includes(`bytes: ${b.length} }`) || sl.includes(`bytes: ${b.length},`) || sl.includes(`bytes: ${b.length}}`), "BUILTIN's size of " + v.file + " (progress) is right");
    }
  }
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8"));
  const e = lock.packages["node_modules/@fugood/node-whisper-wasm"]; assert.ok(e && e.version === vs[0].version && e.license === "MIT", "package-lock.json: the same version, MIT");
});
test("HS-05 native sources: registered, on-device only, with usage texts", () => {
  const rd = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const setup = rd("mobile/scripts/setup-native.js"), java = rd("mobile/native/android/TrellisSpeechPlugin.java"), swift = rd("mobile/native/ios/App/TrellisSpeechPlugin.swift"), vc = rd("mobile/native/ios/App/TrellisBridgeViewController.swift");
  assert.ok(setup.includes("registerPlugin(TrellisSpeechPlugin.class)") && setup.includes('"TrellisSpeechPlugin.java"') && setup.includes('"TrellisSpeechPlugin.swift"'), "setup-native.js copies and registers both");
  assert.ok(setup.includes("android.permission.RECORD_AUDIO") && setup.includes("NSSpeechRecognitionUsageDescription") && setup.includes("NSMicrophoneUsageDescription"), "permission and usage texts");
  assert.ok(vc.includes("registerPluginInstance(TrellisSpeechPlugin())"), "the iOS bridge registers it");
  assert.ok(/@CapacitorPlugin\(name = "TrellisSpeech"\)/.test(java) && /jsName = "TrellisSpeech"/.test(swift), "both answer to TrellisSpeech, the name stt-native.js uses");
  assert.ok(java.includes("createOnDeviceSpeechRecognizer") && java.includes("EXTRA_PREFER_OFFLINE, true") && java.includes("isOnDeviceRecognitionAvailable"), "Android: on-device recogniser only, offline preferred");
  assert.ok(swift.includes("requiresOnDeviceRecognition = true") && swift.includes("supportsOnDeviceRecognition"), "iOS: on-device recognition required");
  for (const m of ["available", "transcribe", "cancel"]) assert.ok(java.includes("public void " + m + "(PluginCall call)") && swift.includes(`CAPPluginMethod(name: "${m}"`), "both have " + m);
});

(async () => {
  for (const [name, fn] of queue) { try { await fn(); pass++; } catch (e) { fail++; failures.push(`✗ ${name}\n    ${String(e && e.stack || e).split("\n").slice(0, 4).join("\n    ")}`); } }
  failures.forEach(f => console.log(f));
  console.log(`speech-offline.test.js: ${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
