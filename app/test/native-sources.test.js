/* node test/native-sources.test.js — mobile/scripts/setup-native.js copies hand-written native sources from mobile/native/
   into the generated android/ and ios/ projects. Those generated folders are git-ignored; this guards that the ignore
   rules never swallow mobile/native/ itself (they did once, and the release jobs then failed on a fresh clone). */
"use strict";
const { skip } = require("./skip-lib.js"); // a skip prints SKIP and fails under TRELLIS_NO_SKIP=1
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const ROOT = path.join(__dirname, "..", "..");
const NATIVE = path.join(ROOT, "mobile", "native");
const EXPECTED = [
  "android/TrellisCalendarPlugin.java", "android/TrellisNetPlugin.java", "android/TrellisCaptureTile.java", "android/TrellisSpeechPlugin.java",
  "ios/App/TrellisAppGroupPlugin.swift", "ios/App/TrellisCalendarPlugin.swift", "ios/App/TrellisNetPlugin.swift", "ios/App/TrellisSpeechPlugin.swift", "ios/App/TrellisBridgeViewController.swift",
  "ios/Shared/TrellisQueue.swift", "ios/ShareExtension/ShareViewController.swift", "ios/ShareExtension/Info.plist",
  "ios/Intents/TrellisIntents.swift",
];
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; } catch (e) { failed++; console.log("FAIL " + name + ": " + e.message); } };
// The ignore checks need git and a work tree: an exported copy (git archive, cp without .git) has neither, and
// `git check-ignore` then prints nothing, which would read as "not ignored". Those checks skip there, saying why.
const gitCheck = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: ROOT, encoding: "utf8" });
const noGit = gitCheck.error ? "git not available" : gitCheck.status !== 0 || gitCheck.stdout.trim() !== "true" ? "this copy has no .git (not a git work tree)" : "";

test("NS-01: every native source setup-native.js reads is present", () => {
  for (const f of EXPECTED) assert.ok(fs.existsSync(path.join(NATIVE, f)), "missing mobile/native/" + f);
  const src = fs.readFileSync(path.join(ROOT, "mobile", "scripts", "setup-native.js"), "utf8");
  for (const f of EXPECTED) assert.ok(src.includes(path.basename(f)), "setup-native.js no longer mentions " + f + " (update this list)");
});
test("NS-02: git does not ignore mobile/native/", () => {
  if (noGit) return skip("NS-02", noGit);
  const git = spawnSync("git", ["check-ignore", "--no-index", ...EXPECTED.map(f => "mobile/native/" + f)], { cwd: ROOT, encoding: "utf8" });
  assert.strictEqual(git.stdout.trim(), "", "ignored: " + git.stdout.trim());
});
test("NS-03: the generated native projects stay ignored", () => {
  if (noGit) return skip("NS-03", noGit);
  const git = spawnSync("git", ["check-ignore", "--no-index", "mobile/android/x", "mobile/ios/x"], { cwd: ROOT, encoding: "utf8" });
  assert.strictEqual(git.stdout.trim().split("\n").length, 2, "mobile/android and mobile/ios must stay ignored");
});
console.log(`native-sources.test.js: ${passed} checks passed${failed ? ", " + failed + " failed" : ""}`);
if (failed) process.exit(1);
