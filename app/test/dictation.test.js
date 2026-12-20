/* js/ai/dictation.js: where dictation recognises speech (research suggestion 20): on-device recognition by the browser
   (SpeechRecognition processLocally), the in-app speech model, or the vendor's speech service; encrypted spaces stay local.
   The script runs in a sandbox with stubbed recognisers, microphone and settings. Run: node app/test/dictation.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "js", "ai", "dictation.js"), "utf8");
const tick = () => new Promise(r => setTimeout(r, 0));
let n = 0; const tests = [];
const ok = (name, fn) => tests.push([name, fn]);

/** A stubbed SpeechRecognition. local: undefined (no on-device API), or the answer available() gives; install: its result. */
function fakeSR(o = {}) {
  const made = [], asked = [], installs = [];
  class SR {
    constructor() { made.push(this); }
    start() { this.started = true; setTimeout(() => { this.onstart && this.onstart(); const r = [Object.assign([{ transcript: "buy milk" }], { isFinal: true })]; this.onresult && this.onresult({ resultIndex: 0, results: r }); }, 0); }
    stop() { setTimeout(() => this.onend && this.onend(), 0); }
  }
  if (o.local !== undefined) {
    SR.prototype.processLocally = false;
    SR.available = opts => { asked.push(opts); return Promise.resolve(typeof o.local === "function" ? o.local() : o.local); };
    SR.install = opts => { installs.push(opts); return Promise.resolve(o.install !== false); };
  }
  return { SR, made, asked, installs };
}
/** Load dictation.js in a sandbox. o: {SR, prefs, e2e, stt (text or Error), mic: "ok" | "denied"}. */
function load(o = {}) {
  const prefs = Object.assign({}, o.prefs || {}); const toasts = [], actions = [], appended = [], states = [];
  const DICT = { ns: null, state: "idle", target: null, hidden: false, partial: "" };
  const recs = [];
  class MediaRecorder { constructor(stream) { this.stream = stream; this.state = "inactive"; this.mimeType = "audio/webm"; recs.push(this); } start() { this.state = "recording"; } stop() { this.state = "inactive"; this.ondataavailable && this.ondataavailable({ data: { size: 3 } }); this.onstop && this.onstop(); } }
  const box = {
    window: {}, navigator: { language: "en-GB", mediaDevices: { getUserMedia: () => (o.mic === "denied" ? Promise.reject({ name: "NotAllowedError" }) : Promise.resolve({ getTracks: () => [{ stop() {} }] })) } },
    MediaRecorder, Blob: class { constructor(parts, opt) { this.parts = parts; this.type = opt && opt.type; } },
    LXP: p => (k, fb) => fb, W5U: {}, DICT, AFTER: [], S: { settings: {} }, ACT: {},
    lpGet: (k, d) => (k in prefs ? prefs[k] : d), lpSet: (k, v) => { prefs[k] = v; },
    toast: m => toasts.push(m), toastActions: (m, a) => { toasts.push(m); actions.push(a); },
    pxDictLive() {}, pxDictButtons() {}, pxDictInject() {}, pxDictAppend: t => appended.push(t), $: () => null,
    TrellisSpaces: { get: id => (id === "sp1" ? { id, e2e: !!o.e2e } : null) }, OrgWs: { active: () => "sp1" },
    LinkTitles: { stt: blob => (o.stt instanceof Error ? Promise.reject(o.stt) : Promise.resolve(o.stt == null ? "spoken offline" : o.stt)) },
    console, setTimeout, Promise,
  };
  if (o.SR) box.window.SpeechRecognition = o.SR;
  vm.createContext(box); vm.runInContext(SRC, box);
  if (DICT.ns) DICT.ns.onState(e => { DICT.state = e.state; states.push(e); });
  return { box, DICT, prefs, toasts, actions, appended, states, recs };
}
const dictate = async (env, target = "qa") => { env.DICT.target = target; let err = null; await env.DICT.ns.start().catch(e => { err = JSON.parse(JSON.stringify(e)); }); await tick(); await tick(); return err; };

ok("DI-07 a space that cannot be looked up counts as encrypted: no silent fall back to the vendor's service", async () => {
  const f = fakeSR(); const env = load({ SR: f.SR }); env.box.TrellisSpaces.get = () => { throw new Error("spaces not ready"); }; await tick();
  const err = await dictate(env);
  assert.ok(err, "refused"); assert.strictEqual(f.made.length, 0, "no recogniser was started"); assert.strictEqual(env.DICT.ns.mode(), "blocked");
});
ok("DI-01 on-device recognition when the browser has it for the language: processLocally on, labelled as the browser's on-device recogniser", async () => {
  const f = fakeSR({ local: "available" }); const env = load({ SR: f.SR }); await tick();
  assert.strictEqual(f.asked.length, 0, "not asked at set-up (some Chromium builds crash the page when asked)"); assert.strictEqual(env.DICT.ns.mode(), "", "not known yet");
  assert.strictEqual(await dictate(env), null);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(f.asked[0])), { langs: ["en-GB"], processLocally: true }, "SpeechRecognition.available({langs, processLocally}), asked from the press");
  assert.strictEqual(env.DICT.ns.mode(), "device"); assert.match(env.DICT.ns.label(), /on-device recognition by the browser/);
  assert.strictEqual(f.made.length, 1); assert.strictEqual(f.made[0].processLocally, true, "the recogniser runs on this device");
  assert.deepStrictEqual(env.appended, [" buy milk"]);
  assert.strictEqual(env.states[0].mode, "device");
});

