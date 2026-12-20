/* Smoke test for js/projects/project-pages.js — run: node test/ui-project.smoke.js */
const { browserType: chromium, saveShot, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require('path');

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 860 } });
  const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load|net::|CORS request did not succeed/.test(m.text())) errs.push('console: ' + m.text()); });
  await p.route(/^https?:\/\//, r => r.abort()); // offline: exercise the HTML5 DnD fallback
  await p.goto('file://' + path.resolve(__dirname, '../index.html'));
  // wait for the app rather than a fixed time: on a slow runner the first click came before the sidebar's handlers
  await p.waitForFunction(() => typeof S !== 'undefined' && S.ready, null, { timeout: 30000 });
  const wait = (ms = 120) => p.waitForTimeout(ms);
  const shot = n => saveShot(p, `ui-project-${n}.png`);
  const SC = require("./smoke-lib.js").serialChecks(); const ok = (c, msg) => SC.check(c, msg);
  const PUI = (fn, ...a) => p.evaluate(([fn, a]) => window.ProjectUI[fn](...a), [fn, a]);

  // 1. create project through the modal
  // the modal's delayed first-field focus must not take focus from a field the user has already moved to (it put the
  // identifier's text into the name field on a slow runner)
  const kept = await p.evaluate(() => new Promise(res => {
    ACT["new-project"](); const t0 = Date.now();
    (function poll() {
      const i = document.querySelector('#modalWrap [name="identifier"]'); if (!i) return Date.now() - t0 > 10000 ? res("no identifier field") : setTimeout(poll, 0);
      i.focus(); setTimeout(() => { const a = document.activeElement; res(a && a.getAttribute("name")); }, 120);
    })();
  }));
  ok(kept === 'identifier', 'the modal leaves focus on the field the user moved to: ' + kept);
  await p.evaluate(() => closeModal()); await settle(p);
  await p.click('[data-act="new-project"]'); await settle(p);
  await p.fill('#modalWrap [name="name"]', 'Office move');
  await p.fill('#modalWrap [name="identifier"]', 'move');
  await p.click('#modalWrap button.primary'); await settle(p);
  const pid = await p.evaluate(() => Object.values(S.projects).find(x => x.name === 'Office move').id);
  ok(await p.evaluate(pid => S.route === 'project-' + pid && S.projects[pid].identifier === 'MOVE', pid), 'project created, identifier upper-cased, route opened');
  ok(await p.$eval('#projHead h1', e => e.textContent.includes('Office move') && e.textContent.includes('MOVE')), 'header shows name and identifier');
  ok(await p.$('#projHead .warnchip') !== null, '"No next action" chip on an empty active project');

  // duplicate identifier is refused inline
  await p.click('[data-act="new-project"]'); await wait(); // the last dialog may still be closing
  await p.fill('#modalWrap [name="name"]', 'Other');
  await p.fill('#modalWrap [name="identifier"]', 'MOVE');
  await p.click('#modalWrap button.primary'); await p.waitForSelector('#modalWrap [data-err="identifier"]', { timeout: 5000 }).catch(() => {});
  ok(await p.$eval('#modalWrap [data-err="identifier"]', e => /already uses/.test(e.textContent)), 'duplicate identifier shows inline error');
  await p.click('#modalWrap [data-act="close-modal"]'); await settle(p);

  // 2. quick add into the project
  for (const t of ['Book movers', 'Pack kitchen', 'Label boxes', 'Return keys']) { await p.fill('#qa', t); await p.press('#qa', 'Enter'); await settle(p); }
  const ids = await p.evaluate(pid => Object.values(S.tasks).filter(t => t.projectId === pid).sort((a, b) => a.createdAt - b.createdAt || a.num - b.num).map(t => t.id), pid);
  ok(ids.length === 4, 'quick add puts 4 tasks in the project');
  await settle(p);
  ok(await p.$('#projHead .warnchip') === null, 'next-action warning disappears');

  // 3. sections, reorder via direct call, flow modes
  await p.fill('[data-form="pj-add-sec"] input', 'Phase 1'); await p.press('[data-form="pj-add-sec"] input', 'Enter'); await settle(p);
  const sec = await p.evaluate(pid => S.projects[pid].sections[0], pid);
  ok(sec && sec.name === 'Phase 1', 'section added');
  ok(await p.evaluate(() => document.activeElement.matches('[data-form="pj-add-sec"] input')), 'add-section input keeps focus for rapid entry');
  await p.evaluate(() => document.activeElement.blur());
  const vid = await p.evaluate(pid => S.projects[pid].viewId, pid);
  await PUI('listReorder', pid, vid, ids[2], sec.id, 0);
  await PUI('listReorder', pid, vid, ids[3], sec.id, 0);
  const secOrder = await p.evaluate(([pid, sid]) => Object.values(S.tasks).filter(t => t.projectId === pid && t.sectionId === sid).sort((a, b) => a.order - b.order).map(t => t.id), [pid, sec.id]);
  ok(secOrder.join() === [ids[3], ids[2]].join(), 'listReorder moves tasks into a section in order');
  ok(await p.evaluate(([id, v]) => S.tasks[id].pos[v] === 0, [ids[3], vid]), 'pos[viewId] stored');
  await settle(p);
  ok(await p.$$eval('.pj-sec-h', e => e.length) === 2, 'section header + "No section" header render');
  await p.selectOption('[data-act-change="pj-flow"]', 'seq-all'); await settle(p);
  ok(await p.$$eval('#viewBody .row.is-later', e => e.length) === 3, 'sequential flow mutes later tasks');
  await p.selectOption('[data-act-change="pj-flow"]', 'per-section'); await settle(p);
  ok(await p.$('.pj-secflow') !== null, 'per-section flow toggle shown');
  await p.click('.pj-secflow'); await settle(p);
  ok(await p.evaluate(pid => S.projects[pid].sections[0].flow === 'sequential', pid), 'section flow toggled to sequential');
  // sort popup
  await p.click('[data-act="pj-pop"][data-v="sort"]'); await settle(p);
  await p.click('.pj-pop [data-act="pj-sort"][data-v="title:desc"]'); await settle(p);
  ok(await p.evaluate(([pid, vid]) => { const v = S.projects[pid].views.find(x => x.id === vid); return v.sort.by === 'title' && v.sort.dir === 'desc'; }, [pid, vid]), 'list sort stored per view');
  await p.click('[data-act="pj-pop"][data-v="sort"]'); await settle(p);
  await p.click('.pj-pop [data-act="pj-sort"][data-v="manual:asc"]'); await settle(p);
  // reference group
  await p.evaluate(id => updateTask(id, { status: 'reference' }), ids[1]); await settle(p);
  ok(await p.$('.pj-refs') !== null, 'reference tasks shown in References group');
  await p.evaluate(id => updateTask(id, { status: 'next' }), ids[1]); await settle(p);
  await shot('list');

  // 4. switch each view
  const tabs = await p.$$eval('#projHead [data-act="pj-view"]', e => e.map(x => [x.dataset.v, x.textContent.trim()]));
  ok(tabs.length === 4, 'four default view tabs');
  const tabFor = name => tabs.find(t => t[1] === name)[0];
  for (const [name, sel] of [['Kanban', '.kb'], ['Table', '.tb'], ['Gantt', '.g-wrap'], ['List', '.pj-list']]) {
    await p.click(`#projHead [data-act="pj-view"][data-v="${tabFor(name)}"]`); await settle(p);
    ok(await p.$(sel) !== null, `${name} view renders`);
  }
  ok(await p.evaluate(pid => S.projects[pid].viewId, pid) === tabFor('List'), 'active view persisted on project');

  // 5. kanban
  const kv = tabFor('Kanban');
  await p.click(`#projHead [data-act="pj-view"][data-v="${kv}"]`); await settle(p);
  ok(await p.evaluate(() => document.querySelector('#view').classList.contains('wide')), 'kanban route is wide');
  const kb = await p.evaluate(([pid, kv]) => S.projects[pid].views.find(v => v.id === kv), [pid, kv]);
  const [todo, doing, done] = kb.buckets.map(x => x.id);
  ok(await p.$$eval(`.kb-body[data-bucket="${todo}"] .kb-card`, e => e.length) === 4, 'new tasks sit in the default bucket');
  ok(await PUI('kanbanMove', 'project', pid, kv, ids[0], done, 0), 'move into done bucket accepted');
  ok(await p.evaluate(id => S.tasks[id].status === 'done', ids[0]), 'dropping into done bucket completes the task');
  await PUI('kanbanMove', 'project', pid, kv, ids[0], doing, 0);
  ok(await p.evaluate(([id, kv, b]) => S.tasks[id].status !== 'done' && S.tasks[id].buckets[kv] === b, [ids[0], kv, doing]), 'dragging out of done bucket reopens into target');
  // WIP limit through the bucket menu
  await settle(p);
  await p.click(`.kb-col[data-bucket="${doing}"] [data-act="pj-pop"]`); await settle(p);
  await p.fill(`[data-form="pj-b-limit"][data-v="${doing}"] input`, '1');
  await p.press(`[data-form="pj-b-limit"][data-v="${doing}"] input`, 'Enter'); await settle(p);
  ok(await p.evaluate(([pid, kv, b]) => S.projects[pid].views.find(v => v.id === kv).buckets.find(x => x.id === b).limit === 1, [pid, kv, doing]), 'WIP limit saved');
  ok(await p.$eval(`.kb-col[data-bucket="${doing}"] .kb-count`, e => e.textContent === '1/1' && e.classList.contains('full')), 'header shows 1/1 in warning style');
  ok(!(await PUI('kanbanMove', 'project', pid, kv, ids[1], doing, 0)), 'full column refuses a drop from another bucket');
  ok(await p.$$eval('#toasts .toast', e => e.some(x => /column is full \(limit 1\)/.test(x.textContent))), 'refusal toast shown');
  ok(await PUI('kanbanMove', 'project', pid, kv, ids[0], doing, 0), 'reordering inside a full column still works');
  ok(await p.$eval(`[data-form="pj-add-card"][data-v="${doing}"] input`, e => e.disabled), 'add-card disabled on full column');
  // add a card into the done bucket, add a column, delete a bucket
  await p.fill(`[data-form="pj-add-card"][data-v="${done}"] input`, 'Old lease filed');
  await p.press(`[data-form="pj-add-card"][data-v="${done}"] input`, 'Enter'); await settle(p);
  ok(await p.evaluate(pid => { const t = Object.values(S.tasks).find(x => x.title === 'Old lease filed'); return t && t.projectId === pid && t.status === 'done'; }, pid), 'card added to done bucket is done');
  await p.fill('[data-form="pj-add-col"] input', 'Review'); await p.press('[data-form="pj-add-col"] input', 'Enter'); await settle(p);
  const kb2 = await p.evaluate(([pid, kv]) => S.projects[pid].views.find(v => v.id === kv), [pid, kv]);
  ok(kb2.buckets.length === 4 && kb2.buckets[3].name === 'Review', 'column added');
  await PUI('deleteBucket', 'project', pid, kv, todo);
  const kb3 = await p.evaluate(([pid, kv]) => S.projects[pid].views.find(v => v.id === kv), [pid, kv]);
  ok(kb3.buckets.length === 3 && kb3.defaultBucket === doing, 'deleting the default bucket falls back to the first');
  await settle(p);
  await shot('kanban');

  // 6. table multi-sort
  await p.evaluate(([a, b, c]) => { updateTask(a, { priority: 3, due: today() }); updateTask(b, { priority: 1 }); updateTask(c, { priority: 3 }); }, ids); await settle(p);
  await p.click(`#projHead [data-act="pj-view"][data-v="${tabFor('Table')}"]`); await settle(p);
  await p.click('.tb th[data-v="priority"]'); await settle(p);
  await p.click('.tb th[data-v="priority"]'); await settle(p);
  await p.click('.tb th[data-v="title"]', { modifiers: ['Shift'] }); await settle(p);
  const tsort = await p.evaluate(([pid, v]) => S.projects[pid].views.find(x => x.id === v).sort, [pid, tabFor('Table')]);
  ok(JSON.stringify(tsort) === JSON.stringify([['priority', 'desc'], ['title', 'asc']]), 'table multi-column sort persisted ' + JSON.stringify(tsort));
  const firstTitles = await p.$$eval('.tb tbody tr .tb-title', e => e.slice(0, 2).map(x => x.textContent));
  ok(firstTitles.join() === 'Book movers,Label boxes', 'rows ordered by priority desc then title');
  await p.click('[data-act="pj-pop"][data-v="cols"]'); await settle(p);
  await p.check('[data-act-change="pj-tcol"][data-v="num"]'); await settle(p);
  ok(await p.$('.tb th[data-v="num"]') !== null, 'column picker adds # column');
  ok(await p.$eval('.tb tbody td.tc-num', e => /MOVE-\d+/.test(e.textContent)), 'identifier-number shown');
  ok(await p.$eval('.tb-wrap', e => getComputedStyle(e).overflowX === 'auto'), 'table scrolls inside its wrapper');
  await shot('table');

  // 7. gantt
  await p.evaluate(([a, b, c, d]) => {
    updateTask(a, { start: addDays(today(), -2), end: addDays(today(), 3) });
    updateTask(b, { start: addDays(today(), 1), due: null, end: null });
    updateTask(c, { due: addDays(today(), 5), start: null, end: null });
    updateTask(d, { start: null, end: null, due: null });
    relateTasks(a, b, 'subtask'); relateTasks(b, c, 'precedes');
  }, ids); await settle(p);
  await p.click(`#projHead [data-act="pj-view"][data-v="${tabFor('Gantt')}"]`); await settle(p);
  ok(await p.$$eval('.g-bar', e => e.length) === 2, 'gantt draws bars for dated child tasks');
  ok(await p.$('.g-sum') !== null, 'parent shows a summary bar');
  ok(await p.$('.g-bar.fade-r') !== null && await p.$('.g-bar.fade-l') !== null, 'open-ended bars fade');
  ok(await p.$('.g-arrows path.g-arrow') !== null, 'relation arrow drawn');
  ok(await p.$('.g-today') !== null, 'today marker');
  await p.check('[data-act-change="pj-gundated"]'); await settle(p);
  ok(await p.$$eval('.pv-gantt .group-h', e => e.some(x => /Without dates/.test(x.textContent))), 'undated toggle lists tasks without dates');
  const before = await p.evaluate(id => S.tasks[id].due, ids[2]);
  // drag the due-only bar by two days with the pointer
  const bar = await p.$(`.g-bar[data-gbar="${ids[2]}"]`); const bb = await bar.boundingBox();
  await p.mouse.move(bb.x + 5, bb.y + bb.height / 2); await p.mouse.down(); await p.mouse.move(bb.x + 5 + 61, bb.y + bb.height / 2, { steps: 5 }); await p.mouse.up(); await settle(p);
  const after = await p.evaluate(id => S.tasks[id].due, ids[2]);
  ok(after === await p.evaluate(([d]) => addDays(d, 2), [before]), `drag moves bar by whole days (${before} → ${after})`);
  await PUI('ganttApply', ids[0], 'resize', 2);
  ok(await p.evaluate(id => S.tasks[id].end === addDays(today(), 5), ids[0]), 'resize changes end date');
  await p.click('.g-name .twisty'); await settle(p);
  ok(await p.$(`.g-bar[data-gbar="${ids[1]}"]`) === null && await p.$$eval('.g-bar', e => e.length) === 1, 'collapsing the parent hides its children');
  await p.click('.g-name .twisty'); await settle(p);
  await shot('gantt');

  // 8. manage views modal
  await p.click('#projHead [data-act="pj-views"]'); await settle(p);
  await p.fill('#modalWrap [data-form="pj-add-view"] [name="title"]', 'Urgent board');
  await p.selectOption('#modalWrap [data-form="pj-add-view"] [name="kind"]', 'kanban');
  await p.fill('#modalWrap [data-form="pj-add-view"] [name="filter"]', 'priority >>= 3');
  await p.click('#modalWrap [data-form="pj-add-view"] button.primary'); await settle(p);
  ok(await p.$eval('#modalWrap [data-form="pj-add-view"] .pj-err', e => e.textContent.length > 0), 'invalid view filter rejected inline');
  await p.fill('#modalWrap [data-form="pj-add-view"] [name="filter"]', 'priority >= 3');
  await p.click('#modalWrap [data-form="pj-add-view"] button.primary'); await settle(p);
  const nv = await p.evaluate(pid => S.projects[pid].views.slice(-1)[0], pid);
  ok(nv.title === 'Urgent board' && nv.buckets.map(x => x.name).join() === 'To-Do,Doing,Done' && nv.doneBucket === nv.buckets[2].id && nv.defaultBucket === nv.buckets[0].id, 'kanban view created with To-Do/Doing/Done');
  await p.click(`#modalWrap [data-act="pj-v-move"][data-v="${nv.id}"][data-d="-1"]`); await settle(p);
  ok(await p.evaluate(([pid, id]) => S.projects[pid].views[3].id === id, [pid, nv.id]), 'view moved up');
  await p.click(`#modalWrap [data-act="pj-v-del"][data-v="${nv.id}"]`); await settle(p);
  ok(await p.evaluate(pid => S.projects[pid].views.length === 4, pid), 'view deleted');
  await p.click('#modalWrap [data-act="close-modal"]'); await settle(p);

  // 9. project menu: priority limit, archive read-only, delete keeping tasks
  await p.evaluate(() => { for (let i = 0; i < 5; i++) createProject({ name: 'P' + i, focused: true }); }); await settle(p);
  await p.click('#projHead [data-act="pj-pop"][data-v="menu"]'); await settle(p);
  await p.click('.pj-pop [data-act="pj-focus"]'); await settle(p);
  ok(await p.evaluate(pid => !S.projects[pid].focused, pid), 'sixth priority project refused');
  ok(await p.$$eval('#toasts .toast', e => e.some(x => /up to 5 priority projects/.test(x.textContent))), 'priority limit toast');
  await p.click('#projHead [data-act="pj-pop"][data-v="menu"]'); await settle(p);
  await p.click('.pj-pop [data-act="pj-archive"]'); await settle(p);
  ok(await p.$('.pj-banner [data-act="pj-unarchive"]') !== null && await p.$('#qa') === null, 'archived project read-only: banner, no quick add');
  await p.click('.pj-banner [data-act="pj-unarchive"]'); await settle(p);
  ok(await p.evaluate(pid => S.projects[pid].status === 'active', pid), 'unarchived');
  await p.click('#projHead [data-act="pj-pop"][data-v="menu"]'); await settle(p);
  await p.click('.pj-pop [data-act="pj-complete-ask"]'); await settle(p);
  ok(await p.$eval('.pj-pop .pj-confirm', e => /open task/.test(e.textContent)), 'complete confirmation lists open tasks');
  await p.click('.pj-pop [data-act="pj-back"]'); await settle(p);

  // 10. sidebar drag & drop helpers
  const p0 = await p.evaluate(() => Object.values(S.projects).find(x => x.name === 'P0').id);
  ok(await PUI('nestProject', p0, pid), 'project nested under another');
  ok(!(await PUI('nestProject', pid, p0)), 'cycle prevented');
  await p.evaluate(() => { S.settings.areas.push({ id: 'a1', name: 'Work', color: '#3570C6' }); saveSettings(); });
  ok(await PUI('moveProjectToArea', p0, 'a1') && await p.evaluate(id => S.projects[id].areaId === 'a1' && !S.projects[id].parentId, p0), 'drop on area header sets area');

  // 11. saved filter page
  await p.click('[data-act="new-filter"]'); await settle(p);
  await p.fill('#modalWrap [name="name"]', 'Hot');
  await p.uncheck('#modalWrap [name="includeNulls"]'); // new filters start with "include tasks without a value" on (Vikunja); this check counts without them
  await p.fill('#modalWrap [name="query"]', 'priority >= 3 && done = false'); await settle(p);
  ok(await p.$eval('#modalWrap [data-pj-fq-out]', e => /2 matching tasks/.test(e.textContent)), 'live match count in filter modal');
  await p.click('#modalWrap button.primary'); await settle(p);
  const fid = await p.evaluate(() => S.settings.filters.find(f => f.name === 'Hot').id);
  ok(await p.evaluate(fid => S.route === 'filter-' + fid, fid), 'filter page opened');
  ok(await p.$$eval('#projHead [data-act="pj-view"]', e => e.length) === 4, 'filter has its own view tabs');
  ok(await p.$$eval('#viewBody .row', e => e.length) === 2, 'filter list shows matching tasks');
  const fk = await p.evaluate(fid => S.settings.filters.find(f => f.id === fid).views.find(v => v.kind === 'kanban'), fid);
  await p.click(`#projHead [data-act="pj-view"][data-v="${fk.id}"]`); await settle(p);
  ok(await p.$$eval(`.kb-body[data-bucket="${fk.defaultBucket}"] .kb-card`, e => e.length) === 2, 'filter kanban: matches start in default bucket');
  await p.click('#projHead [data-act="pj-f-home"]'); await settle(p);
  ok(await p.evaluate(fid => S.settings.homeRoute === 'filter-' + fid, fid), 'set as home');
  await p.click('#projHead [data-act="pj-f-fav"]'); await settle(p);
  ok(await p.evaluate(fid => S.settings.filters.find(f => f.id === fid).favorite, fid), 'filter favourited');
  await shot('filter');
  await p.click('#projHead [data-act="pj-f-del"]'); await settle(p);
  await p.click('#projHead [data-act="pj-f-del"]'); await settle(p);
  ok(await p.evaluate(fid => !S.settings.filters.some(f => f.id === fid) && S.settings.homeRoute === 'focus', fid), 'filter deleted after two clicks; home reset');

  // 12. delete project, keep tasks
  await p.evaluate(pid => go('project-' + pid), pid); await settle(p);
  await p.click('#projHead [data-act="pj-pop"][data-v="menu"]'); await settle(p);
  await p.click('.pj-pop [data-act="pj-del-ask"]'); await p.waitForSelector('#modalWrap [data-act="w13b-del"]'); // the shared chooser (js/projects/project-tools.js)
  await p.click('#modalWrap [data-act="w13b-del"][data-v="keep"]'); await settle(p);
  ok(await p.evaluate(([pid, id]) => S.projects[pid].deletedAt && !S.tasks[id].deletedAt && !S.tasks[id].projectId, [pid, ids[0]]), 'delete with "Keep tasks" detaches tasks');

  // 13. narrow layout: no page-level horizontal scroll on kanban
  await p.setViewportSize({ width: 400, height: 800 });
  await p.evaluate(p0 => { S.projects[p0].viewId = S.projects[p0].views.find(v => v.kind === 'kanban').id; go('project-' + p0); }, p0); await settle(p);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal page scroll at 400px');
  await shot('narrow');

  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await b.close();
  console.log('ALL PASSED');
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
