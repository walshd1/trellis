"use strict";
/* Trellis: a page verified by an owner until a date (docs/benchmarks/GAPS-INDUSTRY.md row D3).
 *
 * What it is: a page can carry a mark saying who checked that it is still right and until when the check holds.
 * While it holds, the page's header shows "Verified by <name> until <date>"; from the day after, the same place asks
 * for a new review. The Pages list can be asked for the pages whose review is due (AFP.reviewDue()).
 * Stored on the page: page.verified = {by, at, until}: the name typed (the user's own name by default), the time of
 * the check, and the last day it holds ("YYYY-MM-DD"). It syncs with the page. Removing the mark sets the field to null.
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js), with the page view. No start-up code.
 * Places: AFP.headExtras (the chip .pgv-chip, .pgv-ok or .pgv-due), AFP.moreItems ("Verify this page…").
 * Actions: pgv-open (the dialog), form:pgv-save, pgv-clear.
 * API: AFP.verifyState(page, today) → "" | "ok" | "due"; AFP.verifyUntil(today, days) → "YYYY-MM-DD";
 * AFP.reviewDue(today?) → the live pages whose review is due.
 * Strings: pgv.* (lazy). Tests: test/industry-gaps.smoke.js (IG-47), test/industry-gaps.test.js (IGU-41).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("pgv."), DAY_RE = /^\d{4}-\d{2}-\d{2}$/, SPANS = [30, 90, 180, 365];
  /** Whether a page's check holds on a day: "" (no mark), "ok" (until that day included) or "due" (after it). */
  const verifyState = (p, day) => { const v = p && p.verified; return !v || !DAY_RE.test(String(v.until || "")) ? "" : v.until >= day ? "ok" : "due"; };
  /** The day a check made on a day holds until, some days later. */
  const verifyUntil = addDays; // (day, days) → "YYYY-MM-DD" (js/core/engine.js)
  const reviewDue = (day = today()) => AFP.pages({ all: true }).filter(p => verifyState(p, day) === "due");
  Object.assign(AFP, { verifyState, verifyUntil, reviewDue });
  AFP.headExtras.push((p, kind) => { const st = kind === "pages" ? verifyState(p, today()) : ""; if (!st) return "";
    const v = p.verified, who = String(v.by || "").trim();
    const text = st === "due" ? T("due", "Review due: verified until {date}", { date: fmtDate(v.until) }) : who ? T("okBy", "Verified by {name} until {date}", { name: who, date: fmtDate(v.until) }) : T("ok", "Verified until {date}", { date: fmtDate(v.until) });
    return html`<button type="button" class="chip pgv-chip pgv-${st}" data-act="pgv-open" data-v="${p.id}">${text}</button>`; });
  AFP.moreItems.push((p, b) => (p.deletedAt ? "" : b("pgv-open", "check", T("menu", "Verify this page…"))));
  Object.assign(ACT, {
    "pgv-open": (el, e, c) => { const p = AFP.get(c.v); if (!p) return; const day = today(), v = p.verified || {}, st = verifyState(p, day);
      openModal(String(html`<h2>${T("title", "Verify this page")}</h2><p class="sub">${T("sub", "Say that this page is still right, and until when. After that day the page asks for a new review.")}</p>
      <form data-form="pgv-save" data-v="${p.id}" class="stack pgv-form">
        <label class="stack">${T("by", "Checked by")}<input class="ctl" name="by" maxlength="100" value="${st ? v.by || "" : String(S.settings.myName || "").trim()}"></label>
        <label class="stack">${T("until", "Holds until")}<input class="ctl" type="date" name="until" required min="${day}" value="${st === "ok" ? v.until : verifyUntil(day, 90)}"></label>
        <div class="hstack pgv-spans" role="group" aria-label="${T("until", "Holds until")}">${SPANS.map(n => html`<button type="button" class="chip btnchip" data-act="pgv-span" data-v="${n}">${T("days", "{n} days", { n })}</button>`)}</div>
        <div class="hstack pgv-acts">${st ? html`<button type="button" class="btn" data-act="pgv-clear" data-v="${p.id}">${T("clear", "Remove the mark")}</button>` : ""}<button class="btn primary">${T("save", "Mark as verified")}</button></div>
      </form>`)); },
    "pgv-span": (el, e, c) => { const f = el.closest("form"); if (f) f.until.value = verifyUntil(today(), +c.v); },
    "form:pgv-save": f => { const until = f.until.value; if (!DAY_RE.test(until) || until < today()) return; closeModal();
      AFP.update(f.dataset.v, { verified: { by: f.by.value.trim().slice(0, 100), at: Date.now(), until } }); toast(T("done", "Marked as verified until {date}.", { date: fmtDate(until) })); },
    "pgv-clear": (el, e, c) => { const p = AFP.get(c.v); if (!p) return; closeModal(); AFP.update(p.id, { verified: null }); toast(T("cleared", "The mark was removed.")); },
  });
  addStyle(`.pgv-chip{align-self:flex-start;cursor:pointer}.pgv-ok{background:color-mix(in srgb,var(--ok,var(--accent)) 18%,transparent)}
  .pgv-due{background:color-mix(in srgb,var(--danger) 18%,transparent)}.pgv-spans{flex-wrap:wrap}.pgv-acts{justify-content:flex-end}`);
})();
