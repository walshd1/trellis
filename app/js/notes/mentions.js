/* Mentions (W9A; prefix w9a, w12u): @name mentions of the user in tasks, comments and pages, with an unread state per device
 * (localStorage, never synced), the sidebar count, archive / unarchive (one or all) and a notice when a new mention arrives.
 * Globals: W9A (test hook, W9A.test). Registers: AFTER (the check for new mentions); ACT w9a-men-open, w9a-men-all, w12u-men-arch / -unarch / -archall; BODY (the
 * Mentions view). Loads at start-up. Tests: test/wave9-ai.smoke.js, test/wave10-data.smoke.js. */
"use strict";
(() => {
  if (!W9A.test) return;
  const IT = LXP("w9a.");
  const W = window;
  const T = W9A.test;

  /* ======================================================================
     4. MENTIONS: UNREAD STATE AND NOTIFICATIONS (per device)
     ====================================================================== */
  const MEN_KEY = "w9a-men-v1";
  const menLoad = () => { try { const v = SafeJSON.or(localStorage.getItem(MEN_KEY), null); return v && v.v === 1 ? v : null; } catch (e) { return null; } };
  const menSave = st => { try { localStorage.setItem(MEN_KEY, JSON.stringify(st)); } catch (e) {} MEN.mem = st; };
  const MEN = { mem: null, at: 0 };
  const menState = () => MEN.mem || menLoad() || null;
  T.resetMentions = () => { MEN.mem = null; try { localStorage.removeItem(MEN_KEY); } catch (e) {} };
  const mKey = m => [m.task.id, m.where, m.person, m.where === "comment" ? m.at || 0 : "n"].join("|");
  const mentionsNow = () => (W.AFA && W.AFA.allMentions ? W.AFA.allMentions() : []);
  /** Compare the mentions now with the ones this device has seen; new ones typed elsewhere become unread and notify. */
  function menCheck() {
    if (!W.AFA || !W.AFA.allMentions || typeof S === "undefined" || !S.ready) return;
    const list = mentionsNow(); const keys = list.map(mKey);
    let st = menState();
    if (!st) { st = { v: 1, seen: {}, read: {} }; keys.forEach(k => { st.seen[k] = 1; st.read[k] = 1; }); menSave(st); return; }
    const fresh = []; let dirty = false;
    list.forEach((m, i) => {
      const k = keys[i]; if (st.seen[k]) return;
      st.seen[k] = 1; dirty = true;
      const local = S.openId === m.task.id && !document.hidden; // typed here, in the open task
      if (local) st.read[k] = 1; else fresh.push(m);
    });
    const live = new Set(keys); Object.keys(st.seen).forEach(k => { if (!live.has(k)) { delete st.seen[k]; delete st.read[k]; if (st.arch) delete st.arch[k]; dirty = true; } });
    if (dirty) menSave(st);
    if (fresh.length) { menNotify(fresh); sideRefresh(); }
  }
  /** A toast for mentions that just arrived (one: who and in which task, several: how many), and a system notification while the tab is hidden. */
  function menNotify(fresh) {
    const m = fresh[0];
    const msg = fresh.length === 1 ? IT("menNew", "New mention: @{person} in “{title}”", { person: m.person, title: m.task.title.slice(0, 80) }) : IT("menNewN", "{count, plural, one {# new mention} other {# new mentions}}", { count: fresh.length });
    T.lastNotice = msg;
    if (typeof toast === "function") toast(msg, null);
    if (typeof sysNotify === "function" && document.hidden) try { sysNotify(IT("menTitle", "Mentions"), msg, m.task.id); } catch (e) {}
  }
  /** The keys of the mentions shown before but not read or archived on this device. */
  const unreadKeys = () => { const st = menState(); if (!st) return new Set(); const ar = st.arch || {}; return new Set(mentionsNow().map(mKey).filter(k => st.seen[k] && !st.read[k] && !ar[k])); };
  /* Archive (AppFlowy notificationHub.archive*, wave 12): archived mentions leave the inbox for the Archived tab
     (and count as read); unarchive brings one back. Per device, like read state; entries go when the mention goes. */
  const archKeys = () => { const st = menState(); return new Set(Object.keys((st && st.arch) || {})); };
  /** Archive (also marking read) or unarchive mentions on this device, and refresh the sidebar count. @param {string[]} keys @param {boolean} on */
  const setArch = (keys, on) => { const st = menState() || { v: 1, seen: {}, read: {} }; st.arch = Object.assign({}, st.arch || {}); keys.forEach(k => { if (on) { st.arch[k] = 1; st.read[k] = 1; st.seen[k] = 1; } else delete st.arch[k]; }); menSave(st); sideRefresh(); };
  const sideRefresh = () => { try { if (typeof renderSide === "function") renderSide(); } catch (e) {} };
  const markRead = keys => { const st = menState(); if (!st) return; keys.forEach(k => { st.read[k] = 1; st.seen[k] = 1; }); menSave(st); sideRefresh(); };
  const navEntry = typeof NAV_EXTRA !== "undefined" && NAV_EXTRA.find(x => x.route === "mentions");
  if (navEntry) navEntry.count = () => { const n = unreadKeys().size; return n ? String(n) : ""; };
  if (typeof BODY !== "undefined" && BODY["afa-mentions"]) {
    BODY["afa-mentions"] = () => {
      const sel = S.ui.afaMen || ""; const arch = archKeys(); const every = mentionsNow(); const unread = unreadKeys();
      const archived = every.filter(m => arch.has(mKey(m))); const all = every.filter(m => !arch.has(mKey(m)));
      const list = sel === "__arch" ? archived : all.filter(m => (sel === "__unread" ? unread.has(mKey(m)) : !sel || m.person === sel));
      const A = (k, fb, v) => LX("w12u." + k, fb, v);
      const ps = [...new Set(all.map(m => m.person))];
      const L = (k, fb, v) => (typeof LX === "function" ? LX("afa." + k, fb, v) : fb);
      return `<div class="filters"><button type="button" class="chip btnchip ${sel ? "" : "on"}" data-act="afa-men" data-v="">${esc(L("menAll", "Everyone"))}</button><button type="button" class="chip btnchip ${sel === "__unread" ? "on" : ""}" data-act="afa-men" data-v="__unread">${esc(IT("menUnreadF", "Unread ({n})", { n: unread.size }))}</button>${ps.map(p => `<button type="button" class="chip btnchip ${sel === p ? "on" : ""}" data-act="afa-men" data-v="${esc(p)}">@${esc(p)}</button>`).join("")}<button type="button" class="chip btnchip ${sel === "__arch" ? "on" : ""}" data-act="afa-men" data-v="__arch">${esc(A("menArchived", "Archived ({n})", { n: archived.length }))}</button>${unread.size ? `<button type="button" class="btn sm" data-act="w9a-men-all">${esc(IT("menMarkAll", "Mark all as read"))}</button>` : ""}${sel !== "__arch" && list.length ? `<button type="button" class="btn sm" data-act="w12u-men-archall">${esc(A("menArchAll", "Archive all"))}</button>` : ""}</div>
      ${list.length ? `<div class="list afa-men-list">${list.map(m => { const k = mKey(m); const u = unread.has(k); return `<div class="row w9a-men-row ${u ? "w9a-unread" : ""}" data-act="w9a-men-open" data-id="${esc(m.task.id)}" data-k="${esc(k)}">${u ? `<span class="w9a-dot" aria-hidden="true"></span><span class="chip w9a-unread-chip">${esc(IT("menUnread", "Unread"))}</span>` : ""}<span class="chip">@${esc(m.person)}</span><span class="row-title">${esc(m.task.title)}</span><span class="muted afa-small">${esc(m.where === "comment" ? L("inComment", "in a comment") : L("inNotes", "in the notes"))} · ${esc(new Date(m.at).toLocaleDateString())}</span><button type="button" class="btn sm w9a-men-arch" data-act="${sel === "__arch" ? "w12u-men-unarch" : "w12u-men-arch"}" data-k="${esc(k)}" aria-label="${esc(sel === "__arch" ? A("menUnarchA", "Unarchive: {title}", { title: m.task.title }) : A("menArchA", "Archive: {title}", { title: m.task.title }))}">${esc(sel === "__arch" ? A("menUnarch", "Unarchive") : A("menArch", "Archive"))}</button></div>`; }).join("")}</div>` : (typeof emptyHTML === "function" ? emptyHTML("people", sel === "__arch" ? A("menNoArch", "No archived mentions") : sel === "__unread" ? IT("menNoUnread", "No unread mentions") : L("menNone", "No mentions yet"), sel === "__arch" ? A("menNoArchSub", "Archive a mention to move it here.") : L("menNoneSub", "Type @ and a name in a task's notes or comments.")) : "")}`;
    };
  }
  ACT["w12u-men-arch"] = (el, e) => { if (e) e.stopPropagation(); setArch([el.dataset.k], true); renderBody(); };
  ACT["w12u-men-unarch"] = (el, e) => { if (e) e.stopPropagation(); setArch([el.dataset.k], false); renderBody(); };
  ACT["w12u-men-archall"] = () => { const ar = archKeys(); const sel = S.ui.afaMen || ""; const un = unreadKeys(); setArch(mentionsNow().filter(m => !ar.has(mKey(m)) && (sel === "__unread" ? un.has(mKey(m)) : !sel || m.person === sel)).map(mKey), true); renderBody(); };
  ACT["w9a-men-open"] = (el) => { markRead([el.dataset.k]); openDrawer(el.dataset.id); if (typeof scheduleRender === "function") scheduleRender(); };
  ACT["w9a-men-all"] = () => { markRead([...unreadKeys()]); if (typeof invalidateHeader === "function") invalidateHeader(); renderBody(); if (typeof scheduleRender === "function") scheduleRender(); };
  AFTER.push(() => { try { menCheck(); } catch (e) { console.error(e); } }); // new mentions after each render (shared js/ai/ramble.js's entry, the file before this one, until AI went lazy)
  Object.assign(W9A, { menCheck, unreadKeys, markRead, archKeys, setArch });

  addStyle(`
.w9a-men-row.w9a-unread .row-title{font-weight:650}
.w9a-dot{width:8px;height:8px;border-radius:50%;background:var(--accent);flex:none}
.w9a-unread-chip{color:var(--accent);border-color:var(--accent)}
`);
})();
