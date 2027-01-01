/* Trellis platform glue, part 3 of 4, bring-your-own AI key: send prompts to the user's own Anthropic, Gemini or
   OpenAI-compatible provider with the key from the secret store, check each answer at the inbound boundary, and turn
   TRELLIS_AI on or off to match the settings. Apps only, off by default.
   Loaded only in builds made by scripts/build-web.js, after js/platform/platform-pure.js and before platform.js, which
   calls TrellisPlatformAi(ctx) once with its runtime (window, settings, HTTP, secrets, environment).
   Globals it adds: TrellisPlatformAi; at run time TRELLIS_AI (when the user turns on their own AI key).
   Tests: test/wave10-ai.smoke.js, test/redteam-client.smoke.js. */
"use strict";
/** @param {{ W: any, cfg: () => any, saveCfg: () => void, http: (url: string, o?: object) => Promise<any>,
 * secrets: any, env: () => any, has: (name: string) => boolean, hasS: () => boolean, SJ: any, IN: any, pure: any }} ctx
 * platform.js's runtime, the safe JSON parser, the inbound checks and the pure helpers */
function TrellisPlatformAi(ctx) {
  const { W, http, secrets, env, has, hasS, IN } = ctx, { checkUrl, extractJSON } = ctx.pure;
  /* =====================================================================
     Bring-your-own AI key (apps only; off by default)
     ===================================================================== */
  const AI_DEFAULTS = { openai: { baseUrl: "https://api.openai.com/v1", model: "" }, anthropic: { baseUrl: "https://api.anthropic.com", model: "claude-opus-5-5" }, gemini: { baseUrl: "https://generativelanguage.googleapis.com", model: "" } };
  /** A provider's answer checked against its inbound shape (lib/inbound-schemas.js; only the fields read here survive);
   * throws when it is not JSON or does not match. */
  async function aiReply(shape, r) {
    await IN.load();
    const v = IN.json(shape, r.text || "{}", IN.spec(shape), { maxBytes: 4194304, maxDepth: 64 });
    if (v === undefined) throw new Error(`The AI provider's answer was refused: it isn't the reply Trellis expects (HTTP ${r.status}).`);
    return v;
  }
  /** Send a prompt to the user's own AI provider (Anthropic messages, Gemini generateContent, or an OpenAI-compatible
   * chat/completions endpoint) with the key from the secret store; resolves to the reply text. Throws when AI is off,
   * the model or URL is missing or not allowed, or the request fails. */
  async function aiText(prompt, o = {}) {
    const a = ctx.cfg().ai; if (!a.enabled) throw new Error("Turn on your AI provider in Settings first.");
    const key = await secrets.use("ai-key", ({ anthropic: "x-api-key", gemini: "x-goog-api-key" })[a.provider] || "bearer"); const def = AI_DEFAULTS[a.provider] || AI_DEFAULTS.openai;
    const base = (a.baseUrl || def.baseUrl).replace(/(?<!\/)\/+$/, ""); const model = a.model || def.model;
    if (!model) throw new Error("Enter a model name in Settings → AI.");
    const bad = checkUrl(base); if (bad) throw new Error(bad);
    const system = o.system || "Reply with only the requested output.";
    let r, j;
    if (a.provider === "anthropic") {
      r = await http(`${base}/v1/messages`, { method: "POST", secret: key.secret, headers: { "content-type": "application/json", ...key.headers, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }, body: JSON.stringify({ model, max_tokens: o.maxTokens || 16000, system, messages: [{ role: "user", content: prompt }] }) });
      j = await aiReply("ai.anthropic", r); if (r.status !== 200) throw new Error((j.error && j.error.message) || `AI request failed (HTTP ${r.status}).`);
      if (j.stop_reason === "refusal") throw new Error("The model declined this request.");
      return (j.content || []).filter(b => b.type === "text").map(b => b.text).join("");
    }
    if (a.provider === "gemini") {
      r = await http(`${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: "POST", secret: key.secret, headers: { "content-type": "application/json", ...key.headers }, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: prompt }] }] }) });
      j = await aiReply("ai.gemini", r); if (r.status !== 200) throw new Error((j.error && j.error.message) || `AI request failed (HTTP ${r.status}).`);
      return ((((j.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || "").join("");
    }
    r = await http(`${base}/chat/completions`, { method: "POST", secret: key.secret, headers: { "content-type": "application/json", ...key.headers }, body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: prompt }] }) });
    j = await aiReply("ai.openai", r); if (r.status !== 200) throw new Error((j.error && (j.error.message || j.error)) || `AI request failed (HTTP ${r.status}).`);
    return (((j.choices || [])[0] || {}).message || {}).content || "";
  }
  const aiAdapter = { _trellisByo: true, json: async (prompt, o = {}) => extractJSON(await aiText(prompt, Object.assign({ system: "Reply with only valid JSON, no prose and no code fences." }, o))), text: aiText };
  /** Turn the bring-your-own AI adapter on or off (TRELLIS_AI and CAP.sample) to match the settings in the apps, and
   * redraw. */
  function applyAI() {
    if (typeof CAP === "undefined") return;
    const on = ctx.cfg().ai.enabled && env().app;
    if (on) { W.TRELLIS_AI = aiAdapter; if (!CAP.raw) CAP.sample = aiAdapter; }
    else { if (W.TRELLIS_AI === aiAdapter) delete W.TRELLIS_AI; if (CAP.raw === aiAdapter) CAP.sample = null; }
    if (typeof invalidateHeader === "function") invalidateHeader();
    if (has("scheduleRender") && hasS() && S.ready) scheduleRender();
  }

  return { AI_DEFAULTS, aiAdapter, applyAI };
}
if (typeof module === "object" && module.exports) module.exports = TrellisPlatformAi;
