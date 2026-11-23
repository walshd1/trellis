/* Realistic large dataset for the performance benchmark (test/perf-app.js, scripts/perf.js). Deterministic (seeded PRNG):
 *   10,000 tasks across 50 projects (one project holds 2,000 tasks) with tags, contexts, repeats, checklists, notes,
 *   due / planned dates and one year of tracked time (task.tsd);
 *   5,000 slip-box notes (Zettelkasten pages, js/notes/zettel.js) with ~15,000 [[ID Title]] links; 500 document pages.
 * Works in Node (module.exports) and in the page (window.PerfData) so the benchmark can generate the data in the browser.
 * Run: node test/perf-data.js   prints the sizes. */
"use strict";
(function (root) {
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  const WORDS = ("plan review draft email call budget design report meeting invoice quarterly roadmap client launch fix update write research " +
    "prepare send check order book schedule clean organise backup migrate deploy test refactor interview hire onboard renew contract tax " +
    "garden kitchen car insurance doctor dentist school travel visa passport flight hotel gift birthday party groceries laundry paint").split(" ");
  const TAGS = ["work", "home", "urgent", "deep", "quick", "admin", "finance", "health", "family", "errand", "reading", "writing", "code", "design",
    "ops", "sales", "legal", "hr", "travel", "garden", "car", "house", "learning", "music", "sport", "kids", "friends", "q1", "q2", "q3", "q4",
    "idea", "blocked", "followup", "review", "low-energy", "high-energy", "phone", "online", "weekend"];
  const CTX = ["home", "office", "phone", "computer", "errands", "online", "agenda", "anywhere", "work/meetings", "work/desk"];
  const TOPICS = ["Attention", "Habits", "Memory", "Writing", "Learning", "Systems", "Feedback", "Incentives", "Complexity", "Emergence",
    "Trust", "Language", "Craft", "Practice", "Creativity", "Focus", "Networks", "Markets", "Evolution", "Ethics", "Design", "Time", "Energy", "Cities"];
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  /** opts: {seed, now (Date), tasks, projects, bigProject, notes, links, pages}. Returns {tasks, projects, pages, settings, stats}. */
  function generate(opts) {
    const o = Object.assign({ seed: 11, now: new Date(2026, 10, 17, 9, 0), tasks: 10000, projects: 50, bigProject: 2000, notes: 5000, links: 15000, pages: 500 }, opts || {});
    const r = rng(o.seed); const pick = a => a[Math.floor(r() * a.length)]; const int = (a, b) => a + Math.floor(r() * (b - a + 1));
    const now = o.now; const T0 = now.getTime(); const day = 864e5;
    const dayStr = off => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off); return ymd(d); };
    const sentence = (a, b) => { const n = int(a, b); const w = []; for (let i = 0; i < n; i++) w.push(pick(WORDS)); const s = w.join(" "); return s[0].toUpperCase() + s.slice(1); };
    const para = n => { const out = []; for (let i = 0; i < n; i++) out.push(sentence(8, 18) + "."); return out.join(" "); };
    let idn = 0; const id = p => p + (++idn).toString(36) + "x" + Math.floor(r() * 1e6).toString(36);

    const areas = [];
    for (let i = 0; i < 6; i++) areas.push({ id: id("ar"), name: ["Work", "Home", "Health", "Learning", "Side project", "Finance"][i], color: ["#2C6A55", "#3570C6", "#CF3E33", "#DA7B12", "#8B5CF6", "#0EA5E9"][i], updatedAt: T0 - day });
    const projects = {}; const plist = [];
    for (let i = 0; i < o.projects; i++) {
      const p = { id: id("pr"), name: i === 0 ? "Big migration" : sentence(1, 3), status: i % 17 === 16 ? "someday" : "active", areaId: areas[i % areas.length].id,
        color: null, order: i, createdAt: T0 - 400 * day, updatedAt: T0 - int(1, 100) * day, notes: i % 3 ? "" : para(2), sections: [] };
      if (i < 10) p.sections = [0, 1, 2].map(k => ({ id: id("se"), title: ["Backlog", "This week", "Later"][k], order: k }));
      projects[p.id] = p; plist.push(p);
    }
    const big = plist[0];
    const tasks = {};
    const STATUS = [["inbox", 3], ["next", 35], ["waiting", 4], ["someday", 8], ["reference", 2], ["done", 48]];
    const stTotal = STATUS.reduce((a, s) => a + s[1], 0);
    const status = () => { let x = r() * stTotal; for (const [s, w] of STATUS) { if ((x -= w) < 0) return s; } return "next"; };
    let tracked = 0, tsdEntries = 0;
    for (let i = 0; i < o.tasks; i++) {
      const st = status();
      const proj = i < o.bigProject ? big : st === "inbox" ? null : r() < 0.85 ? plist[1 + Math.floor(r() * (plist.length - 1))] : null;
      const created = T0 - int(1, 365) * day - int(0, 86399) * 1000;
      const t = { v: 2, id: id("t"), title: sentence(2, 7), notes: "", status: proj && st === "inbox" ? "next" : st, cancelled: false, projectId: proj ? proj.id : null,
        sectionId: proj && proj.sections.length && r() < 0.7 ? pick(proj.sections).id : null, areaId: proj ? null : r() < 0.3 ? pick(areas).id : null,
        contexts: r() < 0.6 ? [pick(CTX)] : [], tags: [], priority: r() < 0.5 ? 0 : int(1, 5), energy: r() < 0.3 ? pick(["low", "medium", "high"]) : null, assignee: "",
        estimate: r() < 0.4 ? pick([5, 10, 15, 30, 45, 60, 90, 120]) : null, start: null, due: null, end: null, reviewAt: null, relStart: null, recurrence: null,
        reminders: [], firedKeys: {}, calEvents: {}, remindMode: "default", nagMin: 0, steps: [], taskMode: "task", links: [], focused: r() < 0.02, starred: r() < 0.05,
        myDay: null, location: "", color: null, percent: 0, pushCount: 0, timeSpent: 0, order: i,
        createdAt: created, updatedAt: created + int(0, 30) * day, completedAt: null, archivedAt: null, deletedAt: null };
      if (t.updatedAt > T0) t.updatedAt = T0 - 1000;
      const nt = int(0, 3); for (let k = 0; k < nt; k++) { const g = pick(TAGS); if (!t.tags.includes(g)) t.tags.push(g); }
      if (r() < 0.4) t.notes = "## " + sentence(2, 4) + "\n\n" + para(int(1, 4)) + (r() < 0.3 ? "\n\n- " + sentence(2, 5) + "\n- " + sentence(2, 5) : "") + (r() < 0.2 ? "\n\nSee https://example.com/" + pick(WORDS) : "");
      if (r() < 0.2) { const n = int(3, 7); for (let k = 0; k < n; k++) t.steps.push({ id: id("s"), text: sentence(2, 5), done: r() < 0.4 }); }
      if (r() < 0.32) t.due = dayStr(int(-120, 180)) + (r() < 0.25 ? "T" + pad(int(7, 19)) + ":" + pick(["00", "15", "30", "45"]) : "");
      if (r() < 0.08) t.start = dayStr(int(-30, 60));
      if (r() < 0.05) t.planned = dayStr(int(-5, 20));
      if (r() < 0.06 && t.status !== "done") {
        t.recurrence = pick([{ freq: "day", interval: 1 }, { freq: "week", interval: 1, byDay: [int(0, 6)] }, { freq: "month", interval: 1, byMonthDay: [int(1, 28)] }, { freq: "week", interval: 2 }]);
        t.recurrence = Object.assign({ strategy: r() < 0.5 ? "strict" : "fluid", ends: { type: "never" } }, t.recurrence);
        if (!t.due) t.due = dayStr(int(-3, 14));
      }
      if (t.status === "done") { t.completedAt = Math.min(T0 - 1000, created + int(0, 60) * day); t.updatedAt = Math.max(t.updatedAt, t.completedAt); }
      if (r() < 0.3) { // one year of tracked time
        const tsd = {}; const n = int(1, 25);
        for (let k = 0; k < n; k++) { const d = dayStr(-int(0, 364)); tsd[d] = (tsd[d] || 0) + int(5, 180) * 60; }
        t.tsd = tsd; t.timeSpent = Math.round(Object.values(tsd).reduce((a, b) => a + b, 0) / 60); t.tsdAt = T0 - int(0, 300) * day; tracked++; tsdEntries += Object.keys(tsd).length;
      }
      tasks[t.id] = t;
    }
    // subtasks inside the big project: every 10th task gets 2–4 children
    const bigIds = Object.keys(tasks).slice(0, o.bigProject);
    for (let i = 0; i + 4 < bigIds.length; i += 10) {
      const parent = tasks[bigIds[i]]; const kids = bigIds.slice(i + 1, i + 1 + int(2, 4));
      parent.relations = kids.map(k => ({ kind: "subtask", taskId: k }));
      kids.forEach(k => { tasks[k].relations = [{ kind: "parenttask", taskId: parent.id }]; });
    }

    const pages = {};
    const box = { id: id("pg"), title: "Slip box", body: "", parentId: null, order: 0, icon: "🗃️", cover: null, full: false, locked: false, favorite: false, createdAt: T0 - 400 * day, updatedAt: T0 - 400 * day, deletedAt: null, zk: { box: true } };
    pages[box.id] = box;
    const docRoots = [];
    for (let i = 0; i < o.pages; i++) {
      const parentId = i < 20 ? null : pick(docRoots).id;
      const g = { id: id("pg"), title: sentence(1, 4), body: "# " + sentence(2, 4) + "\n\n" + para(int(2, 6)) + "\n\n## " + sentence(1, 3) + "\n\n" + para(int(1, 4)) + "\n\n- [ ] " + sentence(2, 5) + "\n- [x] " + sentence(2, 5),
        parentId, order: i, icon: "", cover: null, full: false, locked: false, favorite: i < 3, createdAt: T0 - int(1, 300) * day, updatedAt: T0 - int(0, 100) * day, deletedAt: null };
      pages[g.id] = g; if (i < 60) docRoots.push(g);
    }
    // slip-box notes: timestamp IDs, typed, linked with [[ID Title]] (about links/notes per note)
    const zn = [];
    const start = new Date(2024, 0, 1, 8, 0).getTime();
    for (let i = 0; i < o.notes; i++) {
      const d = new Date(start + i * 7 * 60000 * 13); // spread over ~2 years
      const zid = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`;
      const title = pick(TOPICS) + " " + sentence(1, 3).toLowerCase() + " " + i;
      const type = i % 10 < 1 ? "fleeting" : i % 10 < 3 ? "literature" : i % 50 === 7 ? "structure" : "permanent";
      const p = { id: id("pg"), title, body: "", parentId: box.id, order: i, icon: "", cover: null, full: false, locked: false, favorite: false,
        createdAt: d.getTime(), updatedAt: d.getTime() + int(0, 30) * day, deletedAt: null, zk: { id: zid, type, tags: r() < 0.6 ? [pick(TOPICS).toLowerCase()] : undefined } };
      if (!p.zk.tags) delete p.zk.tags;
      if (type === "literature") p.zk.src = { author: sentence(1, 2), title: sentence(2, 5), year: String(int(1950, 2025)) };
      zn.push(p); pages[p.id] = p;
    }
    const per = o.links / Math.max(1, zn.length); let links = 0;
    zn.forEach((p, i) => {
      const n = Math.max(0, Math.round(per + (r() - 0.5) * 2)); const parts = [para(int(1, 3))];
      for (let k = 0; k < n; k++) { const q = zn[r() < 0.5 ? Math.max(0, i - int(1, 40)) : Math.floor(r() * zn.length)]; if (q === p) continue; parts.push(`${sentence(3, 8)} [[${q.zk.id} ${q.title}]].`); links++; }
      if (r() < 0.3) parts.push("#" + pick(TOPICS).toLowerCase() + " " + sentence(3, 6) + ".");
      if (r() < 0.2) parts.push("Mentions " + zn[Math.floor(r() * zn.length)].title + " without a link.");
      p.body = parts.join("\n\n");
    });

    const settings = { zk: { on: true, idStyle: "time", wordLimit: 0 }, areas, quickAddMode: "mindwtr", weekStart: 1 };
    return { tasks, projects, pages, settings, stats: { tasks: Object.keys(tasks).length, projects: plist.length, bigProject: big.id, bigProjectTasks: o.bigProject, notes: zn.length, links, docPages: o.pages, tracked, tsdEntries } };
  }
  const api = { generate, rng };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PerfData = api;
  if (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) {
    const t0 = Date.now(); const d = generate(); const json = JSON.stringify({ tasks: d.tasks, projects: d.projects, pages: d.pages, settings: d.settings });
    console.log(JSON.stringify(d.stats), "generated in", Date.now() - t0, "ms;", (json.length / 1048576).toFixed(1), "MB as JSON");
  }
})(typeof window !== "undefined" ? window : globalThis);
