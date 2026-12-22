/* Features the industry-standard tools document that Trellis lacked (docs/benchmarks/GAPS-INDUSTRY.md, 2026-12), ids IG-xx,
   one per row built: IG-01 the velocity chart on the Cycles page (row T2). Each check failed before its change. Runs in any
   engine (TRELLIS_BROWSER, through docs-lib.js). Covers js/plane/plane-pages.js (velocity).
   Run: node test/industry-gaps.smoke.js */
"use strict";
const { harness } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const H = harness("industry-gaps.smoke.js");
const { T } = H;

H.run(async () => {
  /* IG-01: the Cycles page shows a Velocity card for a scope with two or more finished cycles: one bar per cycle, oldest
     first, in estimate points when any cycle completed some (else tasks), with the average of the last three; a scope with
     one finished cycle gets no card; a bar opens its cycle. */
  await T("IG-01", async ({ p, ev, ok }) => {
    await ev(() => {
      const day = n => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10); };
      const mk = (id, name, from, to, pts, projectId) => { S.settings.cycles = (S.settings.cycles || []).concat([{ id, name, start: day(from), end: day(to), projectId: projectId || null }]); pts.forEach((e, i) => { const t = createTask({ title: name + " " + i, status: "next" }); t.cycleId = id; t.points = e; if (i < pts.length - 1 || name === "S3") completeTask(t.id); else saveTask(t); }); };
      const pj = createProject({ name: "Solo" });
      mk("c1", "S1", -40, -31, [3, 5, 8]); mk("c2", "S2", -30, -21, [2, 2, 1]); mk("c3", "S3", -20, -11, [5, 5]); mk("c4", "S4", -10, -1, [8, 3, 13, 1]); mk("c5", "Now", 0, 9, [1]);
      mk("p1", "Only", -10, -1, [1, 1], pj.id);
      saveSettings(); Plane.freezeSnapshots && Plane.freezeSnapshots();
    });
    await ev(() => go("cycles")); await p.waitForSelector(".pl-vel", { timeout: 10000 }).catch(() => {}); await settle(p);
    const v = await ev(() => [...document.querySelectorAll(".pl-vel")].map(c => ({ scope: c.dataset.plVel, bars: [...c.querySelectorAll(".pl-vel-b")].map(b => b.querySelector("small").textContent + "=" + b.querySelector("span").textContent), avg: c.querySelector(".pl-vel-avg").textContent, unit: c.querySelector(".pl-card-h .muted").textContent })));
    ok(v.length === 1 && v[0].scope === "", "one card: the scope with a single finished cycle gets none: " + JSON.stringify(v.map(x => x.scope)));
    ok(v[0] && v[0].bars.join() === "S1=8,S2=4,S3=10,S4=24", "one bar per finished cycle, oldest first, with the points it completed: " + (v[0] && v[0].bars.join()));
    ok(v[0] && /Points/.test(v[0].unit) && /last 3: 12\.7/.test(v[0].avg), "counted in points, with the average of the last three: " + (v[0] && v[0].avg));
    ok(await ev(() => { const x = Plane._velocity([{ id: "a", name: "A", end: "2026-01-02", snapshot: { done: 4, pointsDone: 0 } }, { id: "b", name: "B", end: "2026-01-01", snapshot: { done: 2, pointsDone: 0 } }]); return !x.points && x.rows.map(r => r.name + r.v).join() === "B2,A4" && x.avg === 3; }), "without points it counts completed tasks");
    await p.click('.pl-vel-b[data-route="cycle-c3"]'); await settle(p);
    ok(await ev(() => S.route === "cycle-c3"), "a bar opens its cycle");
  });
});
