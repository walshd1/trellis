"use strict";
// `trellis tui` on a fake terminal (CLI-T-xx): frames are rendered into a buffer and read back; keys go in as raw bytes.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, TOKEN_A } = require("./helpers");
const { tmpConfig, fakeTty, until, settle } = require("./cli-helpers");
const { main } = require("../src/cli");
const { renderFrame, keysOf, KEYS, HELP_LINES } = require("../src/cli/tui");
const term = require("../src/cli/term");

describe("CLI-T full-screen terminal UI", () => {
  let h, cfg;
  before(async () => {
    h = await startApp(); cfg = tmpConfig();
    await h.api("POST", "/v1/tasks", { body: { title: "Alpha task", props: { status: "next", tags: ["work"], priority: 3 } } });
    await h.api("POST", "/v1/tasks", { body: { title: "Beta task", props: { status: "next", tags: ["home"] } } });
    await h.plantTask("Gamma \x1b]0;owned\x07\x1b[2Jtask", { status: "next" });
    await h.api("POST", "/v1/tasks", { body: { title: "Someday dream", props: { status: "someday" } } });
  });
  after(() => h.close());

  function start(o = {}) {
    const tty = fakeTty(o);
    const io = { stdin: tty.input, stdout: tty.output, stderr: { write: () => true }, env: Object.assign({ TRELLIS_URL: h.base, TRELLIS_TOKEN: TOKEN_A, TRELLIS_CONFIG_DIR: cfg, TERM: "xterm-256color" }, o.env || {}), editor: o.editor };
    // a fake terminal: main() leaves the process's signal handlers alone (they are only installed for process.stdin)
    const done = main(["tui"], io);
    return Object.assign(tty, { done, screenText: () => tty.output.screen().join("\n") });
  }

  test("CLI-T-01 alternate screen, raw mode, list, moving, filter, details, help, report switcher, quit restores the terminal", async () => {
    const t = start({ columns: 80, rows: 20 });
    await until(() => /Alpha task/.test(t.screenText()));
    const raw0 = t.output.raw();
    assert.ok(raw0.startsWith("\x1b[?1049h\x1b[?25l"), "alternate screen, hidden cursor");
    assert.deepEqual(t.input.raw, [true]);
    let s = t.output.screen();
    assert.match(s[0], /trellis · Next · 3 tasks/);
    assert.match(s[1], /ID\s+Age\s+P\s+Project\s+Tags\s+Due\s+Description\s+Urg/);
    assert.match(s[2], /Alpha task/, "most urgent first (priority H)");
    assert.ok(s.every(l => term.width(l) <= 80));
    assert.doesNotMatch(t.screenText(), /Someday dream/);
    // the selection is reverse video on the current row
    const sel = () => { const raw = t.output.raw(); const last = raw.slice(raw.lastIndexOf("\x1b[1;1H")); const m = /\x1b\[7m([^\x1b]*)\x1b\[0m/g; const rows = []; let x; while ((x = m.exec(last))) rows.push(x[1]); return rows[1] || ""; };
    assert.match(sel(), /Alpha task/);
    t.type("j"); await settle(); assert.match(sel(), /Beta task|Gamma/);
    t.type("G"); await settle(); const lastSel = sel();
    t.type("g"); await settle(); assert.match(sel(), /Alpha task/);
    t.type("\x1b[B"); await settle(); assert.doesNotMatch(sel(), /Alpha task/, "arrow down moves too");
    assert.ok(lastSel);
    // filter
    t.type("/+home\r"); await until(() => /trellis · Next · \+home · 1 task/.test(t.output.screen()[0]));
    assert.match(t.screenText(), /Beta task/); assert.doesNotMatch(t.screenText(), /Alpha task/);
    t.type("/"); await settle(); t.type("\x15\r"); await until(() => /3 tasks/.test(t.output.screen()[0]));
    // details pane
    t.type("\r"); await until(() => /Description\s+Alpha task/.test(t.screenText()));
    assert.match(t.screenText(), /UUID \(Taskwarrior\)/);
    t.type("\r"); await settle(); assert.doesNotMatch(t.screenText(), /UUID \(Taskwarrior\)/);
    // help overlay
    t.type("?"); await until(() => /Keys/.test(t.screenText()) && /start \/ stop/.test(t.screenText()));
    t.type("x"); await settle(); assert.doesNotMatch(t.screenText(), /─ Keys/);
    // report switcher: r, then 6 = someday
    t.type("r"); await until(() => /Reports/.test(t.screenText()));
    const mark = t.output.raw().length;
    t.type("6"); await until(() => /trellis · Someday · \d+ tasks?/.test(t.output.screen()[0])); // loaded: the count is back
    assert.match(t.screenText(), /Someday dream/);
    const frames = t.output.raw().slice(mark).split("\x1b[1;1H").slice(1);
    assert.ok(frames.length && !frames.some(f => /Someday/.test(f) && /Alpha task/.test(f)), "no frame shows the Someday title over the Next report's rows while it loads");
    t.type("r"); await settle(); t.type("1"); await until(() => /trellis · Next · \d+ tasks?/.test(t.output.screen()[0]));
    // resize
    t.output.columns = 50; t.output.emit("resize"); await settle();
    assert.ok(t.output.screen().every(l => term.width(l) <= 50), "redrawn for the new width");
    // quit
    t.type("q");
    assert.equal(await t.done, 0);
    assert.ok(t.output.raw().endsWith("\x1b[0m\x1b[?25h\x1b[?1049l"), "cursor shown, main screen back");
    assert.deepEqual(t.input.raw, [true, false]);
    assert.equal(t.input.listenerCount("data"), 0);
  });

  test("CLI-T-02 a, d, m, A, s and U change tasks through the client's commands; untrusted titles can't inject escapes", async () => {
    const t = start({ columns: 100, rows: 24 });
    await until(() => /Alpha task/.test(t.screenText()));
    t.type("aDelta from tui +tui\r");
    await until(() => /Created task/.test(t.output.screen()[22]));
    await until(() => t.output.screen().slice(1, 21).some(l => /Delta from tui/.test(l)), 4000); // the list reloads after the message
    const find = async title => (await h.api("GET", "/v1/tasks?all=1")).json.tasks.find(x => x.title === title);
    assert.deepEqual((await find("Delta from tui")).tags, ["tui"]);
    t.type("g"); await settle();
    t.type("mpriority:L +edited\r"); await until(() => /Modified task/.test(t.screenText()));
    const alpha = await find("Alpha task");
    assert.equal(alpha.priority, 1); assert.deepEqual(alpha.tags.sort(), ["edited", "work"]);
    t.type("U"); await until(() => /Reverted the modification/.test(t.screenText()));
    assert.equal((await find("Alpha task")).priority, 3);
    t.type("Anote from the tui\r"); await until(() => /Annotated task/.test(t.screenText()));
    t.type("s"); await until(() => /Starting task/.test(t.screenText()));
    t.type("s"); await until(() => /Stopped task/.test(t.screenText()));
    // done on the selected row
    const title = /Alpha task|Delta from tui|Beta task|Gamma/.exec(t.output.screen()[2])[0];
    t.type("d"); await until(() => /Completed task/.test(t.screenText()));
    assert.equal((await h.api("GET", "/v1/tasks?all=1")).json.tasks.find(x => x.title.startsWith(title.slice(0, 5))).status, "done");
    // delete asks first; n keeps it
    t.type("x"); await until(() => /Delete '.*'\? \(y\/n\)/.test(t.screenText()));
    t.type("n"); await until(() => /Not deleted/.test(t.screenText()));
    // the raw output never carried the hostile title's escapes (only cursor moves, SGR and the screen-mode switches)
    const raw = t.output.raw();
    assert.ok(!raw.includes("\x1b]"), "no OSC");
    const stray = raw.replace(/\x1b\[\d+;1H|\x1b\[[0-9;]*m|\x1b\[K|\x1b\[J|\x1b\[\?(1049|25)[hl]|\x1b\[H|\x1b\[2J/g, "");
    assert.ok(!/[\x1b\x07\x9b]/.test(stray), JSON.stringify(stray.slice(0, 200)));
    assert.match(t.screenText(), /Gamma task/);
    t.type("\x03");
    assert.equal(await t.done, 0);
  });

  test("CLI-T-03 e opens $EDITOR outside the full screen and comes back", async () => {
    let during = null;
    const t = start({ columns: 90, rows: 20, editor: async f => { during = t.output.raw(); const fs = require("node:fs"); fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace(/^title: .*$/m, "title: Edited in the tui")); } });
    await until(() => /Beta task|Alpha task/.test(t.screenText()));
    t.type("e"); await until(() => /Edited task 'Edited in the tui'/.test(t.screenText()));
    assert.ok(during.endsWith("\x1b[0m\x1b[?25h\x1b[?1049l"), "the editor ran on the main screen with the cursor shown");
    assert.deepEqual(t.input.raw.slice(-2), [false, true], "raw mode off for the editor, on again after");
    t.type("q"); assert.equal(await t.done, 0);
  });

  test("CLI-T-04 refuses a pipe or TERM=dumb; renderFrame fits narrow terminals; keysOf reads escape sequences", async () => {
    let err = "";
    const io = { stdin: { isTTY: false }, stdout: { isTTY: false, write: () => true }, stderr: { write: s => { err += s; } }, env: { TRELLIS_URL: h.base, TRELLIS_TOKEN: TOKEN_A, TRELLIS_CONFIG_DIR: cfg } };
    assert.equal(await main(["tui"], io), 2); assert.match(err, /needs a terminal/);
    const t = fakeTty();
    err = "";
    assert.equal(await main(["tui"], { stdin: t.input, stdout: t.output, stderr: { write: s => { err += s; } }, env: Object.assign({}, io.env, { TERM: "dumb" }) }), 2);
    assert.match(err, /TERM=dumb/);
    assert.deepEqual(keysOf(Buffer.from("j\x1b[A\x1b[B\x1bOB\x1b[5~\x1b[6~\r\x7f\x03\x1bq")), ["j", "up", "down", "down", "pgup", "pgdn", "enter", "backspace", "ctrl-c", "esc", "q"]);
    const st = { report: "next", filter: "", rows: [{ id: "a", title: "x" }], sel: 0, top: 0, mode: null, input: "", msg: "hello \x1b[31m", renderTable: (l, c) => ["ID Description", "1 " + "y".repeat(c + 10)], renderInfo: () => [] };
    const lines = renderFrame(st, { cols: 24, rows: 8 });
    assert.equal(lines.length, 8);
    assert.ok(lines.every(l => term.width(l.replace(/\x1b\[[0-9;]*m/g, "")) <= 24), JSON.stringify(lines));
    assert.ok(!lines.join("").includes("\x1b[31m"));
  });

  test("CLI-T-06 pages, the report switcher's own keys, editing and leaving a prompt, scrolling and closing the details", async () => {
    for (const title of ["Keys one", "Keys two", "Keys three"]) await h.api("POST", "/v1/tasks", { body: { title, props: { status: "next", priority: 3 } } });
    const t = start({ columns: 90, rows: 12 });
    const shown = re => until(() => re.test(t.screenText())), key = async k => { t.type(k); await settle(); };
    await shown(/Keys one/);
    const top = t.output.screen()[2];
    await key("\x1b[6~"); await key("\x1b[5~"); assert.equal(t.output.screen()[2], top, "a page down and a page up");
    await key("\x1b[F"); await key("\x1b[A"); await key("\x1b[H"); assert.equal(t.output.screen()[2], top, "the last row, one up, the first again");
    // the report switcher: j and k move the mark (not past the ends), esc, q and r close it
    for (const close of ["\x1b", "q", "r"]) { await key("r"); assert.match(t.screenText(), /› 1  next/); await key(close); assert.doesNotMatch(t.screenText(), /─ Reports/); }
    await key("r"); await key("k"); assert.match(t.screenText(), /› 1  next/); await key("j"); assert.match(t.screenText(), /› 2 /); await key("z"); assert.match(t.screenText(), /› 2 /);
    await key("k"); await key("\r"); await shown(/trellis · Next · \d+ tasks?/);
    // a prompt: characters, backspace, ctrl-u, a key with no meaning there, esc; Enter on an empty line does nothing
    await key("ahello"); assert.match(t.screenText(), /^Add: hello$/m); await key("\x7f"); assert.match(t.screenText(), /^Add: hell$/m);
    await key("\x1b[A"); assert.match(t.screenText(), /^Add: hell$/m); await key("\x15"); assert.match(t.screenText(), /^Add: $/m);
    await key("\r"); assert.match(t.screenText(), /q quit/); await key("m"); assert.match(t.screenText(), /^Modify: $/m); await key("\x1b"); assert.match(t.screenText(), /q quit/);
    // the question before a delete: esc leaves without a word, any other key says it was not deleted
    await key("x"); await shown(/\(y\/n\)/); await key("\x1b"); assert.doesNotMatch(t.screenText(), /\(y\/n\)|Not deleted/);
    await key("x"); await key("q"); assert.match(t.screenText(), /Not deleted\./);
    // the details pane: J and K scroll it, esc closes it and clears the message
    await key("\r"); const head = t.screenText(); await key("J"); assert.notEqual(t.screenText(), head); await key("K"); assert.equal(t.screenText(), head); await key("K"); assert.equal(t.screenText(), head);
    await key("\x1b"); assert.doesNotMatch(t.screenText(), /Not deleted|UUID/);
    await key("u"); await shown(/\d+ tasks?/);
    await key("x"); await key("y"); await shown(/Deleted task/);
    t.type("\x04"); assert.equal(await t.done, 0);
  });

  test("CLI-T-05 every key the list view handles is in the one key table, so the help overlay lists it", () => {
    const src = require("node:fs").readFileSync(require.resolve("../src/cli/tui.js"), "utf8");
    const body = src.slice(src.indexOf("    switch (k) {"), src.indexOf("    draw();\n  }"));
    const handled = [...body.matchAll(/case "([^"]+)":/g)].map(m => m[1]);
    const aliases = new Set(["ctrl-c", "ctrl-d", "ctrl-l", "esc"]); // quit, refresh and close aliases named in the header
    const listed = new Set(KEYS.flatMap(e => e.keys));
    assert.ok(handled.length > 15, "the switch was found");
    for (const k of handled) assert.ok(listed.has(k) || aliases.has(k), "key not in KEYS: " + k);
    assert.equal(HELP_LINES.length, KEYS.length);
    for (const e of KEYS) assert.ok(HELP_LINES.some(l => l.startsWith(e.show || e.keys[0])), e.keys[0]);
  });
});
