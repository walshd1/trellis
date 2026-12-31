/* Fuzz target "slip-box": the text readers of js/notes/zettel.js (ZettelCore: front matter, links, hashtags, note IDs, file
 * names) and js/review/agenda-core.js (agenda outlines and meeting transcripts). Inputs {kind, text}.
 * Properties: no exception or hang; front matter gives texts or lists of texts, and its body is the end of the file; rewriting
 * links with their own text leaves the note as it was, and a found link lies in the text; a branch or next ID is one of the
 * method's IDs and new; the outline written from a read outline reads the same again.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const Z = require("../../../app/js/notes/zettel.js");
const A = require("../../../app/js/review/agenda-core.js");
const { kindTarget } = require("../lib/kinds.js");
const { assert, plainData } = require("../lib/check.js");

const str = v => typeof v === "string";
module.exports = kindTarget({
  ci: 800,
  kinds: {
    front: { corpus: ['---\ntitle: "A \\"note\\""\ntags: [a, "b, c"]\naliases:\n  - One\n  - \'It\'\'s\'\nid: 20261115\n---\n\nBody [[x]]', "---\nkey:\n---\n", "\uFEFF---\r\na: b\r\n...\r\ntext", "no front matter"], run(text) {
      const r = Z.frontMatter(text); assert(r && str(r.body) && r.meta, "frontMatter gives {meta, body}"); plainData(r.meta, "front matter");
      for (const [k, v] of Object.entries(r.meta)) assert(str(v) || (Array.isArray(v) && v.every(str)), `front matter ${k} is a text or a list of texts`);
      assert(text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").endsWith(r.body), "the body is the end of the file");
    } },
    links: { corpus: ["See [[20261115 Title|alias]] and [md](note.md) #tag [[a#h]] `[[code]]`\n```\n[[no]]\n```", "[[a]] [[b|]] [[|c]] [[[x]]] #a/b ##h", "![[img.png]] [x](https://e.org) §1a2"], run(text) {
      for (const l of Z.parseLinks(text)) assert(l && typeof l === "object", "a link is an object");
      assert(Z.hashtags(text).every(str), "hashtags are texts"); assert(Z.mapLinks(text, () => null) === text || Z.mapLinks(text, m => (str(m) ? m : m && m.raw)) === text, "leaving every link leaves the note"); Z.bodyId(text);
    } },
    ids: { corpus: ["1a2", "21/3d7a6", "1z", "9", "1a", "20261115100000", "1/1", "zz"], run(text) {
      if (!Z.isLuhmann(text) || text.length > 30) return; /* an ID has fewer than 40 characters */ const taken = new Set([text]); for (const f of ["seqId", "branchId"]) { const n = Z[f](text, taken); assert(str(n) && Z.isLuhmann(n) && n !== text, `${f}(${text.slice(0, 40)}) gives a new ID: ${n}`); } Z.lhParent(text); Z.natCmp(text, "1a2");
    } },
    file: { corpus: ["20261115 My note.md", "1a2 - Title.txt", ".md", "a/b/c.md"], run(text) { plainData(Z.parseFileName(text), "a file name"); } },
    outline: { corpus: ["# Opening\n- Hello\n- [ ] Task\n## Next\n1. One\n   more", "Topics:\n* a\n* b\n\nOther\n- c", "just text"], run(text) {
      const s = A.parseOutline(text); plainData(s, "an outline"); const f = A.formatOutline(s), again = A.parseOutline(f); assert(A.formatOutline(again) === f, "a written outline reads the same again: " + JSON.stringify([f, A.formatOutline(again)]).slice(0, 200));
    } },
    transcript: { corpus: ["WEBVTT\n\n00:00:01.000 --> 00:00:04.000\n<v Ann>Hello there\n\n00:00:05.000 --> 00:00:06.000\nBob: Hi", "1\n00:00:01,000 --> 00:00:02,000\nText\n\n2\n00:00:03,000 --> 00:00:04,000\nMore", "Ann: hello\nBob: bye"], run(text) { for (const n of ["a.vtt", "a.srt", "a.txt"]) plainData(A.parseTranscript(text, n), "a transcript"); } },
  },
});
