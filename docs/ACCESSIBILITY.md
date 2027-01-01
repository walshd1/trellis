# Accessibility

Trellis aims to meet WCAG 2.2 level AA. This page lists what is tested automatically, what the k-a11y audit fixed, the
gaps we know about, and a checklist for a manual pass with a screen reader. For a criterion-by-criterion self-assessment
against WCAG 2.2 AA (supported, partially supported or not applicable, with the test that covers each one), see
[ACCESSIBILITY-CONFORMANCE.md](ACCESSIBILITY-CONFORMANCE.md). It is a self-assessment, not an audit: the manual
screen-reader pass below and an outside audit are still to come.

## What is tested

`node app/test/a11y-audit.smoke.js` (ids KA11Y-xx) runs in Chromium through Playwright, with the network blocked and the
example data loaded.

**axe-core** (a test-only devDependency, MPL-2.0, injected by the test and never shipped) checks the rules tagged
wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa and best-practice. A **serious** or **critical** violation fails the test
unless `app/test/k-a11y-allowlist.json` lists it. Each allowlist entry names the rule, a target pattern, a scenario
pattern and the reason it was accepted. The list is empty today. Minor and moderate findings are printed but don't fail.
axe runs on:

| Id | What it covers |
| --- | --- |
| KA11Y-01 | every sidebar page, light and dark, at 1280 px |
| KA11Y-02 | the core pages at 400 px (phone), light and dark |
| KA11Y-03 | the main dialogs, in all four combinations of light / dark and desktop / phone: task drawer, quick add, each Settings category, command palette, import preview, device pairing, recovery phrase, keyboard shortcuts |
| KA11Y-04 | every look-and-feel preset, light and dark: its sidebar pages and the task drawer |

**Keyboard only**

| Id | What it covers |
| --- | --- |
| KA11Y-05 | The first Tab reaches "Skip to main content", which moves focus to the main region. Walking the page with Tab shows a visible focus indicator on every stop and never gets stuck. |
| KA11Y-06 | The modal, the capture sheet and the task drawer take focus when they open. Tab and Shift+Tab stay inside the modal and the capture sheet. Esc closes each one, and focus goes back to the control that opened it (or to the task row). |
| KA11Y-07 | The sidebar and folding work from the keyboard. j / k move the focused task row, `e` completes a task, quick add works, Ctrl+K opens the command palette, and arrow keys move between view tabs. |

**Semantics**

| Id | What it covers |
| --- | --- |
| KA11Y-08 | Each page has one `main` landmark and a level-1 heading. Toasts are a polite live region. Sync status changes are announced through a polite status region (`#a11yLive`). Settings switches are named checkboxes whose state is the checked state. The drawer offers named Kanban column and status pickers, so a card can be moved without dragging. Dialogs are named after their heading. |
| KA11Y-09 | With reduced motion on, no transition or animation runs. At 200 % zoom (640 CSS px wide) and 400 % zoom (320 px), the page doesn't scroll sideways. |

**Lists, the calendar grid and the whiteboard** (`node app/test/a11y-gaps.smoke.js`)

| Id | What it covers |
| --- | --- |
| A11YG-01 | Task lists are ARIA lists named after their group or page heading. Every task row is a listitem; subtasks carry `aria-level`, and `aria-posinset` / `aria-setsize` count the siblings at each level. The roles are there again after a re-render (they are part of the rendered markup). |
| A11YG-02 | The calendar month view is an ARIA grid: 7 column headers, 42 gridcells, one `aria-selected` day, `aria-current="date"` on today and a single Tab stop. Arrows, Home / End, Ctrl+Home / End, PageUp / PageDown and Shift+PageUp / PageDown move between days, and Enter keeps the focus on the day. |
| A11YG-03 | Tab reaches whiteboard shapes. Arrow keys move the selected shape (Shift: 10 units), and Alt + arrow keys resize it (Shift: 10 units). The live region announces the new position or size, and a keyboard resize is one undo step. |
| A11YG-04 | With forced colours (Windows high contrast), only a finished task shows a tick in its round button. |
| A11YG-05 | At phone and tablet width the closed menu is out of the Tab order; it opens with focus inside, and Esc takes it out again. |

**The Accessibility page and list navigation** (`node app/test/accessibility.smoke.js`, `node app/test/accessibility.test.js`)

