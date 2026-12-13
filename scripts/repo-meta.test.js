"use strict";
/* Repository catalogue and disclosure files (state-of-the-art suggestions 10, 22 and 26).

   RM-01  publiccode.yml: the keys the 0.4 standard requires, its allowed values (platforms, developmentStatus,
          softwareType, maintenance type), description lengths, the licence (the same as LICENSE and package.json) and
          languages that the app ships (app/locales)
   RM-02  .github/CODEOWNERS: every path it lists exists, and the workflows, crypto, merge, sign-in and file-write
          paths are owned
   RM-03  .editorconfig and .nvmrc: present; .nvmrc names the engines floor of both package.json files
   RM-04  SECURITY.md: the disclosure section (acknowledgement time, supported versions, security.txt); AGENTS.md and the
          skill file exist and name the test commands
   Run: node --test scripts/repo-meta.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");

test("RM-01 publiccode.yml follows the 0.4 standard", () => {
  const YAML = require("yaml");
  const p = YAML.parse(read("publiccode.yml"));
  for (const k of ["publiccodeYmlVersion", "name", "url", "platforms", "categories", "developmentStatus", "softwareType", "description", "legal", "maintenance", "localisation"]) assert.ok(p[k] !== undefined, "required key " + k);
  assert.equal(p.publiccodeYmlVersion, "0.4");
  assert.equal(p.url, "https://github.com/walshd1/trellis");
  const PLATFORMS = ["web", "windows", "mac", "linux", "ios", "android"];
  assert.ok(Array.isArray(p.platforms) && p.platforms.length && p.platforms.every(x => PLATFORMS.includes(x)));
  assert.ok(Array.isArray(p.categories) && p.categories.length && p.categories.every(x => /^[a-z][a-z-]+$/.test(x)));
  assert.ok(["concept", "development", "beta", "stable", "obsolete"].includes(p.developmentStatus));
  assert.ok(["standalone/mobile", "standalone/iot", "standalone/desktop", "standalone/web", "standalone/backend", "standalone/other", "addon", "library", "configurationFiles"].includes(p.softwareType));
  const en = p.description.en;
  assert.ok(en, "an English description");
  assert.ok(en.shortDescription.length <= 150, "shortDescription is at most 150 characters");
  assert.ok(en.longDescription.length >= 150 && en.longDescription.length <= 10000, "longDescription is 150 to 10000 characters");
  assert.ok(Array.isArray(en.features) && en.features.length >= 1 && en.features.every(f => typeof f === "string" && f.length <= 100));
  assert.equal(p.legal.license, "MIT");
  assert.match(read("LICENSE"), /MIT License/);
  assert.equal(JSON.parse(read("package.json")).license, "MIT");
  assert.ok(["internal", "contract", "community", "none"].includes(p.maintenance.type));
  if (p.maintenance.type === "community" || p.maintenance.type === "internal") assert.ok(p.maintenance.contacts.length && p.maintenance.contacts.every(c => c.name));
  assert.equal(typeof p.localisation.localisationReady, "boolean");
  const shipped = new Set(fs.readdirSync(path.join(ROOT, "app", "locales")).filter(f => f.endsWith(".json")).map(f => f.slice(0, -5)));
  for (const l of p.localisation.availableLanguages) assert.ok(shipped.has(l), "the app ships " + l);
});

test("RM-02 CODEOWNERS lists existing paths and owns the sensitive ones", () => {
  const lines = read(".github/CODEOWNERS").split("\n").filter(l => l.trim() && !l.startsWith("#"));
  const owned = new Map(lines.map(l => { const [p, ...o] = l.trim().split(/\s+/); return [p, o]; }));
  for (const [p, owners] of owned) {
    assert.ok(p.startsWith("/"), p + " is anchored at the root");
    assert.ok(fs.existsSync(path.join(ROOT, p)), p + " exists");
    assert.deepEqual(owners, ["@walshd1"]);
  }
  for (const p of ["/.github/workflows/", "/server/src/merge.js", "/app/src/lib/sync-merge.js", "/server/src/security.js", "/server/src/auth.js", "/server/src/handlers/secrets.js", "/server/src/handlers/sync.js", "/server/src/handlers/services.js", "/server/src/request-pipeline.js", "/server/src/request-stages.js", "/server/src/v1.js", "/server/src/route-handlers.js", "/server/src/store.js", "/server/src/durable-file.js", "/server/src/sealed-secrets.js", "/app/src/lib/atrest.js"]) assert.ok(owned.has(p), p + " is owned");
});

test("RM-03 .editorconfig and .nvmrc; .nvmrc names the engines floor", () => {
  assert.match(read(".editorconfig"), /^root = true$/m);
  const nvm = read(".nvmrc").trim();
  assert.match(nvm, /^\d+$/);
  for (const f of ["package.json", "server/package.json"]) assert.equal(JSON.parse(read(f)).engines.node, ">=" + nvm, f + " engines");
});

test("RM-04 SECURITY.md disclosure section; AGENTS.md and the skill file", () => {
  const s = read("SECURITY.md");
  assert.match(s, /## Supported versions/);
  assert.match(s, /Acknowledgement \| within 3 working days/);
  assert.match(s, /security\.txt/);
  const a = read("AGENTS.md");
  for (const want of ["node --test test/*.test.js", "scripts/run-tests.js", "clean-room", "app/js", "server/src"]) assert.ok(a.includes(want), "AGENTS.md mentions " + want);
  const skill = read("skills/trellis/SKILL.md");
  assert.match(skill, /^---\nname: trellis\ndescription: .{20,1024}\n---\n/, "front matter with name and description");
});
