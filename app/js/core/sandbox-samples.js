/* Sandbox samples, localised, with checklists (W6U_SB_FILL; w6u).
 * Loaded by a classic script tag in index.html after js/core/sandbox.js, which calls window.W6U_SB_FILL after filling the
 * sandbox: sample tasks get their checklists, and task, project, section and area names are translated. Does nothing
 * outside the sandbox. No ACT, hooks or settings. Tests: test/wave6-ui.smoke.js. */
"use strict";
(() => {
  const IT = LXP("w6u.");

  /* ======================================================================
     4. SANDBOX SAMPLES: LOCALISED, WITH CHECKLISTS (Mindwtr A18)
     ====================================================================== */
  const SB_TXT = {
    "Refresh the kitchen": ["sb.kitchen", "Refresh the kitchen"], "Launch the club newsletter": ["sb.news", "Launch the club newsletter"],
    "Goal: lighter cabinets and new handles before the holidays.": ["sb.kitchenNote", "Goal: lighter cabinets and new handles before the holidays."],
    "First issue out by the end of the month.": ["sb.newsNote", "First issue out by the end of the month."],
    "Plan": ["sb.secPlan", "Plan"], "Buy": ["sb.secBuy", "Buy"], "Paint": ["sb.secPaint", "Paint"], "Home": ["sb.areaHome", "Home"], "Work": ["sb.areaWork", "Work"],
    "Measure the cabinet doors": ["sb.t1", "Measure the cabinet doors"], "Choose a paint colour": ["sb.t2", "Choose a paint colour"],
    "Order paint, primer and brushes": ["sb.t3", "Order paint, primer and brushes"], "Pick up new cabinet handles": ["sb.t4", "Pick up new cabinet handles"],
    "Paint the cabinet doors": ["sb.t5", "Paint the cabinet doors"], "Pick a newsletter tool": ["sb.t6", "Pick a newsletter tool"],
    "Draft the first issue": ["sb.t7", "Draft the first issue"], "Sections: welcome, upcoming events, member spotlight.": ["sb.t7n", "Sections: welcome, upcoming events, member spotlight."],
    "Logo files for the masthead": ["sb.t8", "Logo files for the masthead"], "Waiting for: the logo in SVG and PNG.": ["sb.t8n", "Waiting for: the logo in SVG and PNG."],
    "Outline the newsletter": ["sb.t9", "Outline the newsletter"], "Weekly team sync": ["sb.t10", "Weekly team sync"], "Water the plants": ["sb.t11", "Water the plants"],
    "Pay the rent": ["sb.t12", "Pay the rent"], "Book a dentist check-up": ["sb.t13", "Book a dentist check-up"], "Call the bank about the card fee": ["sb.t14", "Call the bank about the card fee"],
    "Idea: a weekend bike route along the river": ["sb.t15", "Idea: a weekend bike route along the river"], "Book flights for the March conference": ["sb.t16", "Book flights for the March conference"],
    "Check the early-bird deadline.": ["sb.t16n", "Check the early-bird deadline."], "Learn to bake sourdough": ["sb.t17", "Learn to bake sourdough"],
    "Visit Lisbon in the spring": ["sb.t18", "Visit Lisbon in the spring"], "Cabin Wi-Fi details": ["sb.t19", "Cabin Wi-Fi details"],
    "Network: cabin-guest\nThe router is behind the bookshelf.": ["sb.t19n", "Network: cabin-guest\nThe router is behind the bookshelf."],
    "Sketch the garden plan": ["sb.t20", "Sketch the garden plan"], "Reply to the venue about dates": ["sb.t21", "Reply to the venue about dates"], "Renew the passport": ["sb.t22", "Renew the passport"],
  };
  const SB_STEPS = {
    "Order paint, primer and brushes": [["sb.s3a", "Paint (2 litres)"], ["sb.s3b", "Primer"], ["sb.s3c", "Two brushes and a roller"]],
    "Draft the first issue": [["sb.s7a", "Welcome note"], ["sb.s7b", "Upcoming events"], ["sb.s7c", "Member spotlight"]],
    "Renew the passport": [["sb.s22a", "New photo"], ["sb.s22b", "Fill in the form"], ["sb.s22c", "Pay the fee"]],
    "Pick a newsletter tool": [["sb.s6a", "Compare three tools"], ["sb.s6b", "Check the free plan limits"]],
  };
  const sbT = s => { const m = SB_TXT[s]; return m ? IT(m[0], m[1]) : s; };
  /** In the sandbox only: give the sample tasks their checklists and translate the titles and notes of tasks, projects,
   * sections and areas into the UI language. */
  function sandboxFill() {
    if (!window.W5B_SANDBOX) return;
    Object.values(S.tasks).forEach(t => {
      const steps = SB_STEPS[t.title];
      if (steps && !(t.steps || []).length) t.steps = steps.map(([k, fb], i) => ({ id: newId(), text: IT(k, fb), done: i === 0 && t.title === "Renew the passport" }));
      t.title = sbT(t.title); if (t.notes) t.notes = sbT(t.notes);
    });
    Object.values(S.projects).forEach(p => { p.name = sbT(p.name); if (p.notes) p.notes = sbT(p.notes); (p.sections || []).forEach(s => { s.title = sbT(s.title); }); });
    (S.settings.areas || []).forEach(a => { a.name = sbT(a.name); });
  }
  window.W6U_SB_FILL = sandboxFill;
})();
