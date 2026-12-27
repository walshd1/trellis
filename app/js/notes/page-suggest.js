"use strict";
/* Trellis: suggested edits on a page (docs/benchmarks/GAPS-INDUSTRY.md row D13).
 *
 * Page → More → "Suggest edits" opens the page's text in an editor of its own. What is changed there is not written to
 * the page: it is kept beside it as a proposal (new page field `sugg: {body, base, by, at}`: the proposed Markdown, the
 * page's text it was made from, who and when). The page then shows a chip "Suggested edits: n" under its title.
 * The chip opens the review: the page's lines with each proposed change in place, removed words struck through and
 * added words marked, and Accept / Reject on every change, plus Accept all / Reject all. Accepting writes that change
 * into the page; rejecting drops it from the proposal; when none is left the proposal is gone.
 * If the page itself was edited after the proposal was made, the proposal is carried over to the new text: a proposed
 * change whose lines (or the lines next to them) were edited meanwhile no longer fits and is left out, and the review
 * says how many were.
 * Changes are found line by line (longest common subsequence, after the shared start and end are set aside); inside a
 * changed line the words are compared the same way. Texts too long to compare that way become one change.
 * Not for locked pages, slip-box notes and whiteboard pages. The proposal syncs with the page, so in a shared space
 * every member who can edit the page can make, accept and reject suggestions (there is no suggest-only role).
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js). No start-up code.
 * Actions: sg-edit, sg-save, sg-review, sg-acc, sg-rej, sg-all. API: AFP.suggest = {ranges(A, B), words(a, b),
 *   rebase(base, cur, prop), pending(page), count(page), save(id, text), resolve(id, k, accept), resolveAll(id, accept)}.
 * Strings: sg.* (lazy). Tests: test/industry-gaps.smoke.js (IG-66), test/industry-gaps.test.js (IGU-56).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("sg."), CAP = 4e6;
  const linesOf = s => String(s == null ? "" : s).replace(/\r\n?/g, "\n").split("\n");
  /** Where two lists differ: [{a0, a1, b0, b1}], each meaning "A[a0..a1) became B[b0..b1)", in order. The shared start
      and end are set aside, the middle is matched by its longest common subsequence; a middle too large for that
      (more than four million pairs) is one change. */
  function ranges(A, B) {
    const n = A.length, m = B.length; let s = 0, ea = n, eb = m;
    while (s < n && s < m && A[s] === B[s]) s++;
    while (ea > s && eb > s && A[ea - 1] === B[eb - 1]) { ea--; eb--; }
    const N = ea - s, M = eb - s;
    if (!N && !M) return [];
    if (!N || !M || N * M > CAP) return [{ a0: s, a1: ea, b0: s, b1: eb }];
    const W = M + 1, t = new Uint32Array((N + 1) * W); // t[i * W + j]: the common length of A from s + i and B from s + j
    for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--) t[i * W + j] = A[s + i] === B[s + j] ? t[(i + 1) * W + j + 1] + 1 : Math.max(t[(i + 1) * W + j], t[i * W + j + 1]);
    const out = []; let i = 0, j = 0, cur = null;
    while (i < N || j < M) {
      if (i < N && j < M && A[s + i] === B[s + j]) { if (cur) { out.push(cur); cur = null; } i++; j++; continue; }
      cur = cur || { a0: s + i, a1: s + i, b0: s + j, b1: s + j };
      if (j >= M || (i < N && t[(i + 1) * W + j] >= t[i * W + j + 1])) cur.a1 = s + ++i; else cur.b1 = s + ++j;
    }
    if (cur) out.push(cur);
    return out;
  }
  /** Two lines compared word by word: [{op: "same" | "del" | "add", text}], in reading order (spaces are words too). */
  function words(a, b) {
    const X = String(a).match(/\s+|\S+/g) || [], Y = String(b).match(/\s+|\S+/g) || [], out = []; let i = 0;
    const put = (op, text) => { if (text) out.push({ op, text }); };
    for (const h of ranges(X, Y)) { put("same", X.slice(i, h.a0).join("")); put("del", X.slice(h.a0, h.a1).join("")); put("add", Y.slice(h.b0, h.b1).join("")); i = h.a1; }
    put("same", X.slice(i).join("")); return out;
  }
  /** A proposal made from `base`, carried over to `cur` (the page as it is now): the proposed changes that touch no line
      edited meanwhile (nor a line next to one) are made in `cur`. @returns {{body: string, dropped: number}} */
  function rebase(base, cur, prop) {
    const A = linesOf(base), C = linesOf(cur), P = linesOf(prop), hc = ranges(A, C), hp = ranges(A, P);
    const keep = hp.filter(h => !hc.some(c => h.a0 <= c.a1 && c.a0 <= h.a1)), out = []; let i = 0, ci = 0, pi = 0;
    for (;;) {
      const c = hc[ci], p = keep[pi];
      if (c && c.a0 === i) { for (let k = c.b0; k < c.b1; k++) out.push(C[k]); i = c.a1; ci++; }
      else if (p && p.a0 === i) { for (let k = p.b0; k < p.b1; k++) out.push(P[k]); i = p.a1; pi++; }
      else if (i < A.length) out.push(A[i++]);
      else break;
    }
    return { body: out.join("\n"), dropped: hp.length - keep.length };
  }
  /** Whether a page can carry suggestions: not trashed, not locked, not a slip-box note, not a whiteboard page. */
  const fits = p => !!p && !p.deletedAt && !p.locked && !(p.zk && p.zk.id && !p.zk.box) && p.mode !== "edgeless";
  let memo = null; // the last pending() answer: the review and the chip ask for the same page many times
  /** A page's proposal against the page as it is now: {body, dropped, by, at}; null when there is none or nothing differs. */
  function pending(p) {
    const s = p && p.sugg; if (!s || typeof s.body !== "string") return null;
    const cur = String(p.body || ""), base = typeof s.base === "string" ? s.base : cur;
    if (memo && memo.cur === cur && memo.base === base && memo.prop === s.body) return memo.v;
    const r = base === cur ? { body: s.body, dropped: 0 } : rebase(base, cur, s.body);
    const v = r.body === cur ? null : Object.assign(r, { by: String(s.by || ""), at: s.at || 0, n: ranges(linesOf(cur), linesOf(r.body)).length });
    memo = { cur, base, prop: s.body, v }; return v;
  }
  /** How many proposed changes a page has. */
  const count = p => { const x = pending(p); return x ? x.n : 0; };
  const keepAs = (x, body, base) => ({ body, base, by: x.by, at: x.at });
  /** Keep a proposed text for a page (the same text as the page: no proposal). @returns {number} the changes proposed; -1 when the page takes none */
  function save(id, text) {
    const p = AFP.get(id); if (!fits(p)) return -1; const cur = String(p.body || ""); text = String(text == null ? "" : text);
    AFP.update(id, { sugg: text === cur ? null : { body: text, base: cur, by: String(S.settings.myName || ""), at: Date.now() } });
    return count(AFP.get(id));
  }
  /** Accept (write into the page) or reject (drop from the proposal) the k-th proposed change. @returns {boolean} whether there was one */
  function resolve(id, k, accept) {
    const p = AFP.get(id), x = fits(p) ? pending(p) : null; if (!x) return false;
    const cur = String(p.body || ""), A = linesOf(cur), B = linesOf(x.body), h = ranges(A, B)[k]; if (!h) return false;
    if (accept) { const body = A.slice(0, h.a0).concat(B.slice(h.b0, h.b1), A.slice(h.a1)).join("\n"); AFP.update(id, { body, sugg: body === x.body ? null : keepAs(x, x.body, body) }); }
    else { const prop = B.slice(0, h.b0).concat(A.slice(h.a0, h.a1), B.slice(h.b1)).join("\n"); AFP.update(id, { sugg: prop === cur ? null : keepAs(x, prop, cur) }); }
    return true;
  }
  /** Accept or reject every proposed change of a page. @returns {boolean} whether there was any */
  function resolveAll(id, accept) { const p = AFP.get(id), x = fits(p) ? pending(p) : null; if (!x) return false; AFP.update(id, accept ? { body: x.body, sugg: null } : { sugg: null }); return true; }

  /* ---------------------------------------------------------------- the editor of a proposal */
  let ed = null;
  /** Open the proposal's editor for a page: the proposal so far, else the page's text. */
  function edit(id) {
    const p = AFP.get(id); if (!fits(p)) return; const x = pending(p);
    openModal(String(html`<h2>${T("suggest", "Suggest edits")}</h2><p class="muted">${T("hint", "Change the text below. The page stays as it is until your changes are accepted.")}</p>
      <div class="sg-ed" data-sg-ed="${id}"></div>
      <div class="hstack sg-btns"><button type="button" class="btn primary" data-act="sg-save" data-v="${id}">${T("save", "Save suggestions")}</button><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button></div>`));
    const host = document.querySelector("#modalWrap [data-sg-ed]"); if (host) ed = AFE.mount(host, { value: x ? x.body : String(p.body || ""), label: T("suggest", "Suggest edits"), onChange: () => {} });
  }

  /* ---------------------------------------------------------------- the review */
  const line = s => (s === "" ? "¶" : s); // an empty line that is added or removed still needs something to show
  const del = s => html`<del><span class="sr-only">${T("del", "Removed:")} </span>${s}</del>`;
  const ins = s => html`<ins><span class="sr-only">${T("ins", "Added:")} </span>${s}</ins>`;
  /** The unchanged lines between two changes: all of them up to four, else the two next to each change with "⋯" between. */
  function same(L, first, last) {
    if (!L.length) return "";
    const row = s => html`<div class="sg-same" dir="auto">${s}</div>`, gap = html`<div class="sg-same muted" aria-hidden="true">⋯</div>`;
    if (L.length <= 4) return L.map(row);
    return [first ? "" : L.slice(0, 2).map(row), gap, last ? "" : L.slice(-2).map(row)];
  }
  /** One proposed change: line by line with the words compared when as many lines come as go, else the old lines and then the new. */
  function hunk(id, A, B, h, k) {
    const a = A.slice(h.a0, h.a1), b = B.slice(h.b0, h.b1);
    const body = a.length === b.length ? a.map((l, i) => html`<div dir="auto">${words(l, b[i]).map(w => (w.op === "del" ? del(w.text) : w.op === "add" ? ins(w.text) : w.text))}</div>`)
      : [a.map(l => html`<div dir="auto">${del(line(l))}</div>`), b.map(l => html`<div dir="auto">${ins(line(l))}</div>`)];
    return html`<div class="sg-hunk" data-sg-k="${k}"><div class="sg-text">${body}</div><div class="sg-acts"><button type="button" class="btn sm primary" data-act="sg-acc" data-v="${id}" data-k="${k}">${T("accept", "Accept")}</button><button type="button" class="btn sm" data-act="sg-rej" data-v="${id}" data-k="${k}">${T("reject", "Reject")}</button></div></div>`;
  }
  /** Open (or draw again) the review of a page's proposed changes; with none left the dialog closes. */
  function review(id) {
    const p = AFP.get(id), x = fits(p) ? pending(p) : null;
    if (!x) { closeModal(); return; }
    const A = linesOf(p.body || ""), B = linesOf(x.body), hs = ranges(A, B), parts = []; let at = 0;
    hs.forEach((h, k) => { parts.push(same(A.slice(at, h.a0), k === 0, false), hunk(id, A, B, h, k)); at = h.a1; });
    parts.push(same(A.slice(at), false, true));
    openModal(String(html`<h2>${T("review", "Review suggested edits")}</h2>
      <p class="muted sg-by">${x.by ? T("by", "Suggested by {name}", { name: x.by }) + " · " : ""}${T("chip", "Suggested edits: {n}", { n: hs.length })}${x.dropped ? " · " + T("dropped", "Left out because the page changed there: {n}", { n: x.dropped }) : ""}</p>
      <div class="hstack sg-btns"><button type="button" class="btn sm primary" data-act="sg-all" data-v="${id}" data-k="1">${T("acceptAll", "Accept all")}</button><button type="button" class="btn sm" data-act="sg-all" data-v="${id}" data-k="0">${T("rejectAll", "Reject all")}</button><button type="button" class="btn sm" data-act="sg-edit" data-v="${id}">${T("more", "Keep suggesting")}</button><button type="button" class="btn sm" data-act="close-modal">${LX("common.close", "Close")}</button></div>
      <div class="sg-doc">${parts}</div>`));
  }
  /** After a change was accepted or rejected: draw the page again and the review, or say that all are handled. */
  function after(id) { render(); if (count(AFP.get(id))) review(id); else { closeModal(); toast(T("done", "All suggested edits are handled.")); } }
  Object.assign(ACT, {
    "sg-edit": (el, e, c) => { closeModal(); edit(c.v); },
    "sg-save": (el, e, c) => { const text = ed ? ed.getValue() : null; ed = null; closeModal(); if (text == null) return; const n = save(c.v, text); render(); toast(n > 0 ? T("saved", "Suggestions saved.") : T("noChange", "Nothing was changed, so there is nothing to suggest.")); },
    "sg-review": (el, e, c) => { closeModal(); review(c.v); },
    "sg-acc": (el, e, c) => { if (resolve(c.v, Number(el.dataset.k), true)) setTimeout(() => after(c.v), 0); },
    "sg-rej": (el, e, c) => { if (resolve(c.v, Number(el.dataset.k), false)) setTimeout(() => after(c.v), 0); },
    "sg-all": (el, e, c) => { if (resolveAll(c.v, el.dataset.k === "1")) setTimeout(() => after(c.v), 0); },
  });
  AFP.moreItems.push((p, b) => (fits(p) ? b("sg-edit", "check", T("suggest", "Suggest edits")) : ""));
  AFP.headExtras.push((p, kind) => { const n = kind === "pages" && fits(p) ? count(p) : 0; return n ? html`<button type="button" class="chip sg-chip" data-act="sg-review" data-v="${p.id}">✎ ${T("chip", "Suggested edits: {n}", { n })}</button>` : ""; });
  AFP.suggest = { ranges, words, rebase, pending, count, save, resolve, resolveAll };
  addStyle(`.sg-ed{border:1px solid var(--line);border-radius:8px;padding:8px;min-height:160px;max-height:55vh;overflow:auto;margin:8px 0}.sg-btns{gap:8px;flex-wrap:wrap;margin:8px 0}
  .sg-doc{max-height:60vh;overflow:auto}.sg-same{white-space:pre-wrap;word-break:break-word;padding:1px 8px;min-height:1.2em}.sg-hunk{display:flex;gap:8px;align-items:flex-start;border:1px solid var(--line);border-radius:8px;padding:8px;margin:6px 0}
  .sg-text{flex:1;min-width:0;white-space:pre-wrap;word-break:break-word}.sg-acts{display:flex;gap:6px;flex-wrap:wrap}.sg-text ins{text-decoration:none;background:color-mix(in srgb,#2e9e4f 24%,transparent)}.sg-text del{background:color-mix(in srgb,#d33 20%,transparent)}`);
})();