| Id | What it covers |
| --- | --- |
| AX-S01 | A task list is one Tab stop. Arrows move between tasks and their buttons, Tab leaves, "Skip to tasks" goes to the first task, and a setting brings a stop at every button back. |
| AX-S02, AX-S03 | Every button of a row is named with its task ("Complete Water the plants"). Finishing a task keeps the focus in the list. |
| AX-S04 | With single-key shortcuts off, letters, digits and signs do nothing outside a field; Ctrl shortcuts and arrows still work. |
| AX-S05 | Notices stay for the chosen time, or until closed with their button. |
| AX-S06 | The browser's own text size counts. Zoomed to 300 % on a 1280 px screen the phone layout is used and nothing is cut off. |
| AX-S07 | High contrast: text at least 7:1, edges 3:1, light and dark, on by itself when the system asks. Fields have a 3:1 edge without it. |
| AX-S08 | Large controls are 44 px. Without them a list's buttons are at least 24 px to hit. |
| AX-S09 | No movement, very wide text spacing (the values of WCAG 1.4.12), fonts shipped with the app, the simple layout, and the page that holds the choices. |
| AX-S10 | On a phone no focused control of a list is under the tab bar. |
| AX-U01 … U05 | Fonts are shipped and never asked from Google; no text under 12 px; no text over 50 words; every choice has its rules. |

**List markup** (`node app/test/list-markup.smoke.js`)

| Id | What it covers |
| --- | --- |
| LM-01 | The list helpers' html (`listHTML`, `rowsList`, `flatList`, `listOpen`, `liA` in js/core/ui-base.js): the list name is the heading's text without icons or the count badge (else the page title), rows carry their level and place, all without js/core/a11y.js. |
| LM-02 | A windowed list of 600 tasks: placeholder rows and full rows carry `role="listitem"` and the right `aria-posinset` / `aria-setsize`, before and after they fill in. |
| LM-03 | A row moved after the render (pinned first) is numbered again by js/core/a11y.js. |

**Contrast**: axe's color-contrast rule runs in every scenario above, including the dark theme and every preset.

Useful switches:

- `A11Y_REPORT=1` prints every violation, including allowlisted ones, and doesn't fail.
- `ONLY=KA11Y-03` runs one test.
- `A11Y_ROUTES=inbox,today` limits the pages.

## Before and after

| | axe runs | serious / critical nodes |
| --- | --- | --- |
| Before (base eaeeec58) | 358 | 3602 |
| After | 408 (dark presets added) | 0 |

The 3602 nodes before the audit broke down as:

| Rule | Nodes |
| --- | --- |
| target-size | 2952 |
| color-contrast | 521 |
| label-content-name-mismatch | 51 |
| aria-required-children | 37 |
| aria-dialog-name | 20 |
| select-name | 13 |
| aria-prohibited-attr | 4 |
| scrollable-region-focusable | 4 |

## What was fixed

- **Target size (2.5.8).** The sidebar's small buttons are now at least 24 × 24 px: the add and fold buttons in section labels, the area filter, the toggles and the stars. So are the switches in Settings, the calendar's event chips and the holiday-mode switch.
- **Contrast (1.4.3).**
  - Coloured text derived from user colours is clamped to a readable lightness with CSS relative colours (`inkColor` / `tagInk` in js/core/core.js, with `--ink-min` / `--ink-max` per theme). This covers tags, priorities p1 to p4, overdue and today dates, holiday names and danger buttons, whatever colour a user picks.
  - "Later" rows and ghost or done calendar chips used to be dimmed with opacity, which made the text unreadable. Now only the check box is dimmed and the text uses the muted colour.
  - The Things preset's muted grey was darkened (light) and lightened (dark).
- **Names and roles (4.1.2, 2.5.3).**
  - Every dialog gets an accessible name from its heading.
  - The drawer's Kanban column picker has a label.
  - A few visible labels now start the accessible name: tag details, tag favourite, key rebinding, calendar chips.
  - Lists that held stray children now use listitems: the planner and the key rebinding list.
  - Tab lists that weren't tab lists became groups (objects views, Plane work items). The project tabs and their "Manage" button are now separate.
  - A rating star got `role=img`.
  - The time-tracking strip, which scrolls, can now take focus and is a named region.
