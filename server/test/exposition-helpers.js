"use strict";
/** Helpers for the o-ops tests: parseExposition(text) checks a Prometheus text exposition (format 0.0.4) line by line. */
const assert = require("node:assert/strict");

/** Parse an exposition into {types: {name: type}, help: {name: text}, samples: [{name, labels, value}]}; throws on a bad line. */
function parseExposition(text) {
  const types = {}, help = {}, samples = [];
  assert.ok(text.endsWith("\n"), "ends with a newline");
  for (const line of text.split("\n").slice(0, -1)) {
    let m;
    if ((m = /^# HELP ([a-zA-Z_:][a-zA-Z0-9_:]*) (.*)$/.exec(line))) { help[m[1]] = m[2]; continue; }
    if ((m = /^# TYPE ([a-zA-Z_:][a-zA-Z0-9_:]*) (counter|gauge|histogram|summary|untyped)$/.exec(line))) { assert.ok(!types[m[1]], "one TYPE per metric: " + m[1]); types[m[1]] = m[2]; continue; }
    m = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(\{(.*)\})? (-?[0-9.e+-]+|\+Inf|-Inf|NaN)$/.exec(line);
    assert.ok(m, "a valid sample line: " + line);
    const labels = {};
    if (m[3]) for (const p of m[3].match(/[a-zA-Z_][a-zA-Z0-9_]*="(?:[^"\\]|\\.)*"/g) || []) { const i = p.indexOf("="); labels[p.slice(0, i)] = p.slice(i + 2, -1); }
    samples.push({ name: m[1], labels, value: m[4] === "+Inf" ? Infinity : Number(m[4]) });
  }
  return { types, help, samples };
}

module.exports = { parseExposition };
