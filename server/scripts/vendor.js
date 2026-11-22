#!/usr/bin/env node
// Copies the pure Trellis modules the server reuses (engine, recurrence, quick-add
// parser, sync merge) into ./vendor so the server runs without the app checked out next to it.
// Source directory: first CLI arg, else $TRELLIS_APP_DIR, else ../ (the server lives
// in the Trellis repo as server/), else ../../trellis.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const FILES = ["engine.js", "recur.js", "parse.js"];
// lib/sync-merge.js holds the app's pure snapshot merge; the server uses it when present so
// server-side and client-side merges are the same code (src/merge.js falls back otherwise).
// Entries are names in app/js/, or {from, to} for files elsewhere in the app (the vendored name stays flat).
// lib/roster.js: the signed roster (docs/P2P-MULTIUSER-PLAN.md F-C), vendored ahead of E2E spaces; nothing in src/ uses it yet.
const OPTIONAL = [{ from: "lib/docmodel.js", to: "docmodel.js" }, { from: "lib/odf.js", to: "odf.js" }, { from: "lib/crdt-fields.js", to: "crdt-fields.js" }, { from: "lib/sync-merge.js", to: "sync-merge.js" }, { from: "lib/sync-delta.js", to: "sync-delta.js" }, { from: "lib/doc-render.js", to: "doc-render.js" }, { from: "lib/roster.js", to: "roster.js" }, { from: "lib/peer-proto.js", to: "peer-proto.js" }, { from: "lib/edgeless-model.js", to: "edgeless-model.js" }, { from: "lib/seq-text.js", to: "seq-text.js" }, { from: "lib/tw-prio.js", to: "tw-prio.js" }, { from: "lib/bw-sources.js", to: "bw-sources.js" },"integrations-extra.js", "wave5-big.js", "wave10-int.js", "wave12-sources.js"]; // wave12-sources.js: ClickUp, Trello, Nextcloud Deck; // integrations-extra.js: task sources (GitHub/GitLab/Microsoft Graph) for src/integrations.js; wave5-big.js (Gitea/Redmine normalizers) + wave10-int.js (Jira, OpenProject, Azure DevOps, Linear, Gitea, Redmine runners)
const here = path.resolve(__dirname, "..");
const candidates = [process.argv[2], process.env.TRELLIS_APP_DIR, path.join(here, ".."), path.join(here, "..", "..", "trellis")].filter(Boolean);
const src = candidates.map(p => path.resolve(p)).find(dir => FILES.every(f => fs.existsSync(path.join(dir, "js", f))));
if (!src) {
  console.error(`vendor: could not find a Trellis app dir with js/{${FILES.join(",")}}. Tried:\n  ${candidates.join("\n  ")}`);
  process.exit(1);
}
const out = path.join(here, "vendor");
fs.mkdirSync(out, { recursive: true });
const entry = f => (typeof f === "string" ? { from: "js/" + f, to: f } : f);
for (const { from, to } of FILES.map(entry).concat(OPTIONAL.map(entry).filter(e => fs.existsSync(path.join(src, e.from))))) {
  const body = fs.readFileSync(path.join(src, from), "utf8");
  const header = `/* Vendored from the Trellis app (${from}) by \`npm run vendor\`. Do not edit here; edit the app and re-run. */\n`;
  fs.writeFileSync(path.join(out, to), header + body);
  console.log(`vendor: ${path.join(src, from)} -> vendor/${to}`);
}
// files the list no longer names (sync.js before the merge moved to lib/sync-merge.js)
for (const old of ["sync.js"]) { const f = path.join(out, old); if (fs.existsSync(f)) { fs.rmSync(f); console.log(`vendor: removed vendor/${old}`); } }