- **Keyboard (2.1.1, 2.1.2, 2.4.3, 2.4.7).**
  - Outline mode used to turn Tab into "indent" whenever a task row was selected, even on buttons inside the row. That trapped keyboard users. Tab now indents only from the row itself (or with nothing focused), and only when the row can move. Otherwise Tab moves focus as usual.
  - The keyboard task row (j / k) is now the real focus, so screen readers follow it. Esc leaves the list.
  - Dialogs, the capture sheet and the drawer move focus in, keep Tab inside, and give focus back when they close.
  - Arrow keys, Home and End move between tabs.
  - Inputs, the quick add bar and the search field show a visible focus ring.
- **Status messages (4.1.3).** Sync status changes are announced politely.
- **Task lists (1.3.1).** Each task list in the main view is a `list`, named after its group heading (or the page heading), and each task row is a `listitem`. Subtasks get `aria-level` (depth + 1). `aria-posinset` / `aria-setsize` count the siblings at each level, so a screen reader says "item 2 of 3, level 2". The roles are written into the markup when the list is drawn: the row template (`rowHTML` in js/core/ui-base.js, through `liA`) emits `role="listitem"`, `aria-level`, `aria-posinset` and `aria-setsize`; the nested-rows builder (`nestedRowsHTML` in js/tasks/outline.js) works out each row's place among its siblings; `listOpen` / `listHTML` / `rowsList` (js/core/ui-base.js) open the list with `role="list"` and its name. Windowed rows (js/core/render-perf.js) carry the same attributes as placeholders and after they load. Three start-up `AFTER` steps move rows after a render (the Pinned group, the project backlog and pinned-first ordering); js/core/a11y.js pushes its own `AFTER` step, which runs after theirs and numbers the rows again. A list whose markup sets its own role (for example the calendar event lists), or whose rows are buttons, is left as it is.
- **Calendar month grid (2.1.1, 4.1.2).** The month view is a `grid` with `row`s, weekday `columnheader`s and `gridcell`s. The selected day is `aria-selected="true"`, and today has `aria-current="date"`. The grid has one Tab stop (roving tabindex): only the selected day's button and its chips are in the Tab order. Left / Right move a day (mirrored in right-to-left languages), Up / Down a week, Home / End to the start or end of the week (with Ctrl: of the month), PageUp / PageDown a month (with Shift: a year). Selection follows focus, so the day's list below the grid updates, and the grid moves into another month when you go past its edge.
- **Whiteboard shapes (2.1.1, 2.5.7).** With the board focused, Tab and Shift+Tab select the next or previous element and announce it. Arrow keys move the selection (Shift: 10 units). Alt + arrow keys resize it from its top-left corner: Right / Down make it bigger, Left / Up smaller (Shift: 10 units). Images keep their proportions. The board's polite live region says "Moved to x, y" or "Size w by h". Esc clears the selection, and a second Esc leaves the board.

The behaviour lives in js/core/a11y.js, in the Lazy group "a11y". It loads when the browser is first idle after start-up, so start-up weight didn't grow. The calendar grid keys are in js/calendar/calendar-page.js and the whiteboard keys in js/whiteboard/edgeless.js. Both are lazy too. The CSS and markup fixes are in place where each thing is drawn.

## Known gaps

