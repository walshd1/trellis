/* The app shell in the page: quick add with tokens and indented sub-tasks, every main view renders, the drawer's
 * recurrence editor and reminders, completing a fluid weekly task makes the next one from today, and trash.
 * Run: NODE_PATH=<repo>/node_modules node app/test/shell.smoke.js */
const { browserType, saveShot } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require('path');
const assert = require('node:assert/strict');
const SC = require("./smoke-lib.js").serialChecks(); let checks = 0; const ok = (cond, msg) => { checks++; SC.check(cond, msg); }; const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
(async () => {
  const b = await browserType.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 860 } });
  const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load|net::/.test(m.text())) errs.push(m.text()); });
  await p.goto('file://' + path.resolve(__dirname, '../index.html'));
  await p.waitForTimeout(600);
  const add = async (t) => { await p.fill('#qa', t); await p.press('#qa', 'Enter'); await p.waitForTimeout(120); };
  await p.evaluate(() => { S.settings.quickAddMode = 'trellis'; saveSettings(); location.hash = 'inbox'; }); await p.waitForTimeout(200); // Trellis-style tokens; Mindwtr style: mindwtr-gaps.smoke.js
  await add('Call mom tomorrow 5pm p1 #Family @phone every week ~15m *');
  await add('Buy sun cream');
  await p.fill('#qa', 'Plan trip\n  Book flights\n  Book hotel'); await p.press('#qa', 'Enter'); await p.waitForTimeout(200);
  const st = await p.evaluate(() => Object.values(S.tasks).map(t => ({ title: t.title, status: t.status, due: t.due, prio: t.priority, rec: !!t.recurrence, rel: (t.relations || []).length, proj: t.projectId && S.projects[t.projectId].name })));
  console.log(JSON.stringify(st));
  const by = t => st.find(x => x.title === t);
  eq(st.map(x => x.title).sort(), ['Book flights', 'Book hotel', 'Buy sun cream', 'Call mom', 'Plan trip'], 'quick add: the tokens are stripped from the title, the indented lines become their own tasks');
  const tomorrow = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
  eq(by('Call mom').due, tomorrow + 'T17:00', '"tomorrow 5pm"');
  eq([by('Call mom').prio, by('Call mom').rec, by('Call mom').proj, by('Call mom').status], [4, true, 'Family', 'inbox'], 'p1 is the top priority, "every week" a recurrence, #Family the project');
  eq([by('Buy sun cream').due, by('Buy sun cream').prio, by('Buy sun cream').rec], [null, 0, false], 'a plain title has no tokens');
  eq([by('Plan trip').rel, by('Book flights').rel, by('Book hotel').rel], [2, 1, 1], 'the parent links both subtasks, each subtask its parent');
  for (const r of ['focus', 'myday', 'today', 'upcoming', 'important', 'next', 'waiting', 'someday', 'reference', 'history', 'trash', 'progress', 'board', 'calendar']) {
    await p.evaluate(r => { location.hash = r; }, r); await p.waitForTimeout(150);
    ok(await p.evaluate(() => !!document.querySelector('#viewBody') && document.querySelector('#viewBody').childElementCount > 0), `view ${r} renders`);
  }
  await p.evaluate(() => { location.hash = 'inbox'; }); await p.waitForTimeout(200);
  await p.click('#viewBody .row'); await p.waitForTimeout(200);
  await p.selectOption('[data-f="rec-strategy"]', 'fluid').catch(e => errs.push('no rec editor ' + e.message));
  eq(await p.$eval('[data-f="rec-strategy"]', e => e.value).catch(() => null), 'fluid', 'the drawer\'s recurrence editor takes the strategy');
  const rems = () => p.evaluate(() => Object.values(S.tasks).find(t => t.title === 'Call mom').reminders.length);
  const remsBefore = await rems();
  await p.click('[data-act="rem-add"]'); await p.waitForTimeout(100);
  eq(await rems(), remsBefore + 1, 'the drawer adds a reminder');
  await saveShot(p, 'shell-drawer.png');
  await p.keyboard.press('Escape');
  await p.evaluate(() => { location.hash = 'focus'; }); await p.waitForTimeout(200);
  await saveShot(p, 'shell-focus.png');
  const id = await p.evaluate(() => Object.values(S.tasks).find(t => t.recurrence).id);
  await p.evaluate(id => completeTask(id), id); await p.waitForTimeout(150);
  const after = await p.evaluate(() => Object.values(S.tasks).filter(t => t.title.startsWith('Call mom')).map(t => [t.status, t.due]));
  console.log('after complete', after);
  // the drawer set the "fluid" strategy above: the next one is due a week after the completion (today), not after the old due date
  const next = await p.evaluate(() => { const x = new Date(); x.setDate(x.getDate() + 7); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); });
  eq(after.slice().sort(), [['done', tomorrow + 'T17:00'], ['inbox', next + 'T17:00']], 'completing a weekly (fluid) task closes it and creates the next one a week after completion');
  await p.evaluate(id => trashTask(id), id); await p.evaluate(() => { location.hash = 'trash'; }); await p.waitForTimeout(200);
  const trashRows = await p.$$eval('#viewBody .row', r => r.length);
  console.log('trash rows', trashRows);
  eq(trashRows, 1, 'the trashed task is in the trash');
  console.log('ERRS', JSON.stringify(errs));
  await b.close();
  eq(errs, [], 'no page errors');
  console.log(`shell.smoke.js: ${checks} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