ok("DI-02 no processLocally (an older browser): the vendor's speech service, labelled so, as before", async () => {
  const f = fakeSR(); const env = load({ SR: f.SR }); await tick();
  assert.strictEqual(env.DICT.ns.mode(), "service"); assert.match(env.DICT.ns.label(), /speech service \(audio is sent to it\)/);
  await dictate(env); assert.strictEqual(f.made[0].processLocally, undefined, "processLocally not set"); assert.deepStrictEqual(env.appended, [" buy milk"]);
});

ok("DI-03 a downloadable language pack is installed from the click (for next time); this dictation uses the service, the next one the device", async () => {
  let state = "downloadable"; const f = fakeSR({ local: () => state }); const env = load({ SR: f.SR }); await tick();
  await dictate(env); state = "available";
  assert.strictEqual(f.installs.length, 1); assert.deepStrictEqual(JSON.parse(JSON.stringify(f.installs[0])), { langs: ["en-GB"], processLocally: true });
  assert.ok(f.made[0].processLocally !== true, "this one: not yet local");
  assert.ok(env.toasts.some(t => /language pack/.test(t)) && env.toasts.some(t => /can now run on this device/.test(t)));
  await env.DICT.ns.stop(); await tick(); assert.strictEqual(env.DICT.state, "idle");
  assert.strictEqual(env.DICT.ns.mode(), "device"); await dictate(env); assert.strictEqual(f.made[1].processLocally, true);
});

ok("DI-04 end-to-end encrypted space: never the vendor's service unless allowed; on-device or the in-app model instead", async () => {
  // nothing local: refused with a notice that offers to allow the service
  let f = fakeSR(); let env = load({ SR: f.SR, e2e: true }); await tick();
  assert.strictEqual(env.DICT.ns.mode(), "blocked");
  const err = await dictate(env); assert.deepStrictEqual(err, { code: "e2e_local" }); assert.strictEqual(f.made.length, 0, "no recogniser started");
  assert.match(env.toasts[0], /end-to-end encrypted/);
  let again = null; env.box.ACT["px-dict"] = (el, e, c) => { again = c.v; };
  env.actions[0][0].fn(); assert.strictEqual(env.prefs.dictServiceE2e, true, "allowed on this device"); assert.strictEqual(again, "qa", "and dictation starts again");
  assert.strictEqual(env.DICT.ns.mode(), "service");
  // on-device recognition available: used
  f = fakeSR({ local: "available" }); env = load({ SR: f.SR, e2e: true }); await tick(); assert.strictEqual(await dictate(env), null); assert.strictEqual(f.made[0].processLocally, true); assert.strictEqual(env.states[0].mode, "device");
  // the in-app model downloaded: used instead of the service
  f = fakeSR(); env = load({ SR: f.SR, e2e: true, prefs: { sttLocalReady: "tiny" } }); await tick(); assert.strictEqual(env.DICT.ns.mode(), "app");
  // outside an encrypted space the same browser uses the service
  env = load({ SR: fakeSR().SR, prefs: { sttLocalReady: "tiny" } }); await tick(); assert.strictEqual(env.DICT.ns.mode(), "service");
});

ok("DI-05 the in-app model: records, transcribes on this device (LinkTitles.stt) and appends the text; chosen first when Voice capture is set to this device", async () => {
  const f = fakeSR({ local: "available" }); const env = load({ SR: f.SR, prefs: { sttProvider: "local", sttLocalReady: "tiny" }, stt: "call the bank" }); await tick();
  assert.strictEqual(env.DICT.ns.mode(), "app"); assert.match(env.DICT.ns.label(), /in-app speech model/);
  assert.strictEqual(await dictate(env), null); assert.strictEqual(env.recs.length, 1); assert.strictEqual(env.recs[0].state, "recording"); assert.strictEqual(env.DICT.state, "listening");
  assert.strictEqual(f.made.length, 0, "no Web Speech recogniser");
  await env.DICT.ns.stop(); await tick(); await tick();
  assert.deepStrictEqual(env.appended, [" call the bank"]); assert.strictEqual(env.DICT.state, "idle");
  // a failed transcription ends with the failure reason; a refused microphone with not_granted
  const e2 = load({ prefs: { sttProvider: "local", sttLocalReady: "tiny" }, stt: new Error("x") }); await dictate(e2); await e2.DICT.ns.stop(); await tick(); await tick();
  assert.strictEqual(e2.states[e2.states.length - 1].reason, "upstream_error");
  const e3 = load({ prefs: { sttLocalReady: "tiny" }, mic: "denied" }); assert.deepStrictEqual(await dictate(e3), { code: "not_granted" });
});

ok("DI-06 set-up: no SpeechRecognition and no in-app model: no engine (no button); the in-app model alone is enough", async () => {
  assert.strictEqual(load({}).DICT.ns, null);
  const env = load({ prefs: { sttLocalReady: "tiny" } }); assert.ok(env.DICT.ns, "an engine"); assert.strictEqual(env.DICT.ns.mode(), "app");
  const f2 = fakeSR({ local: () => { throw new Error("broken"); } }), env2 = load({ SR: f2.SR }); await tick(); await dictate(env2);
  assert.notStrictEqual(f2.made[0].processLocally, true); assert.strictEqual(env2.DICT.ns.mode(), "service", "a throwing available() counts as unavailable");
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log("  ok - " + name); }
  console.log(`dictation.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
