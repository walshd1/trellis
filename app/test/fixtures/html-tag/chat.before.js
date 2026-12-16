/* Fixture for app/test/html-tag.smoke.js (HT-45): js/ai/chat.js exactly as it was before its markup moved to the html
 * tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the same
 * markup. Never loaded by the app. The original header follows. */
/* AI chat: answer actions (add to page, copy, make tasks, regenerate) and saved chats on this device (W10A: merged test hook; prefix w10a).
 * Loads lazily, in the "ai" Lazy group (js/settings/ai-switch.js, which defines W10A); the Starter space palette row keeps this
 * file's start-up place in js/settings/ai-switch-tail.js. */
"use strict";
(() => {
  if (typeof window === "undefined") return;
  const IT = LXP("w10a.");
  const W = window;
  const lsGet = lsGetJSON, lsSet = lsSetJSON; // js/core/core.js
  const T = W10A.test; // test hooks

  /* ======================================================================
     AI CHAT: ANSWER ACTIONS AND SAVED CHATS
     ====================================================================== */
  const CHAT_KEY = "w10a-chats-v1";
  const CS = { cur: null, ren: null, del: null, booted: false };
  const chA = () => (W.AFA && W.AFA.chat) || null;
  const chatsLoad = () => { const v = lsGet(CHAT_KEY, null); return v && v.v === 1 && Array.isArray(v.list) ? v.list : []; };
  const chatsSave = list => lsSet(CHAT_KEY, { v: 1, list: list.slice(0, 100) });
  /** A saved chat's title: its first question, shortened, else "New chat". */
  const chatTitle = msgs => { const u = (msgs || []).find(m => m.role === "user"); return u ? String(u.content).replace(/\s+/g, " ").trim().slice(0, 60) : IT("chatUntitled", "New chat"); };
  const srcNow = () => (typeof lpGet === "function" ? lpGet("afaChatSrc", null) : null);
  /** Save the open conversation (creates an entry on its first message). Only roles and text are kept. */
  function persist() {
    const A = chA(); if (!A || !A.st.msgs.length) return null;
    const list = chatsLoad(); const now = Date.now(); let c = CS.cur && list.find(x => x.id === CS.cur);
    if (!c) { c = { id: "c" + now.toString(36) + Math.random().toString(36).slice(2, 6), title: chatTitle(A.st.msgs), created: now }; list.unshift(c); CS.cur = c.id; }
    c.msgs = A.st.msgs.slice(-200).map(m => Object.assign({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0, 20000) }, m.outside === true ? { outside: true } : {}));
    c.src = srcNow(); c.at = now;
    list.sort((a, b) => (b.at || 0) - (a.at || 0)); chatsSave(list); return c;
  }
  const rerender = () => { const A = chA(); if (A && A.render) A.render(); else if (typeof renderBody === "function") renderBody(); };
  /** Send a question through AFA.chat and save the conversation before and after the answer. */
  async function send(q) {
    const A = chA(); if (!A || !String(q || "").trim()) return;
    const p = A.send(q); persist(); await p; persist(); rerender();
  }
  /** Open a saved chat: its messages and sources replace the current conversation. */
  function openChat(id) {
    const A = chA(); const c = chatsLoad().find(x => x.id === id); if (!A || !c) return;
    A.st.msgs = (c.msgs || []).map(m => Object.assign({ role: m.role, content: m.content }, m.outside === true ? { outside: true } : {})); A.st.error = ""; CS.cur = c.id; CS.ren = null; CS.del = null;
    if (c.src !== undefined && typeof lpSet === "function") lpSet("afaChatSrc", c.src || null);
    rerender();
  }
  /** Start a new, empty chat (not while an answer is on its way). */
  function newChat() { const A = chA(); if (!A) return; if (A.st.busy) return; A.st.msgs = []; A.st.error = ""; CS.cur = null; CS.ren = null; CS.del = null; rerender(); }
  /** Answer text with [t:id] / [p:id] citations turned into page links (pages) or titles (plain text). */
  const citeTitle = (k, id) => { if (k === "t") { const t = S.tasks[id]; return t ? t.title : ""; } const p = W.AFP && W.AFP.get && W.AFP.get(id); return p ? (W.AFP.titleOf ? W.AFP.titleOf(p) : p.title) || "" : ""; };
  /** Answer text with [t:id] / [p:id] citations turned into quoted titles (for copying). */
  const toPlain = md => String(md || "").replace(/\[([tp]):([\w-]+)\]/g, (m, k, id) => { const t = citeTitle(k, id); return t ? "“" + t + "”" : ""; }).replace(/[ \t]+\n/g, "\n").trim();
  /** Answer text with citations turned into [[task:…]] / [[page:…]] links (for adding to a page). */
  const toPageMd = md => String(md || "").replace(/\[([tp]):([\w-]+)\]/g, (m, k, id) => { const t = citeTitle(k, id); return t ? `[[${k === "t" ? "task" : "page"}:${id}|${t.replace(/[\]|\n]/g, " ")}]]` : ""; }).trim();
  const msgAt = i => { const A = chA(); const m = A && A.st.msgs[+i]; return m && m.role === "assistant" ? m : null; };
  /** The saved-chats side list: open, rename and delete, newest first. */
  function chatListHTML() {
    const list = chatsLoad(); const A = chA(); const busy = !!(A && A.st.busy);
    const fmt = at => { try { return new Date(at).toLocaleDateString(document.documentElement.lang || undefined, { month: "short", day: "numeric" }); } catch (e) { return ""; } };
    return `<aside class="w10a-chats" aria-label="${esc(IT("chats", "Saved chats"))}"><div class="w10a-chats-h"><b>${esc(IT("chats", "Saved chats"))}</b><button type="button" class="btn sm" data-act="w10a-chat-new" ${busy ? "disabled" : ""}>${ic("plus")}${esc(IT("newChat", "New chat"))}</button></div>
      ${list.length ? `<ul class="w10a-chat-list">${list.map(c => CS.ren === c.id
        ? `<li class="on"><form class="w10a-ren" data-form="w10a-chat-ren" data-id="${esc(c.id)}"><input class="ctl" name="t" value="${esc(c.title || "")}" maxlength="120" aria-label="${esc(IT("renameL", "Chat name"))}" autocomplete="off"><button class="btn sm primary">${esc(IT("save", "Save"))}</button></form></li>`
        : `<li class="${CS.cur === c.id ? "on" : ""}"><button type="button" class="w10a-chat-open" data-act="w10a-chat-open" data-v="${esc(c.id)}" ${busy ? "disabled" : ""} ${CS.cur === c.id ? 'aria-current="true"' : ""}><span class="w10a-ct">${esc(c.title || IT("chatUntitled", "New chat"))}</span><span class="muted w10a-small">${esc(fmt(c.at))} · ${esc(IT("msgN", "{count, plural, one {# message} other {# messages}}", { count: (c.msgs || []).length }))}</span></button>
          <button type="button" class="icon-btn sm" data-act="w10a-chat-ren" data-v="${esc(c.id)}" aria-label="${esc(IT("rename", "Rename"))}" title="${esc(IT("rename", "Rename"))}">${ic("edit")}</button>${CS.del === c.id
          ? `<button type="button" class="btn sm danger" data-act="w10a-chat-del" data-v="${esc(c.id)}">${esc(IT("confirmDel", "Confirm delete"))}</button>`
          : `<button type="button" class="icon-btn sm" data-act="w10a-chat-del" data-v="${esc(c.id)}" aria-label="${esc(IT("delete", "Delete"))}" title="${esc(IT("delete", "Delete"))}">${ic("trash")}</button>`}</li>`).join("")}</ul>`
        : `<p class="muted w10a-small">${esc(IT("chatsEmpty", "Your chats are saved here on this device. Open one to continue it."))}</p>`}</aside>`;
  }
  /** The actions under answer i: add to page, copy, make tasks and, for the last answer, regenerate. */
  function actsHTML(i, last) {
    const b = (act, icon, label) => `<button type="button" class="btn sm" data-act="${act}" data-v="${i}">${ic(icon)}${esc(label)}</button>`;
    return `<div class="w10a-acts" role="group" aria-label="${esc(IT("ansActs", "Answer actions"))}">${W.AFP && W.AFP.create ? b("w10a-ans-page", "note", IT("toPage", "Add to page")) : ""}${b("w10a-ans-copy", "copy", IT("copy", "Copy"))}${b("w10a-ans-tasks", "done", IT("makeTasks", "Make tasks"))}${last ? b("w10a-ans-regen", "repeat", IT("regen", "Regenerate")) : ""}</div>`;
  }
  if (typeof BODY !== "undefined" && BODY["afa-chat"]) Layers.add("body:afa-chat", (args, inner) => {
      const A = chA();
      if (A && !CS.booted) { CS.booted = true; if (!A.st.msgs.length && !CS.cur) { const last = chatsLoad()[0]; if (last) { A.st.msgs = (last.msgs || []).map(m => Object.assign({ role: m.role, content: m.content }, m.outside === true ? { outside: true } : {})); CS.cur = last.id; } } }
      return `<div class="w10a-chatwrap"><div class="w10a-chatmain">${inner(args)}</div>${chatListHTML()}</div>`;
  });
  AFTER.push(m => {
    if (!m || m.kind !== "afa-chat") return; const A = chA(); if (!A) return;
    const idx = A.st.msgs.map((x, i) => (x.role === "assistant" ? i : -1)).filter(i => i >= 0);
    $$(".afa-chat-log .afa-msg.assistant:not(.muted)").forEach((el, k) => { const i = idx[k]; if (i == null || el.querySelector(".w10a-acts")) return; el.insertAdjacentHTML("beforeend", A.st.busy ? "" : actsHTML(i, i === A.st.msgs.length - 1)); });
  });
  ACT["form:afa-chat"] = f => { const q = f.q.value; f.q.value = ""; send(q); }; actLayers("form:afa-chat"); // js/ai/chat.js: "Make changes" mode
  ACT["afa-chat-clear"] = () => newChat();
  ACT["w10a-chat-new"] = () => newChat();
  ACT["w10a-chat-open"] = (el, e, c) => openChat(c.v);
  ACT["w10a-chat-ren"] = (el, e, c) => { CS.ren = c.v; CS.del = null; rerender(); setTimeout(() => { const i = $(".w10a-ren input"); if (i) { i.focus(); i.select(); } }, 30); };
  ACT["form:w10a-chat-ren"] = f => { const list = chatsLoad(); const c = list.find(x => x.id === f.dataset.id); const v = f.t.value.replace(/\s+/g, " ").trim(); if (c && v) { c.title = v.slice(0, 120); chatsSave(list); } CS.ren = null; rerender(); };
  ACT["w10a-chat-del"] = (el, e, c) => {
    if (CS.del !== c.v) { CS.del = c.v; rerender(); return; }
    chatsSave(chatsLoad().filter(x => x.id !== c.v)); CS.del = null;
    if (CS.cur === c.v) { const A = chA(); if (A) { A.st.msgs = []; A.st.error = ""; } CS.cur = null; }
    rerender(); toast(IT("chatDeleted", "Chat deleted"));
  };
  ACT["w10a-ans-copy"] = (el, e, c) => {
    const m = msgAt(c.v); if (!m) return; const text = toPlain(m.content); T.lastCopy = text;
    const fallback = () => { try { const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast(IT("copied", "Copied")); } catch (x) { toast(IT("notCopied", "Couldn't copy. Select the text and copy it instead.")); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast(IT("copied", "Copied")), fallback); else fallback();
  };
  ACT["w10a-ans-regen"] = () => {
    const A = chA(); if (!A || A.st.busy) return; const ms = A.st.msgs; const i = ms.length - 1;
    if (i < 1 || ms[i].role !== "assistant" || ms[i - 1].role !== "user") return;
    const q = ms[i - 1].content; ms.splice(i - 1, 2); send(q);
  };
  ACT["w10a-ans-tasks"] = (el, e, c) => { const m = msgAt(c.v); if (!m || !W.AFA || !W.AFA.openWriter) return; W.AFA.openWriter({ text: toPlain(m.content), sel: null, title: IT("chatName", "AI chat"), outside: !!m.outside }, "items"); };
  ACT["w10a-ans-page"] = (el, e, c) => {
    const m = msgAt(c.v); if (!m || !W.AFP) return; const A = chA();
    const pages = (W.AFP.pages ? W.AFP.pages() : []).filter(p => !p.deletedAt).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 200);
    const q = (A.st.msgs[+c.v - 1] || {}).content || "";
    openModal(`<h2>${esc(IT("toPageT", "Add the answer to a page"))}</h2><form class="stack" data-form="w10a-ans-page" data-i="${esc(String(c.v))}" autocomplete="off">
      <label class="lbl">${esc(IT("pageL", "Page"))}<select class="ctl" name="pg" data-act-change="w10a-pg-pick"><option value="__new">${esc(IT("newPage", "New page"))}</option>${pages.map(p => `<option value="${esc(p.id)}">${esc((W.AFP.titleOf ? W.AFP.titleOf(p) : p.title) || IT("untitled", "Untitled"))}</option>`).join("")}</select></label>
      <label class="lbl w10a-newtitle">${esc(IT("newPageTitle", "Title of the new page"))}<input class="ctl" name="title" value="${esc(String(q).replace(/\s+/g, " ").trim().slice(0, 80))}" maxlength="300"></label>
      <p class="muted w10a-small">${esc(IT("toPageSub", "Items the answer cites become links on the page. An existing page gets the answer at the end."))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("toPage", "Add to page"))}</button></div></form>`);
  };
  ACT["w10a-pg-pick"] = el => { const l = $("#modalWrap .w10a-newtitle"); if (l) l.hidden = el.value !== "__new"; };
  ACT["form:w10a-ans-page"] = f => {
    const m = msgAt(f.dataset.i); if (!m || !W.AFP) return closeModal(); const md = toPageMd(m.content); const id = f.pg.value; let p, undo;
    if (m.outside && W.AFA && W.AFA.toReview) { // session rule (js/ai/ai-writer.js): an answer that saw outside content goes to the review list
      closeModal(); return W.AFA.toReview([id === "__new" ? { k: "page.create", f: { title: f.title.value.trim() || IT("chatName", "AI chat"), body: md } } : { k: "page.update", id, f: {}, append: md }]);
    }
    if (id === "__new") { p = W.AFP.create({ title: f.title.value.trim() || IT("chatName", "AI chat"), body: md }); undo = () => { W.AFP.trash(p.id); if (W.AFP.purge) W.AFP.purge(p.id); }; }
    else { const p0 = W.AFP.get(id); if (!p0) return closeModal(); const before = p0.body || ""; p = W.AFP.update(id, { body: (before.replace(/\s+$/, "") ? before.replace(/\s+$/, "") + "\n\n" : "") + md }); undo = () => W.AFP.update(id, { body: before }); }
    closeModal(); T.lastPageId = p && p.id;
    if (typeof toastActions === "function" && p) toastActions(IT("addedToPage", "Added to “{name}”", { name: (W.AFP.titleOf ? W.AFP.titleOf(p) : p.title) || "" }), [{ label: IT("openPage", "Open page"), run: () => go("page-" + p.id) }, { label: IT("undo", "Undo"), run: undo }]);
    else toast(IT("addedToPage", "Added to “{name}”", { name: (p && p.title) || "" }), undo);
  };

  addStyle(`
.w10a-small{font-size:12px}
.w10a-chatwrap{display:flex;gap:16px;align-items:flex-start;max-width:1120px}
.w10a-chatmain{flex:1;min-width:0}
.w10a-chatmain [data-act="afa-chat-clear"]{display:none}
.w10a-chats{flex:0 0 250px;display:flex;flex-direction:column;gap:8px;border:1px solid var(--line);border-radius:10px;padding:10px;background:var(--surface);max-height:75vh;overflow:auto;order:-1}
.w10a-chats-h{display:flex;align-items:center;justify-content:space-between;gap:8px}
.w10a-chat-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.w10a-chat-list li{display:flex;align-items:center;gap:2px;border-radius:8px}
.w10a-chat-list li.on{background:var(--accent-soft)}
.w10a-chat-open{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:1px;text-align:start;background:none;border:0;color:var(--fg);padding:6px 8px;border-radius:8px;cursor:pointer;font:inherit}
.w10a-chat-open:hover{background:var(--surface-2)}
.w10a-ct{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
.w10a-ren{display:flex;gap:4px;width:100%;padding:4px}.w10a-ren .ctl{flex:1;min-width:0}
.w10a-acts{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;padding-top:6px;border-top:1px solid var(--line)}
.w10a-acts .btn{font-size:12px}
@media (max-width:760px){.w10a-chatwrap{flex-direction:column}.w10a-chats{flex:none;width:100%;max-height:none;order:0}}
`);

  /* AI builder entry points (prefix aib, CONTRACT.md "AI builder"); the work is in js/ai/ai-build.js, ai-canvas.js and
     ai-context.js, loaded on first use after the html tag (js/core/html-tag.js). The whiteboard, page block menu and page chat parts wait for every script. */
  const L = LXP("aib."), H = { build: false };
  const B = () => lzJS("core/html-tag").then(() => lzJS("ai/ai-build")), lz = { 0: B, c: () => B().then(() => lzJS("ai/ai-canvas")), x: () => B().then(() => lzJS("ai/ai-context")) };
  const run = (f, m, ...a) => lz[f]().then(() => window.AIB[m](...a)).catch(e => toast(String((e && e.message) || e)));
  Layers.add("body:afa-chat", (a, inner) => inner(a).replace('<form class="afa-chat-form"', `<label class="switch aib-mode"><input type="checkbox" data-act-change="aib-mode"${H.build ? " checked" : ""}><span>${esc(L("mode"))}</span></label>$&`));
  ACT["aib-mode"] = el => { H.build = el.checked; };
  Layers.add("act:form:afa-chat", (a, inner) => { if (!H.build) return inner(a); const q = a[0].q.value; a[0].q.value = ""; return run(0, "send", q); });
  ACT["aib-start"] = () => run(0, "starter");
  AFTER.push(m => { const b = m && m.kind === "om-lib" && document.querySelector("#viewBody .om-bar"); if (b && !b.querySelector(".aib-st")) b.insertAdjacentHTML("beforeend", `<button type="button" class="btn aib-st" data-act="aib-start">${ic("spark")}${esc(L("st"))}</button>`); });
  /** The whiteboard menu, the page block menu and the page chat's extra context (once every start-up script has run). */
  const lateParts = () => {
    const R = Edgeless._;
    R.hooks.menu.push(s => (R.ro() ? [] : [[L("wbBrain"), "aib-wb"]].concat(s.length ? [[L("wbTasks"), "aib-wb-tasks"], [L("wbReal"), "aib-wb-real"]] : [])));
    ["", "-tasks", "-real"].forEach(k => { ACT["aib-wb" + k] = () => { R.closeMenus(); run("c", "wb" + k); }; });
    AFE.registerBlockMenu((st, b) => (b.closest("#viewBody .afp-seg") && (b.tagName === "FIGURE" || b.querySelector(":scope > img")) ? [{ icon: "✦", label: L("img"), run: (s, x) => run("c", "touchUp", s, x) }] : []));
    DocsAI.ctxMore.push({ id: "aib", opts: () => `<optgroup label="${esc(L("more"))}">${["file", "att", "coll", "ws"].map(k => `<option value="x:aib:${k}">${esc(L("c" + k))}</option>`).join("")}</optgroup>`, pick: (v, add, pid) => run("x", "pick", v, add, pid) });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", lateParts, { once: true }); else lateParts();
  Object.assign(W10A, { persist, chats: chatsLoad, openChat, newChat }); // the other w10a files add theirs
})();
