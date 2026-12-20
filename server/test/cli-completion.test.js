"use strict";
// Wave G (round-11 audit, FULL-TASKWARRIOR rows 228 and 200) for the `trellis` command-line client (GC-xx):
// shell completion (`trellis completion bash|zsh|fish` prints a script, `_commands` / `_projects` / `_tags` list what it
// completes, and the bash script completes commands, project:<path> and +tag in a real bash); time intervals by clock time
// (`track`, `track @n`, `untrack @n`, intervals in info, stop records one, undo).
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { startApp } = require("./helpers");
const { runCli, tmpConfig } = require("./cli-helpers");

describe("GC-01..03 shell completion", () => {
  let h, cfg;
  const cli = (argv, o = {}) => runCli(h, argv, Object.assign({ config: cfg }, o));
  before(async () => { h = await startApp(); cfg = tmpConfig(); });
  after(() => h.close());

  test("GC-01 completion scripts for bash, zsh and fish; another shell is refused", async () => {
    for (const sh of ["bash", "zsh", "fish"]) {
      const r = await runCli(null, ["completion", sh]);
      assert.equal(r.code, 0, r.err);
      assert.match(r.out, /trellis _commands/); assert.match(r.out, /trellis _projects/); assert.match(r.out, /trellis _tags/);
    }
    assert.match((await runCli(null, ["completion", "bash"])).out, /complete -o default -F _trellis_complete trellis/);
    assert.match((await runCli(null, ["completion", "zsh"])).out, /^#compdef trellis/);
    const bad = await runCli(null, ["completion", "tcsh"]); assert.equal(bad.code, 2); assert.match(bad.err, /usage: trellis completion bash\|zsh\|fish/);
    assert.match((await runCli(null, ["help"])).out, /completion bash\|zsh\|fish/);
  });

  test("GC-02 _commands lists commands and aliases (rc aliases too); _projects the dotted paths; _tags the open tasks' tags", async () => {
    const c = await runCli(null, ["rc.alias.rmx=delete", "_commands"]);
    assert.equal(c.code, 0, c.err);
    const words = c.out.trim().split("\n");
    for (const w of ["add", "modify", "done", "list", "next", "completion", "mod", "rm", "rmx"]) assert.ok(words.includes(w), w);
    assert.ok(!words.some(w => w.startsWith("_")), "no helper commands");
    await cli(["add", "Prune", "roses", "project:Home.Garden", "+garden"]);
    await cli(["add", "Fix", "tap", "project:Work", "+urgent"]);
    const p = await cli(["_projects"]); assert.equal(p.code, 0, p.err); assert.deepEqual(p.out.trim().split("\n"), ["Home", "Home.Garden", "Work"]);
    const t = await cli(["_tags"]); assert.equal(t.code, 0, t.err); assert.deepEqual(t.out.trim().split("\n"), ["garden", "urgent"]);
  });

  test("GC-03 the bash script completes commands, project:<path> and +tag", async () => {
    const script = (await runCli(null, ["completion", "bash"])).out;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-comp-"));
    try {
      // a stand-in `trellis` on PATH answering the helper commands
      fs.writeFileSync(path.join(dir, "trellis"), '#!/bin/sh\ncase "$1" in _commands) printf "add\\nannotate\\ndone\\n";; _projects) printf "Home\\nHome.Garden\\nWork\\n";; _tags) printf "garden\\nurgent\\n";; esac\n', { mode: 0o755 });
      fs.writeFileSync(path.join(dir, "comp.sh"), script);
      const run = (line, breaks) => {
        const sh = `source "${dir}/comp.sh"; COMP_WORDBREAKS=${JSON.stringify(breaks)}; COMP_LINE=${JSON.stringify(line)}; COMP_POINT=${line.length}; _trellis_complete; printf '%s\\n' "\${COMPREPLY[@]}"`;
        const r = spawnSync("bash", ["--norc", "--noprofile", "-c", sh], { env: { PATH: dir + ":" + process.env.PATH }, encoding: "utf8" });
        assert.equal(r.status, 0, r.stderr);
        return r.stdout.trim().split("\n").filter(Boolean);
      };
      assert.deepEqual(run("trellis a", " \t\n\"'><=;|&("), ["add", "annotate"]);
      assert.deepEqual(run("trellis 3 modify project:Ho", " \t\n\"'><=;|&("), ["project:Home", "project:Home.Garden"]);
      assert.deepEqual(run("trellis 3 modify project:Ho", " \t\n\"'><=;|&(:"), ["Home", "Home.Garden"], "with : as a word break the reply is the part after it");
      assert.deepEqual(run("trellis list +ur", " \t\n\"'><=;|&(:"), ["+urgent"]);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("NAT-01 completion candidates are data, never shell code", () => {
  const C = require("../src/cli/completion");
  const hostile = ["$(touch PWN1)", "`touch PWN2`", "${HOME}", "a;touch PWN3", "R&D", "*"];
  const sh = (name, args, opts) => spawnSync(name, args, Object.assign({ encoding: "utf8" }, opts));
  const haveZsh = sh("zsh", ["-fc", "true"]).status === 0;

  test("NAT-01: _projects/_tags drop names with control, format or whitespace characters", () => {
    const data = { projects: { a: { id: "a", name: "ok$(x)" }, b: { id: "b", name: "bad\u0007" }, c: { id: "c", name: "rtl\u202egpj" }, d: { id: "d", name: "new\nline" } } };
    assert.deepEqual(C.projectNames(data, (ps, id) => [ps[id].name]), ["ok$(x)"]);
    const tasks = [{ tags: ["fine", "esc\u001b[31m", "zw\u200bj", "tab\t", "x".repeat(201), 7] }];
    assert.deepEqual(C.tagNames({ tasks }, () => true), ["fine"]);
  });

  test("NAT-01: the bash script completes hostile project and tag names without running them; replies are quoted", async () => {
    const script = (await runCli(null, ["completion", "bash"])).out;
    assert.doesNotMatch(script, /compgen/);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-comp-"));
    try {
      fs.writeFileSync(path.join(dir, "trellis"), `#!/bin/sh\nprintf '%s\\n' '${hostile.join("' '")}'\n`, { mode: 0o755 });
      fs.writeFileSync(path.join(dir, "comp.sh"), script);
      for (const line of ["trellis list project:", "trellis list +", "trellis list -$", "trellis list -", "trellis "]) {
        const body = `source ./comp.sh; COMP_LINE=${JSON.stringify(line)}; COMP_POINT=${line.length}; _trellis_complete; for r in "\${COMPREPLY[@]}"; do eval "printf '%s\\n' $r"; done`;
        const r = sh("bash", ["--norc", "--noprofile", "-c", body], { cwd: dir, env: { PATH: dir + ":" + process.env.PATH, HOME: dir } });
        assert.equal(r.status, 0, r.stderr);
        if (line === "trellis list +") assert.deepEqual(r.stdout.trim().split("\n"), hostile.map(n => "+" + n), "each reply, once the shell reads it, is the literal name");
        if (line === "trellis list -$") assert.deepEqual(r.stdout.trim().split("\n"), ["-$(touch PWN1)", "-${HOME}"]);
      }
      assert.deepEqual(fs.readdirSync(dir).filter(f => f.startsWith("PWN")), [], "no command in a name ran");
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  test("NAT-01: the zsh script completes hostile names without running them", { skip: !haveZsh && "zsh is not installed" }, async () => {
    const script = (await runCli(null, ["completion", "zsh"])).out;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-comp-"));
    try {
      fs.writeFileSync(path.join(dir, "trellis"), `#!/bin/sh\nprintf '%s\\n' '${hostile.join("' '")}'\n`, { mode: 0o755 });
      fs.writeFileSync(path.join(dir, "comp.zsh"), script.replace(/^compdef .*$/m, ""));
      const body = "setopt globsubst; source ./comp.zsh; compadd() { print -rl -- \"$@\"; }; for w in 'project:' '+' '-x' ''; do words=(trellis $w); CURRENT=2; _trellis; done";
      const r = sh("zsh", ["-f", "-c", body], { cwd: dir, env: { PATH: dir + ":" + process.env.PATH, HOME: dir } });
      assert.equal(r.status, 0, r.stderr);
      for (const n of hostile) assert.ok(r.stdout.split("\n").includes(n), n);
      assert.deepEqual(fs.readdirSync(dir).filter(f => f.startsWith("PWN")), []);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("GC-04..05 time intervals by clock time", () => {
  let h, cfg;
  const cli = (argv, o = {}) => runCli(h, argv, Object.assign({ config: cfg }, o));
  const NOW = new Date(2026, 10, 16, 18, 0);
  const at = (d, hh, mm) => new Date(2026, 10, d, hh, mm).getTime();
  const task = async () => (await h.api("GET", "/v1/tasks")).json.tasks.find(t => t.title === "Write report");
  before(async () => { h = await startApp(); cfg = tmpConfig(); await cli(["add", "Write", "report"], { now: NOW }); await cli(["list"], { now: NOW }); });
  after(() => h.close());

  test("GC-04 track adds, corrects (@n) and removes intervals; the time per day follows; info lists them; undo reverts", async () => {
    let r = await cli(["1", "track", "9:00", "-", "10:30"], { now: NOW });
    assert.equal(r.code, 0, r.err); assert.match(r.out, /Tracked an interval on task 1 'Write report'; 90 min tracked in all/);
    let t = await task();
    assert.deepEqual(t.intervals, [{ s: at(16, 9, 0), e: at(16, 10, 30) }]); assert.deepEqual(t.tsd, { "2026-11-16": 5400 }); assert.equal(t.timeSpent, 90);
    r = await cli(["1", "track", "2026-11-15", "23:30", "-", "0:30"], { now: NOW }); assert.equal(r.code, 0, r.err);
    t = await task(); assert.deepEqual(t.tsd, { "2026-11-15": 1800, "2026-11-16": 7200 }, "past midnight: split over both days");
    const info = (await cli(["1", "info"], { now: NOW })).out;
    assert.match(info, /Interval @1\s+2026-11-15 23:30–00:30 \(60 min\)/); assert.match(info, /Interval @2\s+2026-11-16 09:00–10:30 \(90 min\)/);
    r = await cli(["1", "track", "@2", "9:15", "to", "10:00"], { now: NOW }); assert.match(r.out, /Corrected an interval/);
    t = await task(); assert.deepEqual(t.tsd, { "2026-11-15": 1800, "2026-11-16": 4500 });
    r = await cli(["1", "untrack", "@1"], { now: NOW }); assert.match(r.out, /Removed an interval/);
    t = await task(); assert.deepEqual(t.intervals, [{ s: at(16, 9, 15), e: at(16, 10, 0) }]); assert.deepEqual(t.tsd, { "2026-11-16": 2700 }); assert.equal(t.timeSpent, 45);
    r = await cli(["undo"], { now: NOW }); assert.equal(r.code, 0, r.err);
    t = await task(); assert.equal(t.intervals.length, 2, "undo puts the removed interval back"); assert.deepEqual(t.tsd, { "2026-11-15": 1800, "2026-11-16": 4500 });
    const bad = await cli(["1", "track", "nine", "to", "ten"], { now: NOW }); assert.equal(bad.code, 2); assert.match(bad.err, /track needs clock times/);
    const none = await cli(["1", "untrack", "@9"], { now: NOW }); assert.equal(none.code, 2); assert.match(none.err, /@1 to @2/);
  });

  test("GC-05 stop records the timed interval with the time per day; the server refuses malformed intervals", async () => {
    await cli(["1", "start"], { now: new Date(2026, 10, 17, 14, 0) });
    const r = await cli(["1", "stop"], { now: new Date(2026, 10, 17, 14, 40) }); assert.match(r.out, /40 min added/);
    const t = await task();
    assert.ok(t.intervals.some(x => x.s === at(17, 14, 0) && x.e === at(17, 14, 40))); assert.equal(t.tsd["2026-11-17"], 2400);
    for (const bad of [{ intervals: [{ s: 5, e: 1 }] }, { intervals: [{ s: 1, e: 2, x: 1 }] }, { tsd: { "2026-11-17": -1 } }, { tsd: { nope: 1 } }]) {
      const res = await h.api("PATCH", "/v1/tasks/" + t.id, { body: bad }); assert.equal(res.status, 400, JSON.stringify(bad));
    }
  });
});
