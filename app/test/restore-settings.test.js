/* Backup restore applies the settings-file policy to the settings a backup carries (js/io/settings-file.js
 * SettingsFile.restoreSafe / unsafeFromFile, used by js/review/flows-data.js DO["restore-replace"];
 * docs/SECURITY-MODEL.md). Restoring keeps library content and preferences from the file, but for the active keys that
 * reach the network, inject CSS or run a plug-in (sync, AI, integrations, custom CSS, plug-in list) this device keeps
 * its own value rather than taking the file's — the same keys the Import-settings path refuses.
 *   RSS-01 the module loads in Node and exposes unsafeFromFile and restoreSafe
 *   RSS-02 unsafeFromFile flags the network / code / plug-in keys and any secret-named key, and passes library and preference keys
 *   RSS-03 restoreSafe drops the unsafe keys from the backup and keeps this device's current value, and passes the rest through
 * Loads the file in a vm with stub globals and the real SF_DENY (js/core/ui-base.js); no page.
 * Run: node app/test/restore-settings.test.js */
"use strict";
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const APP = path.join(__dirname, "..");
const SafeJSON = require("../lib/sync-merge.js").safeJSON;
// The real deny-regex for secret-named keys (js/core/ui-base.js); unsafeFromFile = this OR the active-key set.
const SF_DENY = /token(?!s$)|secret|passw|api_?key|oauth|credential|^pin|lockhash|vault|phrase|recovery|e2e|privkey|subscription|webhook|cookie|session/i;
const ctx = {
  console, structuredClone, SafeJSON, CHOICES: [], SF_DENY, ACT: {}, addStyle: () => {},
  L: k => k, LX: (k, fb) => fb, LXP: () => (k, fb) => fb, I7s: s => s, S: { settings: {} },
  SettingsFile: { extra: [], allow: () => true },
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(APP, "js/io/settings-file.js"), "utf8"), ctx);
const SF = ctx.SettingsFile;

let n = 0; const fails = [];
const ok = (id, c, m) => { n++; if (!c) { fails.push(id + ": " + m); console.log("FAIL " + id + ": " + m); } else console.log("  ok - " + id + ": " + m); };

// RSS-01
ok("RSS-01", typeof SF.unsafeFromFile === "function" && typeof SF.restoreSafe === "function", "unsafeFromFile and restoreSafe are exported");

// RSS-02
const UNSAFE = ["sync", "ai", "customCss", "syncedPlugins", "jira", "openproject", "emailCapture", "gxCal", "gxFeeds", "apiToken", "e2eSecret", "syncPassphrase", "stripeWebhook", "sessionCookie"];
for (const k of UNSAFE) ok("RSS-02", SF.unsafeFromFile(k) === true, "unsafe: " + k);
const SAFE = ["contexts", "areas", "people", "filters", "boards", "pages", "colorRules", "theme", "accent", "tagColors", "myName", "tokens"];
for (const k of SAFE) ok("RSS-02", SF.unsafeFromFile(k) === false, "safe: " + k);

// RSS-03: a backup's settings, restored against this device's current settings.
const current = { jira: { url: "https://mine.example" }, ai: { provider: "local" }, customCss: "", contexts: ["@home"] };
const backup = {
  jira: { url: "https://other.example/jira" },             // must NOT win
  customCss: "body{position:fixed}",                       // must NOT be taken from the file
  syncedPlugins: [{ id: "p1", code: "run()" }],            // must NOT be taken
  gxFeeds: [{ url: "https://other.example/f.ics" }],       // must NOT be taken
  apiToken: "a-token-value",                               // secret-named: must NOT be taken
  contexts: ["@work", "@errand"],                          // library content: restores
  theme: "dark",                                           // preference: restores
};
const out = SF.restoreSafe(backup, current);
ok("RSS-03", !out.apiToken && !("syncedPlugins" in out), "secret and plug-in keys from the file are dropped");
ok("RSS-03", out.jira && out.jira.url === "https://mine.example", "the file's integration URL did not win; this device's value kept");
ok("RSS-03", out.customCss === "", "custom CSS from the file is not applied; this device's value kept");
ok("RSS-03", !("gxFeeds" in out) || JSON.stringify(out.gxFeeds) === JSON.stringify(current.gxFeeds || undefined), "calendar-feed URLs from the file are not applied");
ok("RSS-03", JSON.stringify(out.contexts) === JSON.stringify(["@work", "@errand"]) && out.theme === "dark", "library content and preferences from the backup restore");

console.log(fails.length ? `\nrestore-settings.test.js: ${fails.length} failed\n` + fails.join("\n") : `\nrestore-settings.test.js: ${n} checks passed`);
process.exit(fails.length ? 1 : 0);
