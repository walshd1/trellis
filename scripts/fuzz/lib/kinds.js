/* A fuzz target made of several small text readers (formula, citations, search-query, cli, slip-box, canvas, small-readers;
 * docs/testing-fuzz.md "Targets"): kindTarget({ci, kinds: {name: {corpus: [text], run(text)}}, make?}) → a target whose inputs
 * are {kind, text}. An input is a corpus text mutated for its own kind, now and then given to another kind; make(rng) may
 * build a whole input (a generated case with its expected answer) for a third of the runs.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
/** Build the target. @param {{ci: number, kinds: Record<string, {corpus: string[], run: (text: string, input: any) => void}>, make?: (rng: any) => any}} o */
function kindTarget(o) {
  const names = Object.keys(o.kinds), all = names.flatMap(kind => o.kinds[kind].corpus.map(text => ({ kind, text })));
  return {
    ci: o.ci,
    allowed: () => false, // each run() names the refusals its reader documents; anything else is a bug
    corpus: () => all,
    generate(rng, c, M, iter) {
      if (iter < c.length) return c[iter];
      if (o.make && rng.chance(0.33)) return o.make(rng);
      const kind = rng.pick(names.filter(n => o.kinds[n].corpus.length)), own = o.kinds[kind].corpus, base = rng.chance(0.9) ? rng.pick(own) : rng.pick(c).text;
      return { kind, text: M.mutateText(rng, base, own) };
    },
    run(x) {
      if (!x || typeof x.text !== "string" || !Object.hasOwn(o.kinds, x.kind)) return;
      return o.kinds[x.kind].run(x.text, x);
    },
  };
}
module.exports = { kindTarget };
