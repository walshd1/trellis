/* A fuzz target over several text formats that share one property (docs/testing-fuzz.md "Targets"): each input is
 * {fmt, text}; the generator picks a corpus file, sometimes hands it to another format's reader, and mutates it as text or,
 * when it is JSON, as a value (then serialises it again).
 *   formatTarget({formats: {fmt: text → result}, corpus: [{fmt, text}], check(result, input), ci?, allowed?}) → target
 *   NOW                          the fixed "now" importers get, so runs are reproducible
 * Node only (scripts/fuzz). Tests: app/test/fuzz.test.js. */
"use strict";
const { validPlan } = require("./check.js");

const NOW = new Date(2026, 10, 15, 10, 0);

/** Build the target. */
function formatTarget(o) {
  const names = Object.keys(o.formats);
  const texts = o.corpus.map(c => c.text);
  return {
    ci: o.ci || 300,
    allowed: o.allowed,
    corpus: () => o.corpus,
    generate(rng, corpus, M, iter) {
      if (iter < corpus.length) return corpus[iter];
      const base = corpus[rng.int(corpus.length)];
      const fmt = rng.chance(0.15) ? rng.pick(names) : base.fmt;
      let text = base.text, json;
      if (/^\s*[[{]/.test(text) && rng.chance(0.6)) { try { json = JSON.parse(text); } catch (e) { json = undefined; } }
      if (json !== undefined) text = JSON.stringify(M.mutateValue(rng, json, texts));
      if (json === undefined || rng.chance(0.2)) text = M.mutateText(rng, text, texts);
      return { fmt, text };
    },
    run(input) {
      const fn = o.formats[input.fmt];
      if (!fn) return;
      const r = fn(input.text);
      if (r && typeof r.then === "function") return r.then(v => (o.check || (x => validPlan(x)))(v, input));
      (o.check || (x => validPlan(x)))(r, input);
    },
  };
}

module.exports = { formatTarget, NOW };
