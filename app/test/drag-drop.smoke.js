/* The shared drag-and-drop helper dragDrop (js/core/ui-helpers.js, FEA-06) in the real page, with synthetic drag events on
   elements the test adds. Test ids DD-xx.
   Run: node app/test/drag-drop.smoke.js   (ONLY=DD-01 runs a subset)
   Network is blocked. The users of the helper keep their own smokes: views-extra (planner), org-extra (tags and
   perspectives), r10-views (areas), objects (objects kanban). */
"use strict";
const { suite } = require("./smoke-lib.js"); // the shared runner: blocked network, page errors fail a case
const S_ = suite("drag-drop smoke");
/** A playground: two sources and three targets (one refuses), ddLog (what the helper called) and fire(type, id) → event. */
const playground = () => {
  document.body.insertAdjacentHTML("beforeend", '<div id="dd"><b id="s1" draggable="true" data-dd-src="a">A</b><b id="s2" draggable="true" data-dd-src="b"><i id="s2i">B</i></b>'
    + '<p id="t1" data-dd-dst="1">1</p><p id="t2" data-dd-dst="2">2</p><p id="t3" data-dd-dst="no">3</p><p id="off">off</p></div>');
  window.ddLog = []; window.ddDT = null;
  window.fire = (type, id, x) => { const dt = window.ddDT || (window.ddDT = new DataTransfer()); const e = new DragEvent(type, Object.assign({ bubbles: true, cancelable: true, dataTransfer: dt }, x || {})); document.getElementById(id).dispatchEvent(e); if (type === "dragend") window.ddDT = null; return { prevented: e.defaultPrevented }; };
  window.has = (id, c) => document.getElementById(id).classList.contains(c);
};
const T = (id, fn) => S_.T(id, async ({ ev, ok }) => { await ev(playground); await fn({ ev, ok }); });
const basic = extra => `dragDrop(Object.assign({ src: "[data-dd-src]", dst: "[data-dd-dst]", over: ["dd-over"], start: el => el.dataset.ddSrc,
  ok: (k, el) => el.dataset.ddDst !== "no", drop: (k, el) => ddLog.push("drop " + k + " " + el.id), miss: () => ddLog.push("miss"), end: (k, d) => ddLog.push("end " + k + (d ? " dropped" : "")) }, ${extra || "{}"}))`;

