/* Smoke test for js/tasks/interact.js, the grouped task editor (js/tasks/drawer.js) and the projects index (js/projects/project-pages.js).
   Run: node test/ui-interact.smoke.js */
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require('path');
const assert = require('node:assert');

const URL = 'file://' + path.resolve(__dirname, '../index.html');
let n = 0;
const ok = (c, msg) => { assert.ok(c, msg); n++; console.log('ok -', msg); };

async function boot(b, opts = {}) {
  const ctx = await b.newContext(Object.assign({ viewport: { width: 1280, height: 860 } }, opts));
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load|net::/.test(m.text())) errs.push('console: ' + m.text()); });
  await p.route(/^https?:\/\//, r => r.abort());
  await p.goto(URL + '#inbox'); await p.waitForTimeout(500);
  await p.evaluate(() => { ACT.examples(); }); await p.waitForTimeout(300);
  await p.addStyleTag({ content: '#alerts{display:none!important}' }); // the example data has a missed reminder card that covers the drawer footer
  return { ctx, p, errs };
}

(async () => {
  const b = await chromium.launch();
  const { ctx, p, errs } = await boot(b);
  const wait = (ms = 150) => p.waitForTimeout(ms);
  const ev = (fn, a) => p.evaluate(fn, a);
  const T = await ev(() => today());
  const tomorrow = await ev(() => addDays(today(), 1));

  /* ---------- 1. task editor groups ---------- */
  const tid = await ev(() => Object.values(S.tasks).find(t => !t.deletedAt && t.status === 'next' && !t.due && !t.start).id);
  await ev(id => openDrawer(id), tid); await wait();
  ok(await p.$$eval('#drawer .dsec', e => e.map(x => x.dataset.dsec).join()) === 'basic,scheduling,organization,details', 'editor has Basic, Scheduling, Organization, Details groups');
  ok(await p.$('#drawer .dsec[data-dsec="basic"] #d-status') && await p.$('#drawer .dsec[data-dsec="details"] #d-newstep'), 'status lives in Basic, checklist in Details');
  const schedOpen = await p.$eval('#drawer .dsec[data-dsec="scheduling"]', e => e.classList.contains('open'));
  ok(!schedOpen, 'empty Scheduling group starts collapsed');
  await p.click('#drawer .dsec[data-dsec="scheduling"] .dsec-h'); await wait();
  ok(await p.$('#drawer .dsec[data-dsec="scheduling"] [data-f="due"][data-part="date"]'), 'expanding Scheduling shows the due date');
  ok(await ev(() => JSON.parse(localStorage.getItem('trellis.drawer.sections')).scheduling === true), 'open state remembered on this device');
  await p.click('#drawer .dsec[data-dsec="organization"] .dsec-h'); await wait();
  ok(await ev(() => JSON.parse(localStorage.getItem('trellis.drawer.sections')).organization === false), 'collapsing a group is remembered too');

  // quick date picks
  await p.click('#drawer [data-act="d-qdate"][data-f="due"][data-v="tomorrow"]'); await wait();
  ok(await ev(id => S.tasks[id].due, tid) === tomorrow, 'Tomorrow quick pick sets the due date');
  await p.click('#drawer [data-act="d-qdate"][data-f="start"][data-v="today"]'); await wait();
  ok(await ev(id => S.tasks[id].start, tid) === T, 'Today quick pick sets the start date');
  await p.click('#drawer [data-act="d-qdate"][data-f="reviewAt"][data-v="week"]'); await wait();
  ok(await ev(id => S.tasks[id].reviewAt, tid) === await ev(() => addDays(today(), 7)), 'Next week quick pick sets the review date');
  await p.click('#drawer [data-act="d-qdate"][data-f="reviewAt"][data-v="month"]'); await wait();
  ok(await ev(id => S.tasks[id].reviewAt, tid) === await ev(() => addMonths(today(), 1)), 'Next month quick pick');
  await p.click('#drawer [data-act="d-qdate"][data-f="due"][data-v="clear"]'); await wait();
  ok(await ev(id => S.tasks[id].due === null, tid), 'Clear quick pick removes the date');

  // copy actions in the ⋯ menu
  await p.click('#drawer [data-act="d-menu"]'); await wait();
  await p.click('#drawer [data-act="d-copy-title"]'); await wait(250);
  const title = await ev(id => S.tasks[id].title, tid);
  ok(await ev(() => window.__lastCopied) === title, 'Copy title');
  await ev(id => { const t = S.tasks[id]; t.notes = 'Some notes'; t.steps = [{ id: 's1', text: 'Step one', done: true }, { id: 's2', text: 'Step two', done: false }]; saveTask(t); }, tid);
  await p.click('#drawer [data-act="d-menu"]'); await wait();
  await p.click('#drawer [data-act="d-copy-details"]'); await wait(250);
  const md = await ev(() => window.__lastCopied);
  ok(md.startsWith('# ' + title) && md.includes('Some notes') && md.includes('- [x] Step one') && md.includes('- [ ] Step two'), 'Copy details gives Markdown with notes and checklist');
  await p.click('#drawer [data-act="d-menu"]'); await wait();
  await p.click('#drawer [data-act="d-copy-link"]'); await wait(250);
  const link = await ev(() => window.__lastCopied);
  ok(link.endsWith('#task-' + tid), 'Copy link gives an in-app #task- link');

  // edit completion time of a done task
  await ev(id => completeTask(id), tid); await wait();
  await p.click('#drawer [data-act="d-done-edit"]'); await wait();
  ok(await p.$('#d-done-at'), 'completion time editor opens from the footer');
  const yday = await ev(() => addDays(today(), -1));
  await p.fill('#d-done-at', yday + 'T08:30');
  await p.click('[data-act="d-done-save"]'); await wait();
  ok(await ev(([id, d]) => { const c = new Date(S.tasks[id].completedAt); return ymd(c) === d && c.getHours() === 8 && c.getMinutes() === 30; }, [tid, yday]), 'completedAt corrected after completion');
  await ev(id => { reopenTask(id); closeDrawer(); }, tid); await wait();

  /* ---------- 2. deep link ---------- */
  await ev(id => { location.hash = 'task-' + id; }, tid); await wait(250);
  ok(await ev(id => S.openId === id && !/^task-/.test(S.route) && !/task-/.test(location.hash), tid), '#task-<id> opens the drawer and keeps the current view');
  await ev(() => closeDrawer()); await wait(400);
  await p.goto('about:blank'); await p.goto(URL + '#task-' + tid); await p.waitForTimeout(700);
  await p.addStyleTag({ content: '#alerts{display:none!important}' });
  ok(await ev(id => S.openId === id && S.route !== 'task-' + id, tid), 'opening the app at #task-<id> opens that task over the home view');
  await ev(() => closeDrawer()); await wait();

  /* ---------- 3. suggestions popup ---------- */
  await ev(() => { S.settings.quickAddMode = 'trellis'; saveSettings(); headKey = null; go('inbox'); }); await wait(); // Trellis-style tokens first; Mindwtr mode below

  await p.click('#qa'); await p.type('#qa', 'Buy paint @ho');
  await wait();
  ok(await p.isVisible('#qaTokens'), 'trellis mode: @ opens the suggestion list');
  ok(await p.$$eval('#qaTokens .qs-i', e => e.some(x => x.textContent.includes('@home'))), 'suggestions filtered by typed text');
  await p.keyboard.press('Enter'); await wait();
  ok(await p.inputValue('#qa') === 'Buy paint @home ', 'Enter inserts the context token');
  ok(await ev(() => document.getElementById('qaTokens').hidden), 'popup closes after inserting');
  await p.type('#qa', '#Refr'); await wait();
  ok(await p.$$eval('#qaTokens .qs-i', e => e[0].textContent.includes('#Refresh_the_kitchen')), 'trellis mode: # suggests projects (underscored)');
  await p.keyboard.press('Tab'); await wait();
  await p.type('#qa', '!h'); await wait();
  ok(await p.$$eval('#qaTokens .qs-i', e => e.some(x => x.textContent.includes('!high'))), 'trellis mode: ! suggests energy');
  await p.keyboard.press('Escape'); await wait();
  ok(await ev(() => document.getElementById('qaTokens').hidden) && await ev(() => !!document.getElementById('qa')), 'Esc dismisses the list without closing anything else');
  await p.type('#qa', 'igh'); await p.keyboard.press('Enter'); await wait(250);
  const made = await ev(() => Object.values(S.tasks).find(t => t.title.startsWith('Buy paint')));
  ok(made && made.contexts.includes('home') && made.projectId && made.energy === 'high', 'submitted task has context, project and energy');

  // mindwtr mode
  await ev(() => { S.settings.quickAddMode = 'mindwtr'; saveSettings(); headKey = null; render(); }); await wait(200);
  await p.click('#qa'); await p.type('#qa', 'Sand doors +Ref'); await wait();
  ok(await p.$$eval('#qaTokens .qs-i', e => e[0].textContent.includes('+"Refresh the kitchen"')), 'mindwtr mode: + suggests projects, quoted');
  await p.keyboard.press('Enter'); await wait();
  ok(await p.inputValue('#qa') === 'Sand doors +"Refresh the kitchen" ', 'quoted multi-word project inserted');
  await p.type('#qa', '#ex'); await wait();
  ok(await p.$$eval('#qaTokens .qs-i', e => e.some(x => x.textContent.includes('#example'))), 'mindwtr mode: # suggests tags');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter'); await wait();
  await p.type('#qa', '/'); await wait();
  ok(await p.$$eval('#qaTokens .qs-i', e => e.some(x => x.textContent.includes('/due:')) && e.some(x => x.textContent.includes('/next'))), 'mindwtr mode: / suggests statuses and commands');
  await p.type('#qa', 'nex'); await p.keyboard.press('Enter'); await wait();
  await p.keyboard.press('Enter'); await wait(250);
  const mw = await ev(() => Object.values(S.tasks).find(t => t.title === 'Sand doors'));
  ok(mw && mw.projectId === await ev(() => Object.values(S.projects).find(x => x.name === 'Refresh the kitchen').id), 'mindwtr task saved to the project');
  ok(mw && mw.tags.includes('example') && mw.status === 'next', 'mindwtr tag and status applied');
  await ev(() => { S.settings.quickAddMode = 'trellis'; saveSettings(); headKey = null; render(); }); await wait(200);

  /* ---------- 4. Focus star + destination picker ---------- */
  ok(await p.$('#qaForm .qa-star') && await p.$('#qaForm .qa-dest'), 'star and destination controls sit beside quick add');
  const kitchen = await ev(() => Object.values(S.projects).find(x => x.name === 'Refresh the kitchen').id);
  await p.click('#qaForm .qa-star'); await wait();
  await p.selectOption('#qaForm .qa-dest', 'p:' + kitchen); await wait();
  await p.fill('#qa', 'Starred capture'); await p.press('#qa', 'Enter'); await wait(250);
  const sc = await ev(() => Object.values(S.tasks).find(t => t.title === 'Starred capture'));
  ok(sc && sc.focused && sc.status === 'next' && sc.projectId === kitchen, 'starred capture is focused, Next, in the chosen project');
  ok(await ev(() => !S.ui.qaCap.star && !S.ui.qaCap.dest), 'star and destination reset after the capture');
  await p.click('#qaForm .qa-star'); await wait();
  await p.fill('#qa', 'Inbox star'); await p.press('#qa', 'Enter'); await wait(250);
  ok(await ev(() => { const t = Object.values(S.tasks).find(t => t.title === 'Inbox star'); return t.focused && t.status === 'next'; }), 'starring an Inbox capture makes it a Next action');
  const area = await ev(() => S.settings.areas[0].id);
  await p.selectOption('#qaForm .qa-dest', 'a:' + area); await wait();
  await p.fill('#qa', 'Area capture'); await p.press('#qa', 'Enter'); await wait(250);
  ok(await ev(a => { const t = Object.values(S.tasks).find(t => t.title === 'Area capture'); return t.areaId === a && t.status === 'inbox'; }, area), 'area destination keeps the Inbox status');

  /* ---------- 5. context menu ---------- */
  await ev(() => go('next')); await wait(200);
  const rowSel = '#viewBody .row[data-id]';
  // the first row not already in Today's Focus (the menu's Focus toggle is checked below); blocked tasks no longer head Next
  const first = await p.$$eval(rowSel, es => (es.find(e => S.tasks[e.dataset.id] && !S.tasks[e.dataset.id].focused) || es[0]).dataset.id);
  await p.click(`${rowSel}[data-id="${first}"] .row-title`, { button: 'right' }); await wait();
  ok(await p.isVisible('#ctxMenu'), 'right-click opens the task menu');
  const labels = await p.$$eval('#ctxMenu [data-cm]', e => e.map(x => x.dataset.cm));
  ok(['open', 'done', 'focus', 'panel', 'dup', 'copy-title', 'copy-link', 'archive', 'cancel', 'trash'].every(k => labels.includes(k)), 'menu has open, complete, focus, submenus, duplicate, copy, archive, cancel, trash');
  await p.click('#ctxMenu [data-cm="panel"][data-v="status"]'); await wait();
  await p.click('#ctxMenu [data-cm="status"][data-v="someday"]'); await wait(200);
  ok(await ev(id => S.tasks[id].status === 'someday', first), 'Set status ▸ Someday');
  ok(await ev(() => document.getElementById('ctxMenu').hidden), 'menu closes after an action');
  await ev(id => updateTask(id, { status: 'next' }), first); await wait(200);
  await p.click(`${rowSel}[data-id="${first}"] .row-title`, { button: 'right' }); await wait();
  await p.click('#ctxMenu [data-cm="panel"][data-v="prio"]'); await wait();
  await p.click('#ctxMenu [data-cm="prio"][data-v="3"]'); await wait(150);
  ok(await ev(id => S.tasks[id].priority === 3, first), 'Set priority ▸');
  await p.click(`${rowSel}[data-id="${first}"] .row-title`, { button: 'right' }); await wait();
  await p.click('#ctxMenu [data-cm="panel"][data-v="labels"]'); await wait();
  await p.click('#ctxMenu [data-cm="ctx"][data-v="phone"]'); await wait(150);
  ok(await ev(id => S.tasks[id].contexts.includes('phone'), first), 'Add context ▸ toggles @phone');
  await p.keyboard.press('Escape'); await wait();
  ok(await ev(() => document.getElementById('ctxMenu').hidden), 'Esc closes the menu');
  await p.click(`${rowSel}[data-id="${first}"] .row-title`, { button: 'right' }); await wait();
  await p.click('#ctxMenu [data-cm="panel"][data-v="project"]'); await wait();
  await p.click(`#ctxMenu [data-cm="project"][data-v="${kitchen}"]`); await wait(150);
  ok(await ev(([id, k]) => S.tasks[id].projectId === k, [first, kitchen]), 'Move to project ▸');
  await p.click(`${rowSel}[data-id="${first}"] .row-title`, { button: 'right' }); await wait();
  await p.click('#ctxMenu [data-cm="copy-title"]'); await wait(200);
  ok(await ev(id => window.__lastCopied === S.tasks[id].title, first), 'menu Copy title');
  await p.click(`${rowSel}[data-id="${first}"] .row-title`, { button: 'right' }); await wait();
  await p.click('#ctxMenu [data-cm="focus"]'); await wait(150);
  ok(await ev(id => S.tasks[id].focused, first), 'menu Focus toggle');
  const before = await ev(() => Object.keys(S.tasks).length);
  await p.click(`${rowSel}[data-id="${first}"] .row-title`, { button: 'right' }); await wait();
  await p.click('#ctxMenu [data-cm="dup"]'); await wait(150);
  ok(await ev(() => Object.keys(S.tasks).length) === before + 1, 'menu Duplicate');
  await p.click(`${rowSel}[data-id="${first}"] .row-title`, { button: 'right' }); await wait();
  await p.click('#ctxMenu [data-cm="done"]'); await wait(150);
  ok(await ev(id => S.tasks[id].status === 'done', first), 'menu Complete');
  await ev(id => reopenTask(id), first); await wait(150);
  await ev(() => go('next')); await wait(150);
  await p.click(`${rowSel}[data-id="${first}"] .row-title`, { button: 'right' }); await wait();
  await p.click('#ctxMenu [data-cm="archive"]'); await wait(150);
  ok(await ev(id => S.tasks[id].status === 'archived', first), 'menu Archive');
  await ev(id => openDrawer(id), first); await wait(150);
  ok(await p.$('#drawer .d-archived') && await p.$eval('#drawer .d-body', e => e.hasAttribute('inert')), 'archived task opens read-only in the editor');
  await p.click('#drawer .d-archived [data-act="hist-restore"]'); await wait(200);
  ok(await ev(id => S.tasks[id].status === 'inbox', first) && !(await p.$('#drawer .d-archived')), 'Restore to Inbox from the read-only banner');
  await ev(id => { updateTask(id, { status: 'next' }); closeDrawer(); go('next'); }, first); await wait(200);
  const victim = await p.$$eval(rowSel, e => e[e.length - 1].dataset.id);
  await p.click(`${rowSel}[data-id="${victim}"] .row-title`, { button: 'right' }); await wait();
  await p.click('#ctxMenu [data-cm="trash"]'); await wait(150);
  ok(await ev(id => !!S.tasks[id].deletedAt, victim), 'menu Move to Trash');
  await ev(id => restoreTask(id), victim); await wait(150);

  // long-press (touch) in a list starts multi-select (Mindwtr mobile); the menu stays on the row's Actions button
  await ev(id => {
    const r = document.querySelector(`#viewBody .row[data-id="${id}"] .row-title`); const b = r.getBoundingClientRect();
    r.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: b.left + 5, clientY: b.top + 5 }));
  }, first);
  await wait(650);
  ok(await ev(id => S.sel.has(id) && S.sel.size === 1, first) && !(await p.isVisible('#ctxMenu')), 'long-press (500 ms) starts selecting on touch');
  await ev(() => document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' })));
  await ev(() => { S.sel.clear(); render(); }); await wait();
  await p.mouse.click(5, 5); await wait(); // swallow the post-long-press click flag

  /* ---------- 6. Ctrl/Shift multi-select, copy, select all ---------- */
  await ev(() => { S.sel.clear(); go('next'); }); await wait(200);
  const ids = await p.$$eval(rowSel, e => e.map(x => x.dataset.id));
  ok(ids.length >= 4, 'enough rows to select');
  await p.click(`${rowSel}[data-id="${ids[0]}"] .row-title`, { modifiers: ['Control'] }); await wait();
  await p.click(`${rowSel}[data-id="${ids[2]}"] .row-title`, { modifiers: ['Control'] }); await wait();
  ok(await ev(() => S.sel.size) === 2 && await ev(() => S.openId) === null, 'Ctrl-click selects without opening');
  ok(await p.isVisible('#bulkbar .bulkbar'), 'bulk bar appears for the selection');
  await p.click(`${rowSel}[data-id="${ids[3]}"] .row-title`, { modifiers: ['Shift'] }); await wait();
  ok(await ev(a => a.slice(2, 4).every(id => S.sel.has(id)) && S.sel.size === 3, ids), 'Shift-click selects a range from the last clicked row');
  await p.keyboard.press('Control+c'); await wait(200);
  const copied = await ev(() => window.__lastCopied);
  ok(copied.split('\n').length === 3, 'Ctrl+C copies the selected titles, one per line');
  await p.selectOption('#bulkbar [data-act-change="bulk-status"]', 'waiting'); await wait(200);
  ok(await ev(() => [...S.sel].every(id => S.tasks[id].status === 'waiting')), 'existing bulk bar applies to the selection');
  await ev(() => { [...S.sel].forEach(id => updateTask(id, { status: 'next' })); S.sel.clear(); render(); }); await wait(200);
  await p.click(`${rowSel} .row-meta`, { modifiers: ['Control'] }); await wait();
  await p.keyboard.press('Control+a'); await wait();
  ok(await ev(() => S.sel.size) === await p.$$eval(rowSel, e => new Set(e.map(x => x.dataset.id)).size), 'Ctrl+A selects every visible row');
  await p.keyboard.press('Escape'); await wait();
  ok(await ev(() => S.sel.size) === 0, 'Esc clears the selection');

  /* ---------- 7. projects page + project tags ---------- */
  await ev(() => go('projects')); await wait(200);
  ok(await p.$$eval('.pjl-row', e => e.length) >= 2, 'projects page lists projects');
  ok(await p.$$eval('.pjl-group', e => e.length) >= 2, 'grouped by area');
  ok(await p.$eval('.pjl-row', e => !!e.querySelector('.pj-prog') && /\d+\/\d+/.test(e.textContent)), 'rows show a progress bar and done/total');
  ok(await p.$eval('.pjl-row', e => !!e.querySelector('.pjl-next')), 'rows preview the next action');
  await p.fill('#pjlSearch', 'kitchen'); await wait();
  ok(await p.$$eval('.pjl-row', e => e.filter(x => !x.hidden).length) === 1, 'search narrows the list');
  await p.fill('#pjlSearch', ''); await wait();
  await ev(k => ACT['edit-project']({ dataset: { id: k } }), kitchen); await wait();
  await p.fill('#modalWrap [name="tags"]', 'home improvement, q3'); await p.click('#modalWrap button.primary'); await wait(200);
  ok(await ev(k => S.projects[k].tags.join() === 'home-improvement,q3', kitchen), 'project tags saved from the project modal');
  // k-a11y: closing the dialog puts focus back where it was (#pjlSearch), and the list is not redrawn while typing in it
  await ev(() => { if (document.activeElement) document.activeElement.blur(); go('projects'); }); await wait(200);
  await p.click('.pjl-tags [data-act="pjl-tag"][data-v="q3"]'); await wait();
  ok(await p.$$eval('.pjl-row', e => e.length) === 1, 'tag filter on the projects page');
  await p.click('.pjl-tags [data-act="pjl-tag"][data-v=""]'); await wait();
  await p.click('[data-act="pjl-status"][data-v="someday"]'); await wait();
  ok(await p.$$eval('.pjl-row', e => e.length) === 0, 'status filter (Someday)');
  await p.click('[data-act="pjl-status"][data-v="active"]'); await wait();
  // reorder within an area
  await ev(() => { const a = S.settings.areas[0].id; const np = createProject({ name: 'Garden shed', areaId: a }); window.__shed = np.id; }); await wait(200);
  const shedArea = await ev(() => S.projects[window.__shed].areaId);
  await ev(([a]) => ProjectUI.projectsReorder(window.__shed, a, 0), [shedArea]); await wait(200);
  ok(await p.$eval(`[data-pjl-area="${shedArea}"] .pjl-row`, e => e.dataset.pjl) === await ev(() => window.__shed), 'reorder within an area puts the project first');
  await p.click(`.pjl-row[data-pjl="${kitchen}"] .row-title`); await wait(250);
  ok(await ev(k => S.route === 'project-' + k, kitchen), 'clicking a project row opens it');

  /* ---------- 8. project header + section add buttons ---------- */
  ok(await p.$('#projHead .pj-progrow .pj-prog'), 'project header shows a progress bar');
  ok(await p.$$eval('#projHead .pj-tagchip', e => e.map(x => x.textContent).join()) === '#home-improvement,#q3', 'project tags show as chips in the header');
  const sec = await ev(k => S.projects[k].sections[0], kitchen);
  await p.click(`.pj-secadd[data-v="${sec.id}"]`); await wait(250);
  ok(await p.$(`[data-form="pj-sec-add"][data-v="${sec.id}"] input`), 'section + opens an inline add field');
  await p.fill(`[data-form="pj-sec-add"][data-v="${sec.id}"] input`, 'Sectioned task'); await p.press(`[data-form="pj-sec-add"][data-v="${sec.id}"] input`, 'Enter'); await wait(250);
  ok(await ev(([k, s]) => { const t = Object.values(S.tasks).find(t => t.title === 'Sectioned task'); return t && t.projectId === k && t.sectionId === s; }, [kitchen, sec.id]), 'task added straight into that section');
  ok(await ev(() => document.activeElement && document.activeElement.closest('[data-form="pj-sec-add"]') !== null), 'section add field keeps focus for the next task');

  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await ctx.close();

  /* ---------- 9. 400px + dark ---------- */
  const m = await boot(b, { viewport: { width: 400, height: 820 }, colorScheme: 'dark', hasTouch: true });
  const q = m.p;
  const sw = () => q.evaluate(() => document.documentElement.scrollWidth);
  ok(await sw() <= 400, '400px inbox with star + destination fits: ' + await sw());
  ok(await q.isVisible('#qaForm .qa-star'), 'star visible at 400px');
  await q.evaluate(() => go('projects')); await q.waitForTimeout(250);
  ok(await sw() <= 400, '400px projects page fits');
  await q.screenshot({ path: path.resolve(__dirname, 'ui-interact-projects-400-dark.png') });
  const id2 = await q.evaluate(() => Object.values(S.tasks).find(t => t.status === 'next').id);
  await q.evaluate(id => openDrawer(id), id2); await q.waitForTimeout(200);
  ok(await q.evaluate(() => { const d = document.getElementById('drawer'); return d.scrollWidth <= d.clientWidth + 1; }), '400px drawer groups fit');
  await q.screenshot({ path: path.resolve(__dirname, 'ui-interact-drawer-400-dark.png') });
  await q.evaluate(() => { closeDrawer(); go('next'); }); await q.waitForTimeout(200);
  const rid = await q.$eval('#viewBody .row[data-id]', e => e.dataset.id);
  await q.evaluate(id => { const r = document.querySelector(`#viewBody .row[data-id="${id}"]`); const bb = r.getBoundingClientRect(); window.Interact.openMenu(id, bb.right - 10, bb.top + 10); }, rid);
  await q.waitForTimeout(150);
  ok(await q.evaluate(() => { const r = document.getElementById('ctxMenu').getBoundingClientRect(); return r.left >= 0 && r.right <= 400; }), 'context menu stays on screen at 400px');
  await q.screenshot({ path: path.resolve(__dirname, 'ui-interact-menu-400-dark.png') });
  ok(!m.errs.length, 'no page errors at 400px: ' + m.errs.join(' | '));
  await b.close();
  console.log(`ui-interact smoke: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
