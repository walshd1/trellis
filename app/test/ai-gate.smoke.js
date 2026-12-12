/* The AI gate (js/core/core.js aiGate: no model call in the sample-data sandbox or while the app is locked; secrets
 * redacted) sits inside every function that sends something to a model, so no caller can skip it. Against a local fake
 * OpenAI-compatible endpoint (https://fake-ai.test, answered by the test's route): no real key, no outside host.
 *   AIG-01 the model sampler (CAP.sample, used directly by js/ai/copilot.js, js/ai/speech-and-suggestions.js and others):
 *          refused in the sandbox and while locked (the installed sampler is never called); secrets redacted from json,
 *          text and direct calls; CAP.raw is what was installed
 *   AIG-02 AFA.generateImage and AFA.transcribe: nothing is sent in the sandbox or while locked; the image prompt is redacted
 *   AIG-03 "Transcribe" on an attachment fetches only this page's own files (data:, blob: or the same origin)
 * Static rule: test/ai-gate.test.js. Run: NODE_PATH=$(npm root -g) node app/test/ai-gate.smoke.js */
"use strict";
const { browserType } = require("./browser-lib.js");
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const KEY = "sk-ant-" + "a".repeat(30); // a key shape the redaction knows
let n = 0; const fails = []; let browser;

const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const reqs = [];
  try {
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => {
      const u = new URL(r.request().url()); if (u.hostname !== "fake-ai.test") { if (u.hostname === "elsewhere.test") reqs.push("other " + u.hostname); return r.abort(); }
      reqs.push(u.pathname + " " + (r.request().postDataBuffer() || Buffer.alloc(0)).toString("latin1"));
      if (/\/images\/generations$/.test(u.pathname)) return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: [{ b64_json: "AAAA" }] }) });
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ text: "heard" }) });
    });
    await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    await p.evaluate(() => Lazy.load("ai"));
    const ev = (f, a) => p.evaluate(f, a);
    await fn({ p, ev, ok, reqs });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (process.env.DEBUG ? e.stack : e.message)); }
  finally { await ctx.close(); }
};
/** Run fn (a page function returning a promise) with the sandbox flag or the lock attribute on; → "off" or "sent". */
const refused = `async (fn, how) => {
  if (how === "sandbox") Sandbox.active = true; else document.documentElement.setAttribute("data-lk", "");
  try { await fn(); return "sent"; } catch (e) { return e && e.code === "off" ? "off" : "other " + (e && e.message); }
  finally { Sandbox.active = false; document.documentElement.removeAttribute("data-lk"); }
}`;

(async () => {
  browser = await browserType.launch();

  await T("AIG-01", async ({ ev, ok }) => {
    const r = await ev(([KEY, refused]) => {
      const R = (0, eval)("(" + refused + ")"); const seen = [];
      const raw = Object.assign(async x => { seen.push("call " + JSON.stringify(x)); return "ok"; }, { json: async x => { seen.push("json " + x); return {}; }, text: async x => { seen.push("text " + x); return ""; }, _trellisByo: true });
      const was = CAP.raw; CAP.sample = raw;
      return (async () => {
        const out = { raw: CAP.raw === raw, flag: CAP.sample._trellisByo === true };
        out.sandbox = [await R(() => CAP.sample.json("x"), "sandbox"), await R(() => CAP.sample.text("x"), "sandbox"), await R(() => CAP.sample("x"), "sandbox")];
        out.locked = [await R(() => CAP.sample.json("x"), "lock"), await R(() => CAP.sample("x"), "lock")];
        out.before = seen.length;
        await CAP.sample.json("key " + KEY); await CAP.sample.text("key " + KEY); await CAP.sample([{ role: "user", content: "key " + KEY }]);
        out.seen = seen.join(" | ");
        CAP.sample = was; return out;
      })();
    }, [KEY, refused]);
    ok(r.raw && r.flag, "CAP.raw is the installed sampler; its markers are kept");
    ok(r.sandbox.join() === "off,off,off" && r.locked.join() === "off,off" && r.before === 0, "refused in the sandbox and while locked, the sampler not called: " + JSON.stringify(r));
    ok(!r.seen.includes(KEY) && (r.seen.match(/\[redacted\]/g) || []).length === 3, "secrets redacted from json, text and direct calls: " + r.seen);
  });

  await T("AIG-02", async ({ ev, ok, reqs }) => {
    await ev(async () => { AFA.setCfg({ enabled: true, provider: "openai", baseUrl: "https://fake-ai.test/v1", model: "gpt-test", images: true, imageModel: "img-test" }); await AFA.keyStore.set("sk-gate-test-123456"); });
    const r = await ev(async refused => {
      const R = (0, eval)("(" + refused + ")"); const blob = new Blob(["x"], { type: "audio/webm" });
      return [await R(() => AFA.generateImage("a cat"), "sandbox"), await R(() => AFA.generateImage("a cat"), "lock"), await R(() => AFA.transcribe(blob, "a.webm"), "sandbox"), await R(() => AFA.transcribe(blob, "a.webm"), "lock")];
    }, refused);
    ok(r.join() === "off,off,off,off" && reqs.length === 0, "nothing sent in the sandbox or while locked: " + r + " " + reqs.join());
    await ev(KEY => AFA.generateImage("a cat " + KEY), KEY);
    ok(reqs.length === 1 && /images\/generations/.test(reqs[0]) && !reqs[0].includes(KEY) && /\[redacted\]/.test(reqs[0]), "the image prompt is redacted: " + reqs[0]);
  });

  await T("AIG-03", async ({ ev, ok, reqs }) => {
    await ev(() => lpSet("sttEngine", "")); // the provider, not the on-device engine
    await ev(async () => { AFA.setCfg({ enabled: true, provider: "openai", baseUrl: "https://fake-ai.test/v1", model: "gpt-test" }); await AFA.keyStore.set("sk-gate-test-123456"); });
    const r = await ev(async () => {
      const t = createTask({ title: "Rec", status: "next", attachments: [{ id: "a1", name: "far.webm", type: "audio/webm", url: "https://elsewhere.test/rec.webm" }, { id: "a2", name: "here.webm", type: "audio/webm", data: "data:audio/webm;base64,AAAA" }] });
      S.openId = t.id; window.attSrc = a => a.url || a.data;
      const el = document.createElement("button");
      await ACT["afa-stt"](el, null, { v: "a1" }); const far = (AFA.test.transcripts || {})[t.id] || "";
      await ACT["afa-stt"](el, null, { v: "a2" });
      return { far };
    });
    ok(!reqs.some(x => /elsewhere/.test(x)), "another origin's address is not fetched: " + reqs.join());
    ok(reqs.some(x => /audio\/transcriptions/.test(x)), "a data: attachment is transcribed");
  });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
})();
