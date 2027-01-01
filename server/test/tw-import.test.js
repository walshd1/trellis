"use strict";
/* The Taskwarrior import on a snapshot (src/tw-import.js), called directly; the route and the command line are in
   test/handlers.test.js and test/ws2-cli.test.js.

   TWI-01  new tasks: fields, annotations, nested projects (an existing one is reused, any case), dependencies both ways;
           a dependency on a task that is nowhere is counted as skipped
   TWI-02  the same file again changes the tasks in place: nothing twice, dependencies on tasks imported before included
   TWI-03  a task exported by Trellis is recognised by its uuid; a deleted or finished one is stored as such
   TWI-04  a file that is not an export is a 400
   Run: cd server && node --test test/tw-import.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { importTaskwarrior } = require("../src/tw-import");
const TWA = require("../vendor/taskwarrior.js");

const NOW = new Date(Date.UTC(2026, 10, 16)), LATER = new Date(NOW.getTime() + 60000);
const id = n => `0badc0de-0000-4000-8000-00000000000${n}`;
const empty = () => ({ tasks: {}, projects: { h: { id: "h", name: "HOME", createdAt: 1, updatedAt: 1 } }, settings: {}, tombstones: {} });
const row = (n, rest) => Object.assign({ uuid: id(n), description: "task " + n, status: "pending", entry: "20261101T100000Z" }, rest);
const at = (s, n) => Object.values(s.tasks).find(t => t.ext && t.ext.id === id(n));
const ROWS = [
  row(1, { project: "home.garden", priority: "H", tags: ["a"], depends: [id(2), id(9)], annotations: [{ entry: "20261102T100000Z", description: "a note" }] }),
  row(2, { status: "completed", end: "20261105T100000Z", project: "home" }),
];

test("TWI-01 a first import", () => {
  const s = empty(), r = importTaskwarrior(s, JSON.stringify(ROWS), NOW);
  assert.deepEqual([r.added, r.updated, r.projects, r.skipped], [2, 0, 1, 1]);
  const a = at(s, 1), b = at(s, 2), garden = Object.values(s.projects).find(p => p.name.toLowerCase() === "garden");
  assert.equal(garden.parentId, "h"); assert.equal(a.projectId, garden.id); assert.equal(b.projectId, "h");
  assert.deepEqual([a.title, a.status, a.tags, a.createdAt], ["task 1", "next", ["a"], Date.UTC(2026, 10, 1, 10)]);
  assert.deepEqual(a.comments.map(c => [c.text, c.at]), [["a note", Date.UTC(2026, 10, 2, 10)]]);
  assert.deepEqual([b.status, b.completedAt], ["done", Date.UTC(2026, 10, 5, 10)]);
  assert.deepEqual([a.relations, b.relations], [[{ kind: "blocked", taskId: b.id }], [{ kind: "blocking", taskId: a.id }]]);
  assert.equal(a.ext.importedAt, NOW.getTime());
});

test("TWI-02 the same tasks again", () => {
  const s = empty(); importTaskwarrior(s, JSON.stringify(ROWS), NOW);
  const r = importTaskwarrior(s, JSON.stringify([row(1, Object.assign({}, ROWS[0], { description: "renamed", status: "pending" })), row(2)]), LATER);
  assert.deepEqual([r.added, r.updated, r.projects], [0, 2, 0]); assert.equal(Object.keys(s.tasks).length, 2);
  const a = at(s, 1), b = at(s, 2);
  assert.equal(a.title, "renamed"); assert.equal(a.comments.length, 1); assert.equal(a.relations.length, 1); assert.equal(a.updatedAt, LATER.getTime());
  assert.deepEqual([b.status, b.completedAt], ["next", null], "open again in the file: open again here");
  const third = importTaskwarrior(s, JSON.stringify([row(3, { depends: [id(1)] })]), LATER);
  assert.equal(third.skipped, 0); assert.deepEqual(at(s, 3).relations, [{ kind: "blocked", taskId: a.id }], "a task of an earlier import");
});

test("TWI-03 a task Trellis exported, finished and deleted", () => {
  const s = empty(); s.tasks.own = { id: "own", title: "mine", status: "next", createdAt: 1, updatedAt: 1, comments: [{ id: "c", text: "kept", at: 1 }] };
  const r = importTaskwarrior(s, JSON.stringify([{ uuid: TWA.uuidFor("own"), description: "mine, done", status: "completed", entry: "20261101T100000Z" }, row(4, { status: "deleted", end: "20261106T100000Z" })]), NOW);
  assert.equal(r.updated, 1);
  assert.deepEqual([s.tasks.own.title, s.tasks.own.status, typeof s.tasks.own.completedAt], ["mine, done", "done", "number"]); assert.deepEqual(s.tasks.own.comments.map(c => c.text), ["kept"]);
  assert.equal(at(s, 4).deletedAt, Date.UTC(2026, 10, 6, 10));
});

test("TWI-04 not an export", () => { for (const text of ["", "{", "hello"]) assert.throws(() => importTaskwarrior(empty(), text, NOW), e => e.status === 400, text); });
