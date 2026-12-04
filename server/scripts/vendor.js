#!/usr/bin/env node
// Copies the pure Trellis modules the server reuses (engine, recurrence, quick-add
// parser, sync merge) into ./vendor so the server runs without the app checked out next to it.
// Source directory: first CLI arg, else $TRELLIS_APP_DIR, else ../ (the server lives
// in the Trellis repo as server/), else ../../trellis.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

// Each entry is {from: path in the app dir, to: flat name in vendor/}. Every entry of both lists must exist: a wrong path
// stops the run (exit 1) rather than silently dropping a vendored module that only the server tests would miss.
const FILES = [{ from: "js/core/engine.js", to: "engine.js" }, { from: "js/core/recur.js", to: "recur.js" }, { from: "js/core/parse.js", to: "parse.js" }];
// lib/sync-merge.js holds the app's pure snapshot merge; the server uses it when present so
// server-side and client-side merges are the same code (src/merge.js falls back otherwise).
// lib/qr.js: the QR encoder the server administration page's TOTP enrolment shows (src/admin.js; package l-auth).
// lib/roster.js: the signed roster (docs/P2P-MULTIUSER-PLAN.md F-C), vendored ahead of E2E spaces; nothing in src/ uses it yet.
const OPTIONAL = [{ from: "lib/docmodel.js", to: "docmodel.js" }, { from: "lib/odf.js", to: "odf.js" }, { from: "lib/crdt-fields.js", to: "crdt-fields.js" }, { from: "lib/sync-merge.js", to: "sync-merge.js" }, { from: "lib/bytes.js", to: "bytes.js" }, { from: "lib/sync-delta.js", to: "sync-delta.js" }, { from: "lib/doc-render.js", to: "doc-render.js" }, { from: "lib/roster.js", to: "roster.js" }, { from: "lib/qr.js", to: "qr.js" }, { from: "lib/peer-proto.js", to: "peer-proto.js" }, { from: "lib/edgeless-model.js", to: "edgeless-model.js" }, { from: "lib/seq-text.js", to: "seq-text.js" }, { from: "lib/tw-prio.js", to: "tw-prio.js" }, { from: "lib/urgency.js", to: "urgency.js" }, { from: "js/taskwarrior/taskwarrior.js", to: "tw-export.js" }, { from: "lib/bw-sources.js", to: "bw-sources.js" }, { from: "lib/twb.js", to: "twb.js" }, { from: "js/integrations/sources.js", to: "integrations-extra.js" }, { from: "js/integrations/issue-sources.js", to: "wave5-big.js" }, { from: "js/integrations/tracker-sources.js", to: "tracker-sources.js" }, { from: "js/integrations/issue-sources-more.js", to: "wave12-sources.js" }]; // wave12-sources.js: ClickUp, Trello, Nextcloud Deck; // integrations-extra.js: task sources (GitHub/GitLab/Microsoft Graph) for src/integrations.js; wave5-big.js (Gitea/Redmine normalizers, from js/integrations/issue-sources.js) + wave10-int.js (Jira, OpenProject, Azure DevOps, Linear, Gitea, Redmine runners) // urgency.js + tw-export.js + twb.js (lib/urgency.js, js/taskwarrior/taskwarrior.js TWA, lib/twb.js): urgency, the Taskwarrior export / import plan, context write defaults and the history / burndown buckets of the `trellis` command-line client (src/cli/model.js, src/cli/reports.js, src/tw-import.js)
module.exports = { FILES, OPTIONAL };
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
// files the list no longer names (sync.js before the merge moved to lib/sync-merge.js; wave10-int.js before its sources moved to js/integrations/tracker-sources.js)
for (const old of ["sync.js", "wave10-int.js"]) { const f = path.join(out, old); if (fs.existsSync(f)) { fs.rmSync(f); console.log(`vendor: removed vendor/${old}`); } }
