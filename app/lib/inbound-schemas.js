// @ts-check
/* The inbound boundary's heavier named shapes (lib/inbound.js; docs/SECURITY-MODEL.md "Client inbound boundary"). Not
 * start-up code: TrellisInbound.load() fetches this file once (lzSrc) before the first AI provider answer is checked,
 * and a failed load fails closed (the caller refuses the data). Node: require() registers the same
 * shapes. Every shape is an allow-list: provider replies keep only the fields the app reads (extra: "drop").
 *
 * Shapes: ai.openai, ai.anthropic, ai.gemini (chat answers), ai.image (image generation: https URLs or base64 only),
 * ai.transcript (speech to text), ai.models (model lists). Imports, sync snapshots and integration answers carry their
 * shapes next to the code that reads them (js/io/importers.js BACKUP_IN, js/sync/sync.js SNAPSHOT_IN, js/integrations/
 * sources.js answerJSON). Tests: app/test/inbound.test.js. */
"use strict";
(() => {
  // @ts-ignore: a page global (lib/inbound.js loads first), required in Node
  const IN = typeof TrellisInbound === "object" && TrellisInbound ? TrellisInbound : require("./inbound.js");
  const REPLY = { type: "text", max: 4194304, multiline: true };
  const opt = (/** @type {any} */ s) => Object.assign({}, typeof s === "string" ? { type: s } : s, { optional: true });
  const errShape = opt({ type: "oneOf", of: [{ type: "text", max: 4096, multiline: true }, { type: "object", keys: { message: opt({ type: "text", max: 4096, multiline: true }), type: opt({ type: "text", max: 128 }), code: opt({ type: "oneOf", of: ["text", "integer"] }) }, extra: "drop" }], nullable: true });

  /* ---------- AI providers (js/ai/ai-writer.js, js/platform/platform.js aiText) ---------- */
  IN.define("ai.openai", { type: "object", extra: "drop", keys: {
    choices: opt({ type: "array", max: 64, items: { type: "object", extra: "drop", keys: { message: opt({ type: "object", extra: "drop", keys: { content: opt({ type: "oneOf", of: [REPLY], nullable: true }), refusal: opt({ type: "text", max: 65536, multiline: true, nullable: true }) } }) } } }),
    error: errShape } });
  IN.define("ai.anthropic", { type: "object", extra: "drop", keys: {
    content: opt({ type: "array", max: 256, items: { type: "object", extra: "drop", keys: { type: { type: "text", max: 64 }, text: opt(REPLY) } } }),
    stop_reason: opt({ type: "text", max: 64, nullable: true }), error: errShape } });
  IN.define("ai.gemini", { type: "object", extra: "drop", keys: {
    candidates: opt({ type: "array", max: 64, items: { type: "object", extra: "drop", keys: { content: opt({ type: "object", extra: "drop", keys: { parts: opt({ type: "array", max: 256, items: { type: "object", extra: "drop", keys: { text: opt(REPLY), thought: opt("boolean") } } }) } }) } } }),
    promptFeedback: opt({ type: "object", extra: "drop", keys: { blockReason: opt({ type: "text", max: 128 }) } }), error: errShape } });
  const MODEL = { type: "object", extra: "drop", keys: { id: opt({ type: "text", max: 256 }), name: opt({ type: "text", max: 256 }), supportedGenerationMethods: opt({ type: "array", max: 64, items: { type: "text", max: 128 } }) } };
  IN.define("ai.image", { type: "object", extra: "drop", keys: { data: opt({ type: "array", max: 16, items: { type: "object", extra: "drop", keys: { b64_json: opt({ type: "text", max: 64 * 1048576, pattern: /^[A-Za-z0-9+/=\s]*$/, multiline: true }), url: opt({ type: "url", schemes: ["https:"] }) } } }), error: errShape } });
  IN.define("ai.transcript", { type: "object", extra: "drop", keys: { text: opt({ type: "text", max: 1048576, multiline: true }), error: errShape } });
  const MODEL_ITEM = { type: "oneOf", of: [MODEL, { type: "text", max: 256 }] }; // some OpenAI-compatible servers list bare ids
  IN.define("ai.models", { type: "object", extra: "drop", keys: { data: opt({ type: "array", max: 5000, items: MODEL_ITEM }), models: opt({ type: "array", max: 5000, items: MODEL_ITEM }), error: errShape } });

  IN.define("__schemas", { type: "literal", value: true });
})();
