"use strict";
// Wave G (round-11 audit, FULL-TASKWARRIOR row 228): shell completion for the `trellis` command-line client (GC-xx):
// `trellis completion bash|zsh|fish` prints a script, `_commands` / `_projects` / `_tags` list what it completes, and the
// bash script completes commands, project:<path> and +tag in a real bash.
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