S_.run(async () => {
  /* DD-01 a drag from a source (or a child of one) onto a target: the key goes on the drag data as text/plain with the
     prefix, dragover over a target is taken and marks it, a drop calls drop(key, target) once, and the marks are gone */
  await T("DD-01", async ({ ev, ok }) => {
    await ev(basic('{ pre: "x:" }'));
    const r = await ev(() => { fire("dragstart", "s2i"); const data = ddDT.getData("text/plain"); const o = fire("dragover", "t1"); return { data, prev: o.prevented, mark: has("t1", "dd-over") }; });
    ok(r.data === "x:b", "dragstart sets the prefixed key as text/plain (got " + r.data + ")"); // a synthetic DataTransfer keeps effectAllowed "none" outside a real drag
    ok(r.prev && r.mark, "dragover on a target is taken (preventDefault) and marked");
    const d = await ev(() => { fire("dragover", "t2"); const moved = !has("t1", "dd-over") && has("t2", "dd-over"); const o = fire("drop", "t2"); const late = fire("dragover", "t1").prevented || has("t1", "dd-over"); fire("dragend", "s2"); return { moved, late, prev: o.prevented, log: ddLog.join("|"), left: document.querySelectorAll(".dd-over").length }; });
    ok(d.moved, "moving to another target moves the mark");
    ok(d.prev && d.log === "drop b t2|end b dropped", "the drop calls drop(key, target) once, then end(key, true) at dragend (got " + d.log + ")");
    ok(!d.late, "after the drop, a dragover is not taken until the next dragstart");
    ok(d.left === 0, "no hover marks are left");
  });

  /* DD-02 a target that refuses (ok false) and a drop elsewhere: no preventDefault, no mark, miss() runs, then a later drag
     works again; a drag that ends without a drop calls end(key, false) */
  await T("DD-02", async ({ ev, ok }) => {
    await ev(basic());
    const r = await ev(() => { fire("dragstart", "s1"); const o = fire("dragover", "t3"); const o2 = fire("dragover", "off"); const d = fire("drop", "off"); fire("dragend", "s1"); return { prev: o.prevented || o2.prevented || d.prevented, mark: has("t3", "dd-over"), log: ddLog.join("|") }; });
    ok(!r.prev && !r.mark, "a refused target and a non-target are not taken or marked");
    ok(r.log === "miss|end a dropped", "a drop off the targets calls miss(), then end(key, true) (got " + r.log + ")");
    const e = await ev(() => { ddLog.length = 0; fire("dragstart", "s1"); fire("dragover", "t1"); fire("dragleave", "t1"); const left = has("t1", "dd-over"); fire("dragend", "s1"); return { left, log: ddLog.join("|"), marks: document.querySelectorAll(".dd-over").length }; });
    ok(!e.left, "dragleave takes the mark off");
    ok(e.log === "end a" && e.marks === 0, "a drag ended without a drop calls end(key, false) and clears the marks");
  });

  /* DD-03 options: busy sets S.dragging for the length of the drag; types sets each type; mark picks the class; start
     returning null ignores the drag; drag events with no drag of this helper running do nothing */
  await T("DD-03", async ({ ev, ok }) => {
    await ev(basic('{ busy: true, types: ["text/plain", "application/x-dd"], over: ["dd-a", "dd-b"], mark: el => (el.id === "t1" ? "dd-a" : "dd-b"), start: el => (el.id === "s1" ? null : el.dataset.ddSrc) }'));
    const r = await ev(() => {
      const idle = fire("dragover", "t1").prevented; fire("drop", "t1"); const idleLog = ddLog.length;
      fire("dragstart", "s1"); const ign = !S.dragging && !fire("dragover", "t1").prevented; fire("dragend", "s1");
      fire("dragstart", "s2"); const busy = S.dragging, both = ddDT.getData("application/x-dd") === "b" && ddDT.getData("text/plain") === "b";
      fire("dragover", "t1"); const a = has("t1", "dd-a"); fire("dragover", "t2"); const b2 = has("t2", "dd-b") && !has("t1", "dd-a"); fire("drop", "t2"); const after = S.dragging; fire("dragend", "s2");
      return { idle, idleLog, ign, busy, both, a, b2, after, log: ddLog.join("|") };
    });
    ok(!r.idle && r.idleLog === 0, "with no drag running, dragover and drop do nothing");
    ok(r.ign, "start returning null ignores that drag");
    ok(r.busy && !r.after, "busy: S.dragging is true during the drag and false after the drop");
    ok(r.both, "types: the key is set as each type");
    ok(r.a && r.b2, "mark picks the hover class; the other is cleared");
    ok(r.log === "drop b t2|end b dropped", "the drop still lands");
  });

  /* DD-04 cap and stop: capture-phase listeners run before a target's own listener, and stop keeps a later document
     listener from seeing the taken dragover and drop */
  await T("DD-04", async ({ ev, ok }) => {
    await ev(basic("{ cap: true, stop: true }"));
    const r = await ev(() => {
      const seen = []; document.getElementById("t1").addEventListener("dragover", () => seen.push("target:" + document.querySelectorAll(".dd-over").length));
      document.addEventListener("dragover", () => seen.push("later"), true); document.addEventListener("drop", () => seen.push("later-drop"), true);
      fire("dragstart", "s1"); fire("dragover", "t1"); fire("drop", "t1"); fire("dragend", "s1"); return seen.join("|") + " / " + ddLog.join("|");
    });
    ok(r === " / drop a t1|end a dropped", "a taken dragover and drop stop there (got " + r + ")");
  });

  /* DD-05 a target chosen by a function of the drop target and the key, and a mark that places its own classes ("" adds
     nothing to the target): the drag of b goes to the next target along */
  await T("DD-05", async ({ ev, ok }) => {
    await ev(basic('{ dst: (t, k) => (t.closest("[data-dd-dst]") ? document.getElementById(k === "b" ? "t2" : "t1") : null), mark: (el, e, k) => { document.getElementById("t3").classList.add("dd-over"); return k === "b" ? "" : "dd-over"; } }'));
    const r = await ev(() => { fire("dragstart", "s2"); fire("dragover", "t1"); const m = [has("t1", "dd-over"), has("t2", "dd-over"), has("t3", "dd-over")].join(); fire("drop", "t1"); fire("dragend", "s2"); return { m, log: ddLog.join("|"), left: document.querySelectorAll(".dd-over").length }; });
    ok(r.m === "false,false,true", "mark placed its own class and nothing went on the target (got " + r.m + ")");
    ok(r.log === "drop b t2|end b dropped" && r.left === 0, "the drop lands on the target the function chose, and the marks are cleared");
  });
});
