/* The oldest stored format in the page: a library saved under trellis-tasks-v1 by the first app migrates to schema 2
 * (Engine.migrateAll through js/core/core-persist.js: record versions, due times, priorities, recurrence, areas, default
 * views); the examples button fills a fresh profile; a 400 px phone in dark mode has no horizontal overflow.
 * Run: NODE_PATH=<repo>/node_modules node app/test/final.smoke.js */
const { browserType: chromium, saveShot } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require('path');
const assert = require('node:assert/strict');
let checks = 0; const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const url = 'file://' + path.resolve(__dirname, '../index.html');
  // seed v1-format data as the old app stored it
  await p.goto(url); await p.waitForTimeout(300);
  await p.evaluate(() => {
    localStorage.setItem('trellis-tasks-v1', JSON.stringify({
      tasks: { a: { id: 'a', title: 'Old weekly task', status: 'next', due: '2026-11-20', dueTime: '17:00', priority: 1, labels: ['finance'], repeat: { every: 1, unit: 'week' }, remindAt: '2026-11-20T16:00', waitingOn: '', energy: 'med', bucket: 'Doing', projectId: 'p', contexts: ['home'], steps: [], createdAt: 1, focusMin: 25 },
               b: { id: 'b', title: 'Old waiting', status: 'waiting', waitingOn: 'Sam', priority: 4, labels: [], contexts: [], steps: [], createdAt: 2 } },
      projects: { p: { id: 'p', name: 'Kitchen refresh', area: 'Home', color: '#2C6A55', buckets: ['To do', 'Doing', 'Done'], view: 'kanban', status: 'active', createdAt: 1 } },
      settings: { labels: [{ name: 'finance', color: '#A8901A' }], dailyGoal: 5, log: {} }
    }));
  });
  await p.reload(); await p.waitForTimeout(800);
  const m = await p.evaluate(() => ({ a: S.tasks.a, b: S.tasks.b, p: S.projects.p, areas: S.settings.areas, schema: S.settings.schema }));
  console.log('migrated task:', m.a.v, m.a.due, m.a.priority, m.a.tags, m.a.recurrence && m.a.recurrence.freq, m.a.reminders.length, m.a.energy, m.a.timeSpent);
  console.log('waiting assignee:', m.b.assignee, ' project area:', m.areas.map(x => x.name), ' views:', m.p.views.map(v => v.kind).join(','), ' schema', m.schema);
  // the v1 data migrated to the current shape (core/migrate)
  eq([m.a.v, m.a.due, m.a.priority, m.a.tags], [2, '2026-11-20T17:00', 4, ['finance']], 'v1 task: record version, due with its time, priority 1 → 4, labels → tags');
  eq([m.a.recurrence && m.a.recurrence.freq, m.a.reminders.length, m.a.energy, m.a.timeSpent], ['week', 1, 'medium', 25], 'v1 task: repeat → recurrence, remindAt → a reminder, energy med → medium, focusMin → timeSpent');
  eq([m.b.assignee, m.b.status], ['Sam', 'waiting'], 'v1 waitingOn → assignee');
  eq(m.areas.map(x => x.name), ['Home'], 'the project area becomes a settings area');
  eq(m.p.views.map(v => v.kind).join(','), 'list,gantt,table,kanban', 'the project gets the default views');
  eq(m.schema, 2, 'settings schema');
  await p.evaluate(() => { location.hash = 'project-p'; }); await p.waitForTimeout(400);
  await p.evaluate(() => { location.hash = 'focus'; }); await p.waitForTimeout(300);
  // fresh profile with examples for the visual check
  await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(600);
  await p.evaluate(() => { location.hash = 'inbox'; }); await p.waitForTimeout(300);
  await p.click('[data-act="examples"]'); await p.waitForTimeout(500);
  const examples = await p.evaluate(() => Object.keys(S.tasks).length);
  eq(examples > 0, true, 'the examples button fills a fresh profile');
  await p.evaluate(() => { S.alerts = []; renderAlerts(); location.hash = 'focus'; }); await p.waitForTimeout(500);
  await saveShot(p, 'final-focus.png');
  const ph = await b.newPage({ viewport: { width: 400, height: 860 }, colorScheme: 'dark' });
  ph.on('pageerror', e => errs.push('phone: ' + e.message));
  await ph.goto(url + '#focus'); await ph.waitForTimeout(800);
  await ph.evaluate(() => { S.alerts = []; renderAlerts(); });
  const overflow = await ph.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  await saveShot(ph, 'final-phone.png');
  console.log('phone horizontal overflow:', overflow);
  eq(overflow, false, 'no horizontal overflow on a 400 px phone in dark mode');
  console.log('ERRS', JSON.stringify(errs));
  await b.close();
  eq(errs, [], 'no page errors');
  console.log(`final.smoke.js: ${checks} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