- **For a moment after start-up, before the browser is first idle,** rows moved into the Pinned group or the project backlog keep the place numbers they had in their first list, until js/core/a11y.js loads and numbers them again. The list roles themselves are in the markup from the first render.
- **Tab on a task row indents it in outline mode** when the row was selected with j / k or the mouse. Reached with the arrow keys from the list's Tab stop, Tab leaves the list. Esc leaves it in either case.
- **For a moment after start-up, before the browser is first idle,** dialogs work without the focus trap and focus return.
- **Non-text contrast (1.4.11)** is checked for fields and in high contrast (AX-S07), not for every icon, every look and the focus rings; axe has no rule for it.
- **Calendar month cells** with many events show "+n more" chips. Only the selected day's chips are in the Tab order. Move to a day with the arrow keys, then Tab to its chips, or use the day's list below the grid.
- **Drag and drop** (board cards, calendar events) has keyboard alternatives for tasks (the drawer's column, status and date pickers). Whiteboard shapes move and resize with the keyboard, but connectors, which have no resize handles, can't be resized that way, and rotating needs a pointer.
- **Tab on the whiteboard** cycles through its elements rather than leaving the board. Press Esc (twice if something is selected) to leave it, then Tab moves on.
- **The PDF viewer and graph view** are only tested for their surrounding chrome, not their content. The whiteboard's content is checked only for the keyboard (A11YG-03), not with axe.
- **Only Chromium runs in the tests.** Firefox and Safari focus handling isn't tested automatically.

## Manual screen-reader checklist

Run this before a release, on a build with the example data loaded ("Load example tasks" on the empty Inbox).

### NVDA (Windows, Firefox and Chrome)

- [ ] On load, NVDA reads the page title. `D` jumps between landmarks (navigation, main) and `H` between headings. Each page has one level-1 heading.
- [ ] The first Tab says "Skip to main content". Enter moves to the task list.
- [ ] In browse mode, task rows read their title, due date and tags. `L` jumps to the task list, and NVDA reads its name and item count ("Inbox, list, 12 items"). A subtask reads its level. In focus mode, j / k move between rows and NVDA reads each one.
- [ ] Calendar → Month: Tab reaches the grid once. NVDA reads the selected day, and arrow keys, Home / End and PageUp / PageDown move between days. Today reads as "current date".
- [ ] On a whiteboard, Tab selects a shape and NVDA reads "Selected …". Arrow keys move it and Alt + arrow keys resize it, and NVDA reads the new position or size.
- [ ] `e` completes the focused task, and NVDA announces the toast ("Completed …").
- [ ] Enter opens the drawer. Focus lands in it, and Esc closes it and returns to the same row.
- [ ] Add task (`a`, `o` or `q`) moves focus to the named quick-add field. A dialog (Settings, keyboard help `?`) announces its name, Tab stays inside it, and Esc returns focus to where you were.
- [ ] Settings → General: each switch reads as a checkbox with its name and checked state. Space toggles it.
- [ ] Ctrl+K opens the command palette. NVDA reads the results as you type.
- [ ] Changing sync status (go offline, then back online) is announced once, without moving focus.
- [ ] At 200 % browser zoom no page scrolls sideways and nothing is cut off.

### VoiceOver (macOS, Safari)

- [ ] VO+U shows the landmarks and headings rotors, and both make sense.
- [ ] VO+Right walks the sidebar, then the main content, in a logical order.
- [ ] Tab reaches every control. (Safari needs "Press Tab to highlight each item" turned on in Settings → Advanced.)
- [ ] Opening a dialog says its name. VO can't leave it with Tab, and closing it returns to the opener.
- [ ] Project view tabs are announced as tabs ("1 of 4"). Left and right arrows move between them.
- [ ] Turn on reduced motion (System Settings → Accessibility → Display). Nothing slides or fades.
- [ ] Turn on increased contrast, and use the dark theme. All text stays readable.

### VoiceOver (iOS, Safari or the installed app)

- [ ] Swiping right walks the phone tab bar, the page heading and the task rows in order.
- [ ] Double-tapping a row opens the drawer. The two-finger scrub gesture (Z shape) closes it, and focus returns to the row.
- [ ] The + tab opens the capture sheet. VoiceOver stays inside it until it closes.
- [ ] The rotor's Actions on a task row offer the row's actions (complete, open).
- [ ] With Larger Text (Dynamic Type) at the largest size, nothing overlaps.

### TalkBack (Android, Chrome or the installed app)

- [ ] Swiping walks the tab bar, the heading and the rows. Each row reads its title and state.
- [ ] Double-tap opens the drawer, Back closes it, and focus returns to the row.
- [ ] The capture sheet keeps TalkBack inside it. Back closes it.
- [ ] Settings switches read "switch" or "checkbox", their name and on or off.
- [ ] Toasts are read without stealing focus.
- [ ] At the largest font size and display size, no text is cut off.

## Adding to it

- New UI should pass `node app/test/a11y-audit.smoke.js`.
- Build task lists with `listHTML(tasks, opts, name)` (nested subtasks) or `rowsList(name, tasks, opts)` (flat), or open one with `listOpen(name)` and give each row `liA(depth, place, count)` (js/core/ui-base.js), so the list semantics are in the markup. A start-up `AFTER` step that moves rows between lists needs nothing more: js/core/a11y.js renumbers them after it. A lazy one must renumber them itself.
- Give every control a visible label, or an `aria-label` that starts with the visible text.
- Make coloured text with `inkColor()` / `tagInk()`, never raw user colours.
- Keep targets at least 24 × 24 px.
- Name dialogs with a heading. js/core/a11y.js does the rest.
- If an axe finding really can't be fixed, add it to `app/test/k-a11y-allowlist.json` with a reason a reviewer can check.
