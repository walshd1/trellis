const { browserType } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require('path');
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
  for (const r of ['focus', 'myday', 'today', 'upcoming', 'important', 'next', 'waiting', 'someday', 'reference', 'history', 'trash', 'progress', 'board', 'calendar']) {
    await p.evaluate(r => { location.hash = r; }, r); await p.waitForTimeout(150);
  }
  await p.evaluate(() => { location.hash = 'inbox'; }); await p.waitForTimeout(200);
  await p.click('#viewBody .row'); await p.waitForTimeout(200);
  await p.selectOption('[data-f="rec-strategy"]', 'fluid').catch(e => errs.push('no rec editor ' + e.message));
  await p.click('[data-act="rem-add"]'); await p.waitForTimeout(100);
  await p.screenshot({ path: path.resolve(__dirname, 'shell-drawer.png') });
  await p.keyboard.press('Escape');
  await p.evaluate(() => { location.hash = 'focus'; }); await p.waitForTimeout(200);
  await p.screenshot({ path: path.resolve(__dirname, 'shell-focus.png') });
  const id = await p.evaluate(() => Object.values(S.tasks).find(t => t.recurrence).id);
  await p.evaluate(id => completeTask(id), id); await p.waitForTimeout(150);
  console.log('after complete', await p.evaluate(() => Object.values(S.tasks).filter(t => t.title.startsWith('Call mom')).map(t => [t.status, t.due])));
  await p.evaluate(id => trashTask(id), id); await p.evaluate(() => { location.hash = 'trash'; }); await p.waitForTimeout(200);
  console.log('trash rows', await p.$$eval('#viewBody .row', r => r.length));
  console.log('ERRS', JSON.stringify(errs));
  await b.close();
  if (errs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
