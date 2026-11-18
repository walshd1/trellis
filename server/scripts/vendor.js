#!/usr/bin/env node
// Copies the pure Trellis modules the server reuses (engine, recurrence, quick-add
// parser, sync merge) into ./vendor so the server runs without the app checked out next to it.
// Source directory: first CLI arg, else $TRELLIS_APP_DIR, else ../ (the server lives
// in the Trellis repo as server/), else ../../trellis.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const FILES = ["engine.js", "recur.js", "parse.js"];
// sync.js holds the app's pure snapshot merge; the server uses it when present so
// server-side and client-side merges are the same code (src/merge.js falls back otherwise).
const OPTIONAL = ["sync.js", "integrations-extra.js", "wave5-big.js", "wave10-int.js", "wave12-sources.js"]; // wave12-sources.js: ClickUp, Trello, Nextcloud Deck; // integrations-extra.js: task sources (GitHub/GitLab/Microsoft Graph) for src/integrations.js; wave5-big.js (Gitea/Redmine normalizers) + wave10-int.js (Jira, OpenProject, Azure DevOps, Linear, Gitea, Redmine runners)
const here = path.resolve(__dirname, "..");
const candidates = [process.argv[2], process.env.TRELLIS_APP_DIR, path.join(here, ".."), path.join(here, "..", "..", "trellis")].filter(Boolean);
const src = candidates.map(p => path.resolve(p)).find(dir => FILES.every(f => fs.existsSync(path.join(dir, "js", f))));
if (!src) {
  console.error(`vendor: could not find a Trellis app dir with js/{${FILES.join(",")}}. Tried:\n  ${candidates.join("\n  ")}`);
  process.exit(1);
}
const out = path.join(here, "vendor");
fs.mkdirSync(out, { recursive: true });
for (const f of FILES.concat(OPTIONAL.filter(f => fs.existsSync(path.join(src, "js", f))))) {
  const body = fs.readFileSync(path.join(src, "js", f), "utf8");
  const header = `/* Vendored from the Trellis app (js/${f}) by \`npm run vendor\`. Do not edit here; edit the app and re-run. */\n`;
  fs.writeFileSync(path.join(out, f), header + body);
  console.log(`vendor: ${path.join(src, "js", f)} -> vendor/${f}`);
}
