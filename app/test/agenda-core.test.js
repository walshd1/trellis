/* The agenda builder's pure rules (js/review/agenda-core.js, AgendaCore), ids AGC-xx: template instantiation, live references
 * and @context capture, Finish meeting's roll-over and record, templates from agendas and the outline format, the published
 * Markdown (tasks' title and status only), transcript files (.vtt / .srt / .txt), the checks on AI-drafted minutes, and the
 * agendas' sync merge (lib/sync-merge.js SYNC_KEYS). Run: node app/test/agenda-core.test.js */
"use strict";
const assert = require("node:assert/strict");
const C = require("../js/review/agenda-core.js");
const SM = require("../lib/sync-merge.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
let seq = 0; const id = () => "id" + ++seq;
const people = [{ id: "p1", name: "Sam Lee" }, { id: "p2", name: "Ana" }];
const tpl = C.BUILTINS().find(t => t.id === "b:1on1");

ok("AGC-01 instantiate: sections, standing items and the capture section come from the template", () => {
  const a = C.instantiate(tpl, { id, now: 5, kind: "person", name: "Sam Lee", personId: "p1" });
  assert.deepEqual(a.sections.map(s => s.title), ["Their updates", "My items", "Feedback", "Career"]);
  assert.equal(a.cap, a.sections[1].id, "1:1 items are captured under My items");
  assert.deepEqual(a.items.map(i => [i.text, i.standing]), [["Anything I could do better?", true], ["Progress on growth goals", true]]);
  assert.equal(a.tag, "", "a person's tag is their name");
  const m = C.instantiate(C.BUILTINS().find(t => t.id === "b:team"), { id, now: 5, kind: "meeting", name: "Team Sync!" });
  assert.equal(m.tag, "team-sync"); assert.equal(m.personId, undefined);
  assert.deepEqual(C.tagsOf(C.instantiate(tpl, { id, now: 1, kind: "person", name: "x", personId: "p1" }), people), ["sam lee", "sam-lee"]);
});

ok("AGC-02 viewItems: live references, removed tasks and tasks captured with the @context", () => {
  const a = C.instantiate(tpl, { id, now: 1, kind: "person", name: "Sam Lee", personId: "p1" });
  a.items.push({ id: "r1", sec: a.sections[0].id, task: "t1" }, { id: "r2", sec: "gone-section", task: "t9" }, { id: "x1", sec: a.sections[0].id, text: "Point" });
  const tasks = { t1: { id: "t1", title: "Budget v2", status: "next", notes: "SECRET" }, t2: { id: "t2", title: "Raise hiring", status: "next", contexts: ["sam-lee"], createdAt: 2 },
    t3: { id: "t3", title: "Done one", status: "done", contexts: ["sam-lee"] }, t4: { id: "t4", title: "Other", status: "next", contexts: ["ana"] }, t5: { id: "t5", title: "Spaced", status: "inbox", contexts: ["Sam Lee"], createdAt: 3 } };
  let v = C.viewItems(a, { tasks, people });
  const ref = v.find(x => x.key === "r1"); assert.equal(ref.text, "Budget v2"); assert.equal(ref.kind, "ref");
  assert.equal(v.find(x => x.key === "r2").task, null, "a reference to a missing task shows as removed");
  assert.equal(v.find(x => x.key === "r2").sec, a.cap, "an item whose section is gone shows in the capture section");
  assert.deepEqual(v.filter(x => x.kind === "cap").map(x => x.taskId), ["t2", "t5"], "open tasks with @sam-lee or @Sam Lee, in creation order");
  tasks.t1.title = "Budget v3"; tasks.t1.status = "done";
  v = C.viewItems(a, { tasks, people }); assert.equal(v.find(x => x.key === "r1").text, "Budget v3"); assert.equal(v.find(x => x.key === "r1").task.status, "done", "references follow the task");
  a.items.push({ id: "r3", sec: a.cap, task: "t2" });
  assert.ok(!C.viewItems(a, { tasks, people }).some(x => x.key === "t:t2"), "a referenced task is not also listed as captured");
});

ok("AGC-03 finish: a dated record; discussed items leave, standing ones stay, the rest roll over; the next date moves", () => {
  const a = C.instantiate(tpl, { id, now: 1, kind: "person", name: "Sam", personId: "p1" }); a.every = 7; a.next = "2026-12-03";
  a.items.push({ id: "a", sec: a.cap, text: "Discussed", done: true, note: "Agreed" }, { id: "b", sec: a.cap, text: "Not yet", note: "half" });
  a.items[0].done = true; a.items[0].note = "fine";
  a.marks = { t2: { done: true }, t5: { note: "later", sec: a.sections[0].id } };
  a.minutes = { summary: "S", actions: [] };
  const tasks = { t2: { id: "t2", title: "Raise hiring", status: "next", contexts: ["sam"] }, t5: { id: "t5", title: "Later", status: "next", contexts: ["sam"] } };
  const r = C.finish(a, { tasks, people: [{ id: "p1", name: "Sam" }] }, { now: 99, date: "2026-12-10", id, complete: true });
  const rec = r.agenda.history[0];
  assert.equal(rec.date, "2026-12-10"); assert.equal(rec.items.length, 6); assert.equal(rec.minutes.summary, "S", "the minutes go into the record");
  assert.deepEqual(rec.items.filter(i => i.done).map(i => i.text).sort(), ["Anything I could do better?", "Discussed", "Raise hiring"]);
  assert.ok(rec.items.find(i => i.text === "Discussed").note === "Agreed");
  assert.deepEqual(r.agenda.items.map(i => i.text), ["Anything I could do better?", "Progress on growth goals", "Not yet"]);
  assert.ok(!r.agenda.items[0].done && !r.agenda.items[0].note, "a standing item stays, ticked off and emptied");
  assert.equal(r.agenda.items[2].note, "half", "an undiscussed item keeps its note");
  assert.deepEqual(r.complete, ["t2"]); assert.deepEqual(r.uncontext, []);
  assert.deepEqual(r.agenda.marks, { t5: { note: "later", sec: a.sections[0].id } });
  assert.equal(r.agenda.next, "2026-12-17"); assert.equal(r.agenda.minutes, undefined); assert.equal(r.agenda.updatedAt, 99);
  const r2 = C.finish(a, { tasks, people: [{ id: "p1", name: "Sam" }] }, { now: 99, date: "2026-12-10", id, complete: false });
  assert.deepEqual(r2.uncontext, ["t2"], "without completing, the @context comes off instead");
  const o = C.instantiate(tpl, { id, now: 1, kind: "oneoff", name: "Offsite" });
  assert.equal(C.finish(o, { tasks: {} }, { now: 2, date: "2026-12-10", id }).agenda.closed, true, "a one-off meeting is closed");
  const h = Object.assign({}, a, { history: Array.from({ length: 120 }, (_, i) => ({ id: "h" + i, items: [] })) });
  assert.equal(C.finish(h, { tasks: {} }, { now: 2, date: "2026-12-10", id }).agenda.history.length, C.MAX_HISTORY);
});

ok("AGC-04 templates: from an agenda, and the outline format round trip", () => {
  const a = C.instantiate(tpl, { id, now: 1, kind: "person", name: "Sam", personId: "p1" }); a.items.push({ id: "z", sec: a.sections[0].id, text: "One-off" });
  const t = C.toTemplate(a, "My 1:1", "u1");
  assert.equal(t.cap, 1); assert.deepEqual(t.sections.map(s => s.items), [[], [], ["Anything I could do better?"], ["Progress on growth goals"]]);
  const text = "Wins\n- Shout-outs\n\n  Blockers  \n- \n* Escalations\nDecisions";
  const secs = C.parseOutline(text);
  assert.deepEqual(secs, [{ title: "Wins", items: ["Shout-outs"] }, { title: "Blockers", items: ["Escalations"] }, { title: "Decisions", items: [] }]);
  assert.deepEqual(C.parseOutline(C.formatOutline(secs)), secs);
  assert.deepEqual(C.parseOutline("- lone"), [{ title: "Topics", items: ["lone"] }]);
});

ok("AGC-05 the published Markdown: tasks' title and status only, outcomes of talking points, minutes without the transcript", () => {
  const a = C.instantiate(C.BUILTINS().find(t => t.id === "b:simple"), { id, now: 1, kind: "meeting", name: "Board" }); a.next = "2026-12-17";
  a.items.push({ id: "q", sec: a.cap, text: "Budget\n# heading", done: true, note: "Approved" }, { id: "w", sec: a.cap, task: "t1", note: "TASK-OUTCOME" }, { id: "e", sec: a.cap, task: "t2" });
  a.minutes = { summary: "We met.", actions: [{ title: "Old title", task: "t1" }, { title: "Lost", task: "zz" }], transcript: "RAW TRANSCRIPT" };
  const tasks = { t1: { id: "t1", title: "Send pack", status: "waiting", notes: "PRIVATE-NOTE", due: "2026-12-12" }, t2: { id: "t2", title: "Space task", status: "next", workspaceId: "sp1" } };
  const md = C.markdown(a, { tasks, status: s => ({ waiting: "Waiting for" })[s] || s, skip: t => t.workspaceId === "sp1" });
  assert.ok(md.includes("*Next session: 2026-12-17*"));
  assert.ok(md.includes("- [x] Budget # heading — *Approved*"), md);
  assert.ok(md.includes("- [ ] **Send pack** · Waiting for"));
  assert.ok(!/PRIVATE-NOTE|TASK-OUTCOME|2026-12-12|Space task|RAW TRANSCRIPT/.test(md), "no notes, no outcome against a task, no other fields, no shared-space task, no transcript");
  assert.ok(md.includes("## Minutes") && md.includes("We met.") && md.includes("- Send pack · Waiting for") && md.includes("- Lost"));
  a.pubTx = true; assert.ok(C.markdown(a, { tasks }).includes("> RAW TRANSCRIPT"), "the transcript only when pubTx is on");
});

ok("AGC-06 transcript files: WebVTT voices and tags, SubRip speakers, plain text", () => {
  const vtt = "WEBVTT\n\nNOTE exported\n\n1\n00:00:01.000 --> 00:00:03.000 align:start\n<v Sam Lee>Hello &amp; <b>welcome</b></v>\n\n00:00:03.500 --> 00:00:05.000\n<v Sam Lee>to the sync</v>\n\n00:01:05.000 --> 00:01:07.000\n<v.loud Ana>Budget is fine</v>\n";
  assert.equal(C.parseTranscript(vtt, "call.vtt"), "Sam Lee: Hello & welcome to the sync\nAna: Budget is fine");
  const srt = "1\r\n00:00:01,000 --> 00:00:02,000\r\nSam: Hi there\r\n\r\n2\r\n00:00:02,000 --> 00:00:03,000\r\nSam: <i>second</i> line\r\n\r\n3\r\n00:00:04,000 --> 00:00:05,000\r\nAna: Yes\r\n";
  assert.equal(C.parseTranscript(srt, "x.srt"), "Sam: Hi there second line\nAna: Yes");
  assert.equal(C.parseTranscript("Plain\u0007 notes\n\n\n\nmore", "t.txt"), "Plain notes\n\nmore");
  assert.equal(C.parseTranscript("﻿WEBVTT\n\n00:00.000 --> 00:01.000\nNo speaker\n", ""), "No speaker");
});

ok("AGC-07 drafted minutes: hostile or malformed model JSON is rejected or cleaned and capped", () => {
  const a = C.instantiate(tpl, { id, now: 1, kind: "person", name: "Sam Lee", personId: "p1" });
  const view = C.viewItems(a, { tasks: {}, people });
  const { context, keys } = C.minutesContext(a, view, { title: "Sam Lee", who: "Sam Lee", people });
  assert.ok(/i1 \| Feedback \| Anything I could do better\?/.test(context) && /People I know: Sam Lee, Ana/.test(context));
  assert.throws(() => C.cleanMinutes(null, { keys, people })); assert.throws(() => C.cleanMinutes([1], { keys, people })); assert.throws(() => C.cleanMinutes({ summary: 5, items: "x" }, { keys, people }), /empty/);
  const raw = { summary: "<script>x</script>‮" + "s".repeat(5000), items: [{ key: "i1", discussed: true, outcome: "Yes" }, { key: "i1", discussed: true }, { key: "i99", discussed: true }, { key: "i2", discussed: "true", outcome: { a: 1 } }, null],
    topics: ["New topic", "", 7, ...Array(40).fill("t")], actions: [{ title: "Send the deck", owner: "sam lee", due: "2026-02-30", item: "i2" }, { title: "Book room", owner: "Me", due: "2026-12-20" }, { title: "Ask Bob", owner: "Bob" }, { title: "" }, "x", ...Array(50).fill({ title: "Many" })] };
  const m = C.cleanMinutes(raw, { keys, people });
  assert.equal(m.summary.length, 4000); assert.ok(!m.summary.includes("‮"), "direction marks are removed (the page escapes the rest)");
  assert.deepEqual(m.items.map(x => [x.key, x.discussed, x.outcome]), [[keys.get("i1"), true, "Yes"], [keys.get("i2"), false, ""]], "unknown and repeated keys dropped, only true counts as discussed");
  assert.equal(m.topics.length, 20); assert.equal(m.topics[0], "New topic");
  assert.equal(m.actions.length, 30);
  assert.deepEqual(m.actions[0], { title: "Send the deck", owner: "Sam Lee", due: null, item: keys.get("i2") }, "a known owner by name; an impossible date dropped");
  assert.deepEqual(m.actions[1], { title: "Book room", owner: "", due: "2026-12-20", item: null }, "me");
  assert.equal(m.actions[2].owner, ""); assert.equal(m.actions[2].said, "Bob", "an unknown owner is offered to me, with the name said");
});

ok("AGC-08 agendas sync: synced settings keys merged per agenda by updatedAt, deletes kept", () => {
  assert.ok(SM.SYNC_KEYS.includes("agendas") && SM.SYNC_KEYS.includes("agendaTemplates"));
  assert.ok(!SM.skippedKeys({}).includes("agendas"), "in no optional sync group");
  const A = { id: "a1", updatedAt: 10, name: "Sam", sections: [] }, B = { id: "a2", updatedAt: 10, name: "Board", sections: [] };
  const snap = (agendas, at, dev) => SM.buildSnapshotFrom({ tasks: {}, projects: {}, settings: { agendas } }, { deviceId: dev, settingsTrack: { agendas: { hash: "x", stamp: 1, ids: [] } } }, at).snapshot;
  const s1 = snap([A, Object.assign({}, B, { name: "Board v2", updatedAt: 30 })], 40, "d1");
  const s2 = snap([Object.assign({}, A, { name: "Sam (edited)", updatedAt: 20 }), B, { id: "a3", updatedAt: 25, name: "New", sections: [] }], 41, "d2");
  const m = SM.mergeSnapshots(s1, s2, { now: 50 }).snapshot.settings.agendas;
  assert.deepEqual(m.map(x => x.name).sort(), ["Board v2", "New", "Sam (edited)"], "each agenda's newest copy wins");
});

console.log(`agenda-core.test.js: ${n} checks passed`);
