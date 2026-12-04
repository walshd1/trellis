# Accessibility

Trellis aims to meet WCAG 2.2 level AA. This page lists what is tested automatically, what the k-a11y audit fixed, the
gaps we know about, and a checklist for a manual pass with a screen reader.

## What is tested

`node app/test/k-a11y.smoke.js` (ids KA11Y-xx) runs in Chromium through Playwright, with the network blocked and the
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

The behaviour lives in js/core/a11y.js, in the Lazy group "a11y". It loads when the browser is first idle after start-up, so start-up weight didn't grow. The CSS and markup fixes are in place where each thing is drawn.

## Known gaps

- **Task rows have no list semantics.** They are `div`s, not `listitem`s in a `list`, so screen readers don't say "item 3 of 12".
- **Tab on a focused task row indents it in outline mode.** It also does this in the views that share the outline keys. Press Esc first to leave the list, then Tab moves on. This follows the outliner convention, but a screen-reader user may not expect it.
- **For a moment after start-up, before the browser is first idle,** dialogs work without the focus trap and focus return.
- **Non-text contrast (1.4.11)** of icons, borders and focus rings isn't checked automatically; axe has no rule for it.
- **Calendar month cells** with many events show "+n more" chips. These are reachable by keyboard, but the grid isn't an ARIA grid, so arrow keys don't move between days.
- **Drag and drop** (board cards, calendar events, whiteboard) has keyboard alternatives for tasks (the drawer's column, status and date pickers). It has none for whiteboard shapes.
- **The whiteboard canvas, PDF viewer and graph view** are only tested for their surrounding chrome, not their content.
- **Only Chromium runs in the tests.** Firefox and Safari focus handling isn't tested automatically.

## Manual screen-reader checklist

Run this before a release, on a build with the example data loaded ("Load example tasks" on the empty Inbox).

### NVDA (Windows, Firefox and Chrome)

- [ ] On load, NVDA reads the page title. `D` jumps between landmarks (navigation, main) and `H` between headings. Each page has one level-1 heading.
- [ ] The first Tab says "Skip to main content". Enter moves to the task list.
- [ ] In browse mode, task rows read their title, due date and tags. In focus mode, j / k move between rows and NVDA reads each one.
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

- New UI should pass `node app/test/k-a11y.smoke.js`.
- Give every control a visible label, or an `aria-label` that starts with the visible text.
- Make coloured text with `inkColor()` / `tagInk()`, never raw user colours.
- Keep targets at least 24 × 24 px.
- Name dialogs with a heading. js/core/a11y.js does the rest.
- If an axe finding really can't be fixed, add it to `app/test/k-a11y-allowlist.json` with a reason a reviewer can check.
