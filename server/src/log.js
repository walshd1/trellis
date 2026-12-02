"use strict";
/** Structured JSON logs on stdout. Never pass tokens, secrets or snapshot bodies here. */
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };

function createLogger(level = "info", sink = line => process.stdout.write(line + "\n")) {
  const min = LEVELS[level] ?? LEVELS.info;
  const emit = (lvl, msg, fields) => {
    if ((LEVELS[lvl] ?? 0) < min) return;
    sink(JSON.stringify(Object.assign({ t: new Date().toISOString(), level: lvl, msg }, fields || {})));
  };
  return {
    debug: (m, f) => emit("debug", m, f), info: (m, f) => emit("info", m, f),
    warn: (m, f) => emit("warn", m, f), error: (m, f) => emit("error", m, f),
  };
}

/** Redact path secrets (/mcp/<s>, /broker/<s>, /calendar/<s>.ics, /v1/email-in/<s>, /slack/in/<s>, /hooks/in/<s>,
    /push/action/<s>) before logging a URL. */
function redactPath(p) {
  return String(p || "").split("?")[0]
    .replace(/^\/(mcp|broker)\/[^/]+/, "/$1/<secret>")
    .replace(/^\/v1\/email-in\/[^/]+/, "/v1/email-in/<secret>")
    .replace(/^\/(slack\/in|hooks\/in|push\/action)\/[^/]+/, "/$1/<secret>") // Slack capture, incoming webhooks, push actions (e-sec ESEC-06)
    .replace(/^\/calendar\/[^/]+$/, "/calendar/<secret>.ics");
}

module.exports = { createLogger, redactPath };
