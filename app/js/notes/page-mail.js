"use strict";
/* Trellis: send a page by e-mail (docs/benchmarks/GAPS-XWIKI.md rows 22 and 42).
 *
 * Page More → "Send by e-mail" opens the reader's own mail program (a mailto: link; nothing is sent by Trellis and
 * no server is asked) with the page's title as the subject and its text, as exported Markdown, as the message. A page
 * that has a public link (Share and publish) starts with that link. A mailto: link cannot be long, so a long page is
 * cut at the end of a line and ends with "…"; a toast then says so.
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js). No start-up code.
 * Action: pmail-send. API: AFP.mail = {LIMIT, draft(pid) → {subject, body, cut, url, href} or null}.
 * Strings: pmail.* (lazy). Tests: test/wiki-tools.smoke.js (WKT-19).
 */
(function () {
  const T = LXP("pmail."), LIMIT = 1800; // the longest message, counted as it travels in the link (percent-encoded)
  const size = s => encodeURIComponent(s).length;
  /** A text cut to fit n encoded characters: whole lines while one fits, else whole characters; "…" marks the cut. */
  function fit(text, n) {
    if (size(text) <= n) return { text, cut: false };
    const lines = text.split("\n"), out = []; let used = 0;
    for (const l of lines) { const add = size(l) + 3; if (used + add > n - 12) break; out.push(l); used += add; }
    let t = out.join("\n").trimEnd();
    if (!t) { const cs = Array.from(lines[0]); while (cs.length && size(cs.join("")) > n - 12) cs.pop(); t = cs.join(""); }
    return { text: t + "\n…", cut: true };
  }
  /** The e-mail for a page: subject (its title), body (its public link when it has one, then its text), whether the text was cut, the link. */
  function draft(pid) {
    const p = AFP.get(pid); if (!p || p.deletedAt) return null;
    const pub = DocsPublish.mine()["page:" + p.id], url = pub && /^https:\/\//.test(String(pub.url || "")) ? String(pub.url) : "";
    const md = String(AFP.pageMd(p)).replace(/^# .*\n+/, "").trim(), f = fit(md, LIMIT - (url ? size(url) + 6 : 0));
    const subject = AFP.titleOf(p), body = (url ? url + "\n\n" : "") + f.text;
    return { subject, body, cut: f.cut, url, href: `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` };
  }
  ACT["pmail-send"] = (el, e, c) => {
    const d = draft(c.v); closeModal(); if (!d) return;
    const a = document.createElement("a"); a.href = d.href; a.hidden = true; document.body.appendChild(a); try { a.click(); } finally { a.remove(); } // a click on a link: the browser hands mailto: to the mail program
    if (d.cut) toast(T("cut", "A long page: the e-mail holds its first part. Export the page to send all of it."));
  };
  AFP.moreItems.push((p, b) => (p.deletedAt ? "" : b("pmail-send", "link", T("menu", "Send by e-mail"))));
  AFP.mail = { LIMIT, draft };
})();
