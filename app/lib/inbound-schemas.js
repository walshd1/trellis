// Generated from app/src/lib/inbound-schemas.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
(() => {
const IN = typeof TrellisInbound !== "undefined" ? TrellisInbound : typeof require === "function" ? require("./inbound.js") : undefined;
const REPLY = { type: "text", max: 4194304, multiline: true };
const opt = ( s) => Object.assign({}, typeof s === "string" ? { type: s } : s, { optional: true });
const errShape = opt({ type: "oneOf", of: [{ type: "text", max: 4096, multiline: true }, { type: "object", keys: { message: opt({ type: "text", max: 4096, multiline: true }), type: opt({ type: "text", max: 128 }), code: opt({ type: "oneOf", of: ["text", "integer"] }) }, extra: "drop" }], nullable: true });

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
const MODEL_ITEM = { type: "oneOf", of: [MODEL, { type: "text", max: 256 }] };
IN.define("ai.models", { type: "object", extra: "drop", keys: { data: opt({ type: "array", max: 5000, items: MODEL_ITEM }), models: opt({ type: "array", max: 5000, items: MODEL_ITEM }), error: errShape } });

IN.define("__schemas", { type: "literal", value: true });
})();
