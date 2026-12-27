/* Trellis: sample pages for the sandbox (docs/benchmarks/GAPS-XWIKI.md row 38).
 *
 * What it is: SandboxPages.fill() adds three small pages to the sandbox's in-memory library, in the interface language:
 * kitchen notes with a table and a checklist, a newsletter draft with headings, and a sub-page of ideas that the draft
 * links to. They are ordinary pages, so everything about pages can be tried on them; like the rest of the sandbox they
 * are never saved or synced (js/notes/pages-store.js keeps sandbox pages in memory). It does nothing outside the sandbox
 * and adds nothing when the pages are already there.
 * What loads it: js/core/sandbox.js, with lzJS, each time it fills the sandbox (Open and Reset). Not start-up code.
 * Tests: test/wiki-tools.smoke.js (WKT-17).
 */
"use strict";
const SandboxPages = (() => {
  const T = LXP("w6u.");
  /** Add the sample pages (once per filling of the sandbox). @returns {number} how many pages were added */
  function fill() {
    const t1 = T("sbp.p1", "Kitchen refresh: notes");
    if (!Sandbox.active || AFP.pages().some(p => p.title === t1)) return 0;
    let n = 0;
    Store.withOrigin("sandbox", () => {
      AFP.create({ title: t1, body: [
        "## " + T("sbp.hColours", "Paint colours"), "",
        `| ${T("sbp.cCol", "Colour")} | ${T("sbp.cWhere", "Where")} |`, "| --- | --- |",
        `| ${T("sbp.vSage", "Sage green")} | ${T("sbp.cDoors", "Cabinet doors")} |`, `| ${T("sbp.vWhite", "Warm white")} | ${T("sbp.cWalls", "Walls")} |`, "",
        "## " + T("sbp.hTodo", "Before painting"), "", "- [x] " + T("sbp.tA", "Remove the handles"), "- [ ] " + T("sbp.tB", "Sand and clean the doors")].join("\n") });
      const news = AFP.create({ title: T("sbp.p2", "Newsletter: first issue"), body: "" });
      const ideas = AFP.create({ title: T("sbp.p3", "Ideas for later issues"), parentId: news.id, body: ["- " + T("sbp.iA", "A reader's photo of the month"), "- " + T("sbp.iB", "A short interview with a new member")].join("\n") });
      AFP.update(news.id, { body: [
        "> " + T("sbp.intro", "A draft for the club's first issue. Edit anything here: the sandbox is never saved."), "",
        "## " + T("sb.s7a", "Welcome note"), "", "## " + T("sb.s7b", "Upcoming events"), "", "## " + T("sb.s7c", "Member spotlight"), "",
        `[[page:${ideas.id}|${AFP.titleOf(ideas).replace(/[\[\]|]/g, " ")}]]`].join("\n") });
      n = 3;
    });
    scheduleRender();
    return n;
  }
  return { fill };
})();
