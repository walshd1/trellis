#!/usr/bin/env node
// Copies the pure Trellis modules the server reuses (engine, recurrence, quick-add
// parser, sync merge) into ./vendor so the server runs without the app checked out next to it.
// Source directory: first CLI arg, else $TRELLIS_APP_DIR, else ../ (the server lives
// in the Trellis repo as server/), else ../../trellis.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

// Each entry is {from: path in the app dir, to: flat name in vendor/}; `to` is the source's own file name (GEN-05). Every entry of both lists must exist: a wrong path
// stops the run (exit 1) rather than silently dropping a vendored module that only the server tests would miss.
const FILES = [{ from: "js/core/engine.js", to: "engine.js" }, { from: "js/core/recur.js", to: "recur.js" }, { from: "js/core/parse-dates.js", to: "parse-dates.js" }, { from: "js/core/parse-quickadd.js", to: "parse-quickadd.js" }, { from: "js/core/parse.js", to: "parse.js" }, { from: "js/core/parse-langs.js", to: "parse-langs.js" }]; // parse-langs.js: the date words parse.js requires in Node
// lib/sync-merge.js holds the app's pure snapshot merge; the server uses it when present so
// server-side and client-side merges are the same code (src/merge.js falls back otherwise).
// lib/qr.js: the QR encoder the server administration page's TOTP enrolment shows (src/admin.js; package l-auth).
// lib/roster.js: the signed roster (docs/P2P-MULTIUSER-PLAN.md F-C), used by src/spaces.js and src/space-e2e.js.
const OPTIONAL = [{ from: "lib/docmodel.js", to: "docmodel.js" }, { from: "lib/odf.js", to: "odf.js" }, { from: "lib/crdt-fields.js", to: "crdt-fields.js" }, { from: "lib/sync-merge.js", to: "sync-merge.js" }, { from: "lib/bytes.js", to: "bytes.js" }, { from: "lib/sync-delta.js", to: "sync-delta.js" }, { from: "lib/doc-render.js", to: "doc-render.js" }, { from: "lib/roster.js", to: "roster.js" }, { from: "lib/qr.js", to: "qr.js" }, { from: "lib/kdf.js", to: "kdf.js" }, { from: "lib/peer-proto.js", to: "peer-proto.js" }, { from: "lib/edgeless-model.js", to: "edgeless-model.js" }, { from: "lib/yjs.js", to: "yjs.js" }, { from: "lib/live-text.js", to: "live-text.js" }, { from: "lib/tw-prio.js", to: "tw-prio.js" }, { from: "lib/urgency.js", to: "urgency.js" }, { from: "js/taskwarrior/taskwarrior.js", to: "taskwarrior.js" }, { from: "js/taskwarrior/tw-format.js", to: "tw-format.js" }, { from: "lib/bw-sources.js", to: "bw-sources.js" }, { from: "lib/twb.js", to: "twb.js" }, { from: "js/integrations/sources.js", to: "sources.js" }, { from: "js/integrations/sources-cal.js", to: "sources-cal.js" }, { from: "js/integrations/issue-sources.js", to: "issue-sources.js" }, { from: "js/integrations/tracker-sources.js", to: "tracker-sources.js" }, { from: "js/integrations/issue-sources-more.js", to: "issue-sources-more.js" }]; // issue-sources-more.js: ClickUp, Trello, Nextcloud Deck; sources.js: task sources (GitHub/GitLab/Microsoft Graph) for src/integrations.js; issue-sources.js: Gitea/Redmine normalizers; tracker-sources.js: Jira, OpenProject, Azure DevOps, Linear, Gitea, Redmine runners // urgency.js + taskwarrior.js + twb.js (lib/urgency.js, js/taskwarrior/taskwarrior.js TWA, lib/twb.js): urgency, the Taskwarrior export / import plan, context write defaults and the history / burndown buckets of the `trellis` command-line client (src/cli/model.js, src/cli/reports.js, src/tw-import.js)
OPTIONAL.push({ from: "lib/omniproject-source.js", to: "omniproject-source.js" }); // OmniProject task source (src/integrations.js; docs/integrations/omniproject.md)
OPTIONAL.push({ from: "lib/transport-sig.js", to: "transport-sig.js" }); // signed answers, device proofs, key rotation statements (src/server-key.js, src/transport-sec.js, src/cli/http.js)
// hash-wasm's argon2 build (MIT, (c) Dani Biró; package l-crypto): the Argon2id that vendor/kdf.js runs for the `trellis`
// client's encrypted path. Pinned like the web build's copy (scripts/build-web.js VENDOR, same SHA-384); copied byte for
// byte from the app's vendor/ or from node_modules/hash-wasm, and refused when it doesn't match the pin.
const ARGON = { file: "argon2.umd.min.js", from: "hash-wasm/dist/argon2.umd.min.js", integrity: "sha384-tP0Wy54CKmng7i9EoTlPySD0hBx6Octj0VS6MfwlnUu111MPa+JLm0CCbep6XJ1W" };
module.exports = { FILES, OPTIONAL, ARGON };
if (require.main !== module) return;
const here = path.resolve(__dirname, "..");
const candidates = [process.argv[2], process.env.TRELLIS_APP_DIR, path.join(here, ".."), path.join(here, "..", "..", "trellis")].filter(Boolean);
const src = candidates.map(p => path.resolve(p)).find(dir => FILES.every(f => fs.existsSync(path.join(dir, f.from))));
if (!src) {
  console.error(`vendor: could not find a Trellis app dir with ${FILES.map(f => f.from).join(", ")}. Tried:\n  ${candidates.join("\n  ")}`);
  process.exit(1);
}
const out = path.join(here, "vendor");
fs.mkdirSync(out, { recursive: true });
const missing = OPTIONAL.filter(e => !fs.existsSync(path.join(src, e.from)));
if (missing.length) {
  console.error(`vendor: ${src} has no ${missing.map(e => e.from).join(", ")}; fix the path in server/scripts/vendor.js (OPTIONAL)`);
  process.exit(1);
}
for (const { from, to } of FILES.concat(OPTIONAL)) {
  const body = fs.readFileSync(path.join(src, from), "utf8");
  const header = `/* Vendored from the Trellis app (${from}) by \`npm run vendor\`. Do not edit here; edit the app and re-run. */\n`;
  fs.writeFileSync(path.join(out, to), header + body);
  console.log(`vendor: ${path.join(src, from)} -> vendor/${to}`);
}
{
  const sri = buf => "sha384-" + require("node:crypto").createHash("sha384").update(buf).digest("base64");
  const dest = path.join(out, ARGON.file);
  const from = [path.join(src, "vendor", ARGON.file), path.join(src, "..", "node_modules", ARGON.from), path.join(here, "node_modules", ARGON.from)].find(f => fs.existsSync(f) && sri(fs.readFileSync(f)) === ARGON.integrity);
  if (from) { fs.copyFileSync(from, dest); console.log(`vendor: ${from} -> vendor/${ARGON.file}`); }
  else if (!(fs.existsSync(dest) && sri(fs.readFileSync(dest)) === ARGON.integrity)) { console.error(`vendor: no ${ARGON.file} matching its pin (npm install hash-wasm, or build the web app first)`); process.exit(1); }
}
// files the list no longer names (sync.js before the merge moved to lib/sync-merge.js; wave10-int.js before its sources moved to
// js/integrations/tracker-sources.js; tw-export.js, integrations-extra.js, wave5-big.js and wave12-sources.js before each took its
// source's name)
for (const old of ["sync.js", "wave10-int.js", "tw-export.js", "integrations-extra.js", "wave5-big.js", "wave12-sources.js"]) { const f = path.join(out, old); if (fs.existsSync(f)) { fs.rmSync(f); console.log(`vendor: removed vendor/${old}`); } }
