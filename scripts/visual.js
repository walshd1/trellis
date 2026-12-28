#!/usr/bin/env node
/* Visual regression check: renders a fixed set of views (scripts/visual-views.js: inbox with nested tasks, next actions,
 * a project, today, calendar month, a page in the editor, the whiteboard, settings, the task drawer, a modal, dark mode
 * and Arabic right-to-left) at a desktop and a phone viewport with deterministic data, from two app checkouts, and diffs
 * them pixel by pixel (scripts/visual-lib.js). Font rendering differs between machines, so nothing is committed as a
 * baseline: both sides are rendered on the same machine in the same run. docs/testing.md "Visual regression".
 *   node scripts/visual.js --self-check            render the working tree twice; exit 1 unless every pixel matches
 *   node scripts/visual.js --base <ref>            the working tree against <ref> (checked out with git worktree add)
 *   node scripts/visual.js --base-dir <dir>        the working tree against another checkout's root folder
 *   node scripts/visual.js --render <appDir> <out> render one app folder only
 * Options: --out <dir> (default visual-out), --only view,view, --threshold <n> (per-channel tolerance, default 0),
 *   --serial (render the two sides one after the other instead of side by side).
 * Writes <out>/base, <out>/head, <out>/diff, report.html (base / head / diff side by side), results.json and summary.md,
 * and appends the summary to $GITHUB_STEP_SUMMARY when set. Visual changes never fail the run (they are often
 * intended); it exits 1 when a head view cannot render (or, with --self-check, on any difference).
 * Tests: scripts/visual.test.js (decoder, diff, pairing, report). */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const V = require("./visual-lib.js");
const { renderAll } = require("./visual-views.js");

const ROOT = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const OUT = path.resolve(opt("--out") || path.join(ROOT, "visual-out"));
const only = opt("--only") ? opt("--only").split(",").map(s => s.trim()).filter(Boolean) : null;
const threshold = Number(opt("--threshold") || 0);
const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** Diff every paired shot of two rendered folders into OUT/diff; returns the comparison rows with ratio, diffPixels and
 *  the image paths relative to OUT. */
function compare(baseDir, headDir, base, head) {
  const diffDir = path.join(OUT, "diff"); fs.mkdirSync(diffDir, { recursive: true });
  const rel = p => path.relative(OUT, p).split(path.sep).join("/");
  return V.pairShots(base, head).map(r => {
    if (r.base && r.base.status === "ok") r.baseImg = rel(path.join(baseDir, r.base.file));
    if (r.head && r.head.status === "ok") r.headImg = rel(path.join(headDir, r.head.file));
    if (r.state !== "pending") return r;
    const a = V.decodePNG(fs.readFileSync(path.join(baseDir, r.base.file))), b = V.decodePNG(fs.readFileSync(path.join(headDir, r.head.file)));
    const d = V.diffImages(a, b, threshold);
    Object.assign(r, { state: "compared", diffPixels: d.diffPixels, total: d.total, ratio: d.ratio, sizeChanged: d.sizeChanged });
    if (d.diffPixels) { const f = path.join(diffDir, r.head.file); fs.writeFileSync(f, V.encodePNG(d.image)); r.diffImg = rel(f); }
    return r;
  });
}

