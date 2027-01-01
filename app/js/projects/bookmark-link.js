/* Linked computers: which computers' file and command bookmarks may open on this one, and linking another (desktop app;
 * prefix bml, strings bml.*; ACT bml-open, bml-start, bml-answer, bml-remove). Loaded with js/projects/bookmark-run.js by the "w5b-bm"
 * Lazy group (js/projects/bookmarks.js) on the first click.
 * The desktop shell does everything that matters (desktop/src-tauri/src/signed_marks.rs: keys, the six digits, the list, and
 * the question each needs). This file carries three messages between the two computers through the synced library and draws
 * the dialog: neither it nor the library is trusted with more, since the digits differ if a message was changed on the way.
 * Data: S.settings.bookmarkLink = {"<attempt>:1" | ":2" | ":3": {m: message, at, updatedAt}} (synced; merged per entry, so
 * the two computers never overwrite each other; the computer that answered removes them, and a day later anyone does).
 * Tests: test/bookmark-link.smoke.js, test/bookmark-link.test.js. */
"use strict";
(() => {
  const W = globalThis.W5BUI; if (!W) return; // Node
  const { html } = HtmlTag, T = LXP("bml."), { tauri, META } = W._h, DAY = 864e5;
  const { inv, errText } = W.bmShell; // js/projects/bookmark-run.js, loaded before this file
  /** @type {{step: string, id: string, note: string, busy: boolean, links: any, timer: any, n: number}} step: "" | "started" | "answered" | "done" */
  const st = { step: "", id: "", note: "", busy: false, links: null, timer: null, n: 0 };
  const myName = () => String(META().get("deviceName", "") || T("thisPc", "Desktop")).slice(0, 40);
  const box = () => document.querySelector("#modalWrap .bml");
  /** The messages that came through the library, those a day old left out. @returns {Record<string, {m: string, at: number}>} */
  const messages = () => Object.fromEntries(Object.entries(S.settings.bookmarkLink || {}).filter(([k, v]) => /^[\w-]{1,80}:[123]$/.test(k) && v && typeof v.m === "string" && v.m.length <= 1000 && Math.abs(Date.now() - v.at) < DAY));
  /** Sync now with the library's provider, when one is set up, so the other computer gets the message soon. */
  const sync = () => { const p = (META().get("sync", {}) || {}).provider; if (p && typeof syncNow === "function") Promise.resolve().then(() => syncNow(p)).catch(() => {}); };
  /** Put message m of step n of this attempt into the library and send it on. @param {number} n @param {string} m */
  const send = (n, m) => { const at = Date.now(); setSetting("bookmarkLink", Object.assign({}, messages(), { [st.id + ":" + n]: { m, at, updatedAt: at } })); sync(); };
  /** An attempt another computer started and nobody has answered: its id and the name it gives, or null. */
  function offer() {
    const all = messages(), ids = Object.keys(all).filter(k => k.endsWith(":1") && k !== st.id + ":1" && !all[k.slice(0, -1) + "2"]).sort((a, b) => all[b].at - all[a].at);
    for (const k of ids) { const h = SafeJSON.or(all[k].m, null); if (h && typeof h.n === "string") return { id: k.slice(0, -2), name: h.n.slice(0, 40), m: all[k].m }; }
    return null;
  }
  const say = { started: () => T("waitOther", "Waiting. On the other computer, open Linked computers and choose Link there too."), answered: () => T("waitCode", "Waiting for the other computer…"), done: () => T("done", "Linked. Check that the other computer says so too.") };

  /** Draw the dialog, or draw it again when it is open. @param {boolean} [open] */
  function draw(open) {
    const b = box(); if (!b && !open) return; const o = st.step === "started" || st.step === "answered" ? null : offer(), list = (st.links && st.links.list) || [];
    const waiting = st.step === "started" || st.step === "answered";
    const h = html`<h2>${T("title", "Linked computers")}</h2>
      <p class="sub">${T("sub", "Bookmarks for files and commands open only on the computer where you added them, and on computers linked to it. Link two of your own computers that sync this library; have both in front of you.")}</p>
      ${list.length ? html`<ul class="bml-list">${list.map(l => html`<li>${l.name} <button type="button" class="btn sm" data-act="bml-remove" data-v="${l.k}" aria-label="${T("removeL", "Remove {name}", { name: l.name })}">${T("remove", "Remove")}</button></li>`)}</ul>` : html`<p class="muted">${T("none", "No other computer is linked to this one.")}</p>`}
      <p role="status" aria-live="polite">${st.note || (say[st.step] ? say[st.step]() : "")}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${T("close", "Close")}</button>
      ${waiting ? "" : o ? html`<button type="button" class="btn primary" data-act="bml-answer" data-v="${o.id}">${T("answer", "Link with {name}", { name: o.name })}</button>` : html`<button type="button" class="btn primary" data-act="bml-start">${T("start", "Link another computer")}</button>`}</div>`;
    const s = String(h); if (!b) openModal(`<div class="bml">${s}</div>`); else if (b.dataset.h !== s) { const a = b.contains(document.activeElement) && document.activeElement.dataset.act; b.innerHTML = s; const f = a && (b.querySelector(`[data-act="${a}"]`) || b.querySelector(".row-btns .btn")); if (f) f.focus(); }
    const now = box(); if (now) now.dataset.h = s;
  }
  const refresh = async () => { st.links = await inv("bookmark_links", {}); };
  /** Run one step; a failure ends the attempt and is shown. @param {() => Promise<void>} f */
  async function step(f) {
    if (st.busy) return; st.busy = true; st.note = "";
    try { await f(); } catch (e) { st.step = ""; st.note = errText(e); } finally { st.busy = false; draw(); }
  }
  /** Ask the shell to show the digits and link; the person's "no" ends the attempt. @param {string | null} reveal */
  async function confirm(reveal) {
    const ok = await inv("bookmark_link_confirm", { reveal, name: myName() });
    if (reveal) { const all = messages(); for (const n of "123") delete all[st.id + ":" + n]; setSetting("bookmarkLink", all); sync(); }
    st.step = ok ? "done" : ""; st.note = ok ? "" : T("no", "Not linked. If the codes were different, don't try again on this network or server until you know why."); await refresh();
  }
  /** Take the next step when the other computer's message has arrived. */
  function look() {
    if (!box()) { clearInterval(st.timer); st.timer = null; st.step = ""; return; } // closed: the attempt is given up
    const all = messages();
    if (st.step === "started" && all[st.id + ":2"]) step(async () => { send(3, await inv("bookmark_link_reveal", { answer: all[st.id + ":2"].m, name: myName() })); await confirm(null); });
    else if (st.step === "answered" && all[st.id + ":3"]) step(() => confirm(all[st.id + ":3"].m));
    else { if (++st.n % 4 === 0 && !st.busy) sync(); if (!st.busy) draw(); }
  }

  ACT["bml-open"] = async () => {
    if (!tauri()) return; Object.assign(st, { step: "", note: "", n: 0 });
    try { await refresh(); } catch (e) { st.links = null; st.note = errText(e); }
    closeModal(); draw(true); sync(); if (!st.timer) st.timer = setInterval(look, 1000);
  };
  ACT["bml-start"] = () => step(async () => { st.id = newId(); send(1, await inv("bookmark_link_start", { name: myName() })); st.step = "started"; });
  ACT["bml-answer"] = el => step(async () => { const o = offer(); if (!o || o.id !== el.dataset.v) return; st.id = o.id; send(2, await inv("bookmark_link_answer", { hello: o.m, name: myName() })); st.step = "answered"; });
  ACT["bml-remove"] = el => step(async () => { await inv("bookmark_link_remove", { k: el.dataset.v }); await refresh(); st.step = ""; st.note = T("removed", "Removed. Its bookmarks no longer open on this computer."); });
})();
