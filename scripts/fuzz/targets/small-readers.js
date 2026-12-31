/* Fuzz target "small-readers": short texts from outside that small parsers read: a web page's preview
 * (server/src/link-preview.js), e-mail with HTML (server/src/email-in.js parseRaw), positions (js/projects/places.js), signature
 * headers (lib/transport-sig.js), an Outlook tasks file (js/io/outlook-tasks.js), values typed as durations
 * (lib/objmodel.js). Inputs {kind, text}.
 * Properties: no exception or hang; a preview's image is an http(s) address and its texts are short plain texts; an HTML
 * e-mail with nothing but tags and words gives those words and no tag; a position is on the globe; a read signature header
 * written again reads the same; an import plan is valid.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const { parsePreview } = require("../../../server/src/link-preview.js");
const { parseRaw } = require("../../../server/src/email-in.js");
const Places = require("../../../app/js/projects/places.js");
const Sig = require("../../../app/lib/transport-sig.js");
const Obj = require("../../../app/lib/objmodel.js");
const Out = require("../../../app/js/io/outlook-tasks.js");
const { kindTarget } = require("../lib/kinds.js");
const { assert, plainData, validPlan } = require("../lib/check.js");

const str = v => typeof v === "string", K = "A".repeat(22), S = "B".repeat(86);
module.exports = kindTarget({
  ci: 900,
  kinds: {
    preview: { corpus: ['<html><head><title>A &amp; B</title><meta property="og:title" content="T &#x41;"><meta content="/i.png" property=\'og:image\'><meta name=description content=plain></head>', '<meta property="og:image" content="javascript:alert(1)"><title>x</title>', "<title>&#99999999;</title>"], run(text) {
      const p = parsePreview(text, "https://example.org/a/b"); plainData(p, "a preview"); for (const k of ["title", "description", "siteName"]) if (p[k] != null) assert(str(p[k]) && p[k].length <= 2000, `${k} is a short text`);
      if (p.image) assert(/^https?:\/\//i.test(p.image), "a preview image is a web address: " + p.image.slice(0, 80));
    } },
    mail: { corpus: ["<p>Hello<br>there</p><script>x</script><div>a &amp;lt; b</div>", "<scr<b>ipt>x", "a < b <", "<a href='x>y'>z</a>"], run(text) {
      const r = parseRaw("Subject: s\r\nContent-Type: text/html; charset=utf-8\r\n\r\n" + text); assert(str(r.text) && str(r.subject), "a mail has texts");
      if (!/&/.test(text)) assert(!/<[a-z/!?][^>]*>/i.test(r.text), "no tag is left in the text: " + JSON.stringify(r.text).slice(0, 120));
    } },
    place: { corpus: ["52.37, 4.89", "https://www.google.com/maps/@52.37,4.89,15z", "geo:52.37,4.89;u=35", "N 52° 22' 12\" E 4° 53' 24\"", "999, 999", "https://www.openstreetmap.org/#map=15/52.37/4.89"], run(text) {
      const p = Places.parse(text); if (p) assert(Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180, "a position is on the globe: " + JSON.stringify(p));
    } },
    sig: { corpus: [Sig.fmtSig({ kid: K, t: 1794999600000, nonce: K, sig: S }), Sig.fmtProof({ keyId: "dev-1", t: 1794999600000, nonce: K, bodyHash: "C".repeat(43), sig: S }), "v1"], run(text) {
      for (const [parse, fmt] of [[Sig.parseSig, Sig.fmtSig], [Sig.parseProof, Sig.fmtProof]]) { const o = parse(text); if (o) assert(JSON.stringify(parse(fmt(o))) === JSON.stringify(o), "a header written again reads the same"); } try { Sig.unb64u(text); } catch (e) { if (e.message !== "not base64url") throw e; }
    } },
    duration: { corpus: ["1h 30m", "90", "PT2H", "1:30", "1.5h", "2d"], run(text) { const m = Obj.parseDuration(text); if (m != null) { assert(Number.isFinite(m) && m >= 0, "a duration is a number of minutes: " + m); Obj.fmtDuration(m); Obj.isoDuration(m); } Obj.mentions(text); Obj.links(text); } },
    outlook: { corpus: ['"Subject","Start Date","Due Date","Status","Priority","Notes","Categories"\r\n"Call","1/2/2026","1/3/2026","Not Started","High","a ""b""","x;y"', "Subject,Due Date\nA,31.12.2026"], run(text) { const p = Out.outlookTasksCSV(text, {}); if (p && !p.error) validPlan(p); } },
  },
});