/** Write report.html, results.json and summary.md into OUT (and the summary to $GITHUB_STEP_SUMMARY); print the table. */
function report(rows, title) {
  const md = V.summaryMarkdown(rows, { title, footer: process.env.GITHUB_ACTIONS ? "The report with base / head / diff images is the run's `visual-report` artifact (open report.html)." : "" });
  fs.writeFileSync(path.join(OUT, "report.html"), V.reportHtml(rows, { title }));
  fs.writeFileSync(path.join(OUT, "summary.md"), md);
  fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(rows.map(r => ({ view: r.view, viewport: r.viewport, status: V.rowStatus(r), diffPixels: r.diffPixels, ratio: r.ratio, sizeChanged: r.sizeChanged, error: (r.head && r.head.error) || (r.base && r.base.error) || "" })), null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
  console.log("\n" + md);
  console.log("report: " + path.join(OUT, "report.html"));
}

/** Render two app folders (side by side unless --serial) into OUT/base and OUT/head. */
async function renderBoth(baseApp, headApp) {
  const bDir = path.join(OUT, "base"), hDir = path.join(OUT, "head");
  for (const d of [bDir, hDir, path.join(OUT, "diff")]) fs.rmSync(d, { recursive: true, force: true });
  const job = (app, dir, tag) => () => renderAll(app, dir, { only, log: s => console.log(tag + s) });
  let base, head;
  if (args.includes("--serial")) { base = await job(baseApp, bDir, "[base]")(); head = await job(headApp, hDir, "[head]")(); }
  else [base, head] = await Promise.all([job(baseApp, bDir, "[base]")(), job(headApp, hDir, "[head]")()]);
  return { bDir, hDir, base, head };
}

/** --base <ref>: check the ref out into a temporary git worktree, render both sides, compare, remove the worktree. */
async function againstRef(ref) {
  const sha = git("rev-parse", "--verify", ref + "^{commit}");
  const wt = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-visual-base-"));
  fs.rmSync(wt, { recursive: true, force: true });
  git("worktree", "add", "--detach", wt, sha);
  try { return await againstDir(wt, `${ref} (${sha.slice(0, 10)}) → working tree`); }
  finally {
    try { git("worktree", "remove", "--force", wt); } catch (e) { fs.rmSync(wt, { recursive: true, force: true }); try { git("worktree", "prune"); } catch (e2) { /* nothing to prune */ } }
  }
}

/** Compare the working tree's app against the app folder of another checkout root; returns the exit code. */
async function againstDir(root, title) {
  const baseApp = path.join(root, "app");
  if (!fs.existsSync(path.join(baseApp, "index.html"))) throw new Error("no app/index.html under " + root);
  const { bDir, hDir, base, head } = await renderBoth(baseApp, path.join(ROOT, "app"));
  const rows = compare(bDir, hDir, base, head);
  report(rows, title);
  const failed = rows.filter(r => r.state === "error");
  if (failed.length) console.error(`\n${failed.length} view(s) could not render from the working tree`);
  return failed.length ? 1 : 0;
}

/** --self-check: the working tree twice; any difference, unstable shot or failure exits 1. */
async function selfCheck() {
  const app = path.join(ROOT, "app");
  const { bDir, hDir, base, head } = await renderBoth(app, app);
  const rows = compare(bDir, hDir, base, head);
  report(rows, "self-check: the working tree rendered twice");
  const bad = rows.filter(r => r.state !== "compared" || r.diffPixels);
  const unstable = head.shots.concat(base.shots).filter(s => !s.stable).map(s => s.view + "@" + s.viewport);
  if (unstable.length) console.error("not stable within a render: " + unstable.join(", "));
  console.log(bad.length ? `\nself-check FAILED: ${bad.length} of ${rows.length} shots differ or failed` : `\nself-check passed: ${rows.length} shots, 0 differing pixels`);
  return bad.length ? 1 : 0;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let code;
  if (args.includes("--self-check")) code = await selfCheck();
  else if (opt("--base")) code = await againstRef(opt("--base"));
  else if (opt("--base-dir")) code = await againstDir(path.resolve(opt("--base-dir")), "base " + opt("--base-dir") + " → working tree");
  else if (opt("--render")) {
    const i = args.indexOf("--render"), app = path.resolve(args[i + 1]), out = path.resolve(args[i + 2] || path.join(OUT, "render"));
    const m = await renderAll(app, out, { only });
    code = m.shots.some(s => s.status !== "ok") ? 1 : 0;
  } else { console.log(fs.readFileSync(__filename, "utf8").split("*/")[0]); code = 2; }
  process.exit(code);
})().catch(e => { console.error(e); process.exit(1); });
