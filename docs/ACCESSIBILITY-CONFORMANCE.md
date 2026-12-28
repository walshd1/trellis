# Accessibility conformance (WCAG 2.2 AA self-assessment)

> **This is a self-assessment by the Trellis maintainers, not an audit.** It records how each WCAG 2.2 level A and AA
> success criterion is met, as far as automated tests and a code review can tell. It has **not** yet been checked with a
> manual screen-reader pass (NVDA, VoiceOver on macOS and iOS, TalkBack) or by an outside auditor. Until both are done,
> read "Supported" as "supported as far as we have tested", not as a claim of conformance. The manual checklist is in
> [ACCESSIBILITY.md](ACCESSIBILITY.md#manual-screen-reader-checklist).

- **Standard:** WCAG 2.2, levels A and AA (4.1.1 Parsing is obsolete in WCAG 2.2 and is not listed).
- **Scope:** the Trellis web app (`app/`), which is also what the desktop and mobile shells show. The server's admin
  pages, the documentation site and the content users write (task notes, pages, attachments) are out of scope.
- **Browsers tested automatically:** Chromium only (Playwright). Firefox and Safari are covered only by the manual pass.
- **Date:** 2026-12.

## Terms

| Term | Meaning here |
| --- | --- |
| Supported | The criterion is met everywhere we know of, and an automated test checks it (or the criterion cannot fail by design). |
| Partially supported | Met in most places, with known exceptions listed in the row (and in [ACCESSIBILITY.md](ACCESSIBILITY.md#known-gaps)). |
| Not applicable | The app has no content of that kind. |
| Not verified | No automated test exists and the manual pass has not been done; the row says what we believe. |

## Automated tests referenced

| Test | What it runs |
| --- | --- |
| `app/test/a11y-audit.smoke.js` (KA11Y-01 … 09) | axe-core 4 (rules tagged wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice) on every sidebar page, the core pages at phone width, the main dialogs and every look-and-feel preset, light and dark; serious and critical violations fail. Plus keyboard-only walks, semantics, reduced motion and 200 % / 400 % zoom. |
| `app/test/a11y-gaps.smoke.js` (A11YG-01 … 03) | Task list semantics (list, listitem, level, position in set), the calendar month grid's keyboard model, whiteboard shapes from the keyboard. |
| `app/test/list-markup.smoke.js` (LM-01 … 03) | The list markup helpers, windowed rows' positions, and rows renumbered after they move. |
| `app/test/applock.smoke.js` | The app lock screen (a named modal dialog, focus kept inside, live status line). |

axe-core is a test-only devDependency (MPL-2.0); a11y-audit.smoke.js is the automated axe pass over the main views, so no
separate axe smoke was added.

## Principle 1: Perceivable

| Criterion | Level | Status | How it is met | Automated check |
| --- | --- | --- | --- | --- |
| 1.1.1 Non-text Content | A | Supported | Icons are inline SVG with `aria-hidden="true"` next to visible text, or the control has an `aria-label`; decorative images are hidden. User-added images in pages keep the alt text the user gives (user content is out of scope). | axe `image-alt`, `svg-img-alt`, `button-name`, `link-name` (KA11Y-01 … 04) |
| 1.2.1 Audio-only and Video-only (Prerecorded) | A | Not applicable | Trellis ships no prerecorded audio or video. Media files users attach are user content. | — |
| 1.2.2 Captions (Prerecorded) | A | Not applicable | As 1.2.1. | — |
| 1.2.3 Audio Description or Media Alternative (Prerecorded) | A | Not applicable | As 1.2.1. | — |
| 1.2.4 Captions (Live) | AA | Not applicable | No live audio or video. | — |
| 1.2.5 Audio Description (Prerecorded) | AA | Not applicable | As 1.2.1. | — |
| 1.3.1 Info and Relationships | A | Supported | Landmarks (`main`, navigation), one level-1 heading per page, headed groups; task lists are `list`s named after their heading with `listitem` rows, `aria-level` for subtasks and `aria-posinset` / `aria-setsize`, written into the markup when the list is drawn (js/core/ui-base.js `listOpen` / `liA`, js/tasks/outline.js); the calendar month view is a `grid`; form fields have labels. | KA11Y-08, A11YG-01, A11YG-02; axe `list`, `listitem`, `aria-required-children`, `label` |
| 1.3.2 Meaningful Sequence | A | Supported | The DOM order is the reading order (sidebar, then the page heading, quick add and the list); layout changes for right-to-left languages use CSS logical properties, not reordering. | KA11Y-05 (Tab order walk) |
| 1.3.3 Sensory Characteristics | A | Supported | Instructions name controls by their label ("Process inbox", "Show completed"), not by shape, colour or position alone. | Not verified (review) |
| 1.3.4 Orientation | AA | Supported | The installed app's manifest sets `orientation: "any"`; no view locks orientation. The phone layout works in both. | KA11Y-02 (phone width) |
| 1.3.5 Identify Input Purpose | AA | Partially supported | Sign-in, server address and pairing fields carry `autocomplete` tokens (email, username, current-password, new-password). Some personal fields in Settings (the people list, profile name) have none. | Not verified |
| 1.4.1 Use of Color | A | Supported | Overdue and today dates carry an icon and text as well as colour; priorities have a label in the menu and the row; tags have their name. | Not verified (review) |
| 1.4.2 Audio Control | A | Supported | No sound plays automatically for more than 3 seconds. The Focus timer's sounds and ambient sound start only when the user turns them on and have a stop / mute control. | Not verified |
| 1.4.3 Contrast (Minimum) | AA | Supported | Theme colours meet 4.5:1; text derived from user-picked colours (tags, priorities, holidays, danger buttons) is clamped to a readable lightness (`inkColor` / `tagInk`); dimmed "later" rows use the muted text colour, not opacity. | axe `color-contrast` in every scenario, light and dark, every preset (KA11Y-01 … 04) |
| 1.4.4 Resize Text | AA | Supported | Text is sized in rem / em and follows browser zoom; nothing clips at 200 %. | KA11Y-09 (200 % zoom, no horizontal scroll) |
| 1.4.5 Images of Text | AA | Supported | No images of text; logos aside, all text is real text. | — |
| 1.4.10 Reflow | AA | Supported | At 320 CSS px wide (400 % zoom) the layout switches to one column with a bottom tab bar and no page-level horizontal scroll. Tables and the whiteboard scroll inside their own region, which the criterion allows for two-dimensional content. | KA11Y-09 (400 % zoom) |
| 1.4.11 Non-text Contrast | AA | Partially supported | Focus rings, check boxes and borders of inputs use theme colours chosen for 3:1. axe has no rule for this, so icons, borders and focus rings are not checked automatically, and no measurement across every preset has been done. | None (see Known gaps) |
| 1.4.12 Text Spacing | AA | Not verified | Layout uses flexible boxes and no fixed heights on text containers, so increased line, paragraph, letter and word spacing should not clip text. Not tested with a text-spacing bookmarklet. | None |
| 1.4.13 Content on Hover or Focus | AA | Partially supported | Popovers (filters, View options, menus) open on click, stay until dismissed and close with Esc. Some controls still rely on the native `title` tooltip, which browsers show on hover only and do not let users dismiss with Esc; the same text is in the accessible name. | None |

## Principle 2: Operable

| Criterion | Level | Status | How it is met | Automated check |
| --- | --- | --- | --- | --- |
| 2.1.1 Keyboard | A | Partially supported | Every page, dialog, task row, the sidebar, the command palette, quick add, view tabs, the calendar month grid and whiteboard shapes work from the keyboard. Drag-and-drop has keyboard alternatives for tasks (the drawer's column, status and date pickers). Exceptions: whiteboard connectors cannot be resized and rotating needs a pointer; the PDF viewer and graph view content are not keyboard-tested. | KA11Y-05, KA11Y-07, A11YG-02, A11YG-03 |
| 2.1.2 No Keyboard Trap | A | Supported | Dialogs keep Tab inside on purpose and close with Esc; outline-mode Tab indents only from the row itself, and Esc leaves the list; on the whiteboard Esc (twice with a selection) leaves the board. | KA11Y-05 (Tab walk never gets stuck), KA11Y-06 |
| 2.1.4 Character Key Shortcuts | A | Partially supported | Single-key shortcuts (j / k, e, a, …) work only when focus is not in a text field, and the rebindable ones can be remapped or cleared in Settings → Keyboard. Not every single-key shortcut is rebindable yet (not verified key by key). | None |
| 2.2.1 Timing Adjustable | A | Partially supported | No task or form has a time limit. The idle app lock is opt-in, its minutes are chosen by the user, and locking loses no data. Toasts disappear after a few seconds; the undo they offer stays available from the keyboard (Ctrl/Cmd+Z) and the toast's text is also announced by the live region. | Not verified |
| 2.2.2 Pause, Stop, Hide | A | Supported | No auto-playing carousels or marquees; animations are short transitions, and with reduced motion none run. The Focus timer counts down only when started and can be paused. | KA11Y-09 (reduced motion) |
| 2.3.1 Three Flashes or Below Threshold | A | Supported | Nothing flashes. | — |
| 2.4.1 Bypass Blocks | A | Supported | "Skip to main content" is the first Tab stop and moves focus into the main landmark; landmarks and headings allow screen-reader navigation. | KA11Y-05, KA11Y-08 |
| 2.4.2 Page Titled | A | Partially supported | The document title names the app ("Trellis Tasks", with the alert count or the running timer). It does not change with the open view; each view has a level-1 heading instead. | None |
| 2.4.3 Focus Order | A | Supported | Focus follows the visual order; dialogs, the capture sheet and the drawer take focus when they open and give it back to the opener when they close. | KA11Y-05, KA11Y-06 |
| 2.4.4 Link Purpose (In Context) | A | Supported | Links and link-like buttons carry their target's name (task, project or page title) as text. | axe `link-name` |
| 2.4.5 Multiple Ways | AA | Supported | Views are reachable from the sidebar, the command palette (Ctrl/Cmd+K) and search. | KA11Y-07 (palette) |
| 2.4.6 Headings and Labels | AA | Supported | Each page has a level-1 heading; groups and dialogs are headed; dialogs are named after their heading; task lists are named after their group heading. | KA11Y-08, A11YG-01 |
| 2.4.7 Focus Visible | AA | Supported | Every focusable control shows a focus ring (`:focus-visible`), including inputs and the quick-add bar (`:has(:focus-visible)`). | KA11Y-05 (every Tab stop has a visible indicator) |
| 2.4.11 Focus Not Obscured (Minimum) | AA | Not verified | Focused rows are scrolled into view; the sticky header and the phone tab bar are short, but there is no automated check that they never cover the focused element. | None |
| 2.5.1 Pointer Gestures | A | Supported | Multi-point and path gestures (pinch zoom on the whiteboard, swipe actions on phone rows) have single-pointer alternatives (zoom buttons, the row menu). | Not verified |
| 2.5.2 Pointer Cancellation | A | Supported | Actions fire on click (up-event); drags can be cancelled by moving back or pressing Esc. | Not verified |
| 2.5.3 Label in Name | A | Supported | Accessible names start with the visible label (fixed in the k-a11y audit for tag details, favourites, key rebinding, calendar chips). | axe `label-content-name-mismatch` |
| 2.5.4 Motion Actuation | A | Not applicable | No feature is triggered by device motion. | — |
| 2.5.7 Dragging Movements | AA | Partially supported | Board cards, calendar events and list rows can be moved without dragging (the drawer's pickers, the row menu, Quick Move); whiteboard shapes move and resize with the keyboard. Rotating a whiteboard shape and drawing connectors still need dragging. | A11YG-03 |
| 2.5.8 Target Size (Minimum) | AA | Supported | Targets are at least 24 × 24 CSS px, or spaced so a 24 px circle does not overlap another target. | axe `target-size` in every scenario |

## Principle 3: Understandable

| Criterion | Level | Status | How it is met | Automated check |
| --- | --- | --- | --- | --- |
| 3.1.1 Language of Page | A | Supported | `<html lang>` follows the interface language (js/i18n/languages.js), with `dir="rtl"` for right-to-left languages. | axe `html-has-lang`, `html-lang-valid` |
| 3.1.2 Language of Parts | AA | Partially supported | The interface is in one language at a time. Text users write in another language is not marked, and language names in the language picker carry no `lang` of their own. | None |
| 3.2.1 On Focus | A | Supported | Focus never opens a dialog, submits a form or changes the view on its own; on the calendar grid, selection follows focus inside the grid only. | KA11Y-05 |
| 3.2.2 On Input | A | Supported | Changing a setting applies it in place without moving focus or changing the page; selects in list toolbars redraw the list but keep focus. | Not verified |
| 3.2.3 Consistent Navigation | AA | Supported | The sidebar (or the phone tab bar) is the same on every page, in the same order. | Not verified |
| 3.2.4 Consistent Identification | AA | Supported | The same functions use the same labels and icons across views (Complete, Important, Today's Focus, the row menu). | Not verified |
| 3.2.6 Consistent Help | A | Supported | Help (keyboard shortcuts `?`, quick-add syntax help, Settings → About) sits in the same place on every page. | Not verified |
| 3.3.1 Error Identification | A | Supported | Form errors are shown as text next to the field or in a named status line (the lock screen, sign-in, pairing), not by colour alone. | applock.smoke.js (status line) |
| 3.3.2 Labels or Instructions | A | Supported | Fields have visible labels or a placeholder plus an `aria-label`; quick add has a syntax help panel. | axe `label`, `select-name` |
| 3.3.3 Error Suggestion | AA | Supported | Where the input format is known, the message says what to enter (dates, server addresses, passphrase strength with suggestions). | Not verified |
| 3.3.4 Error Prevention (Legal, Financial, Data) | AA | Supported | No legal or financial transactions. Deleting data is reversible (Trash, undo) or needs a second click to confirm (Delete forever, Empty trash, erase on a forgotten PIN after a warning). | Not verified |
| 3.3.7 Redundant Entry | A | Supported | Quick add keeps the destination when asked (Shift+Enter); forms do not ask again for information given earlier in the same process. | Not verified |
| 3.3.8 Accessible Authentication (Minimum) | AA | Supported | Sign-in and the app lock accept pasted passwords and password managers (fields are not blocked from paste and carry `autocomplete`); a passkey can replace the PIN where the browser supports it; the recovery phrase can be pasted. No CAPTCHA or puzzle. | Not verified |

## Principle 4: Robust

| Criterion | Level | Status | How it is met | Automated check |
| --- | --- | --- | --- | --- |
| 4.1.2 Name, Role, Value | A | Supported | Native controls where possible; custom ones have roles and states (switches are named checkboxes, tabs are `tab`s with `aria-selected`, twisties have `aria-expanded`, the calendar grid uses `gridcell` with `aria-selected` and `aria-current`); dialogs are named; task lists and rows carry list semantics in their markup. | axe `aria-*`, `button-name`, `aria-dialog-name` (KA11Y-01 … 04); KA11Y-08; A11YG-01, A11YG-02 |
| 4.1.3 Status Messages | AA | Supported | Toasts are a polite live region; sync status changes are announced through `#a11yLive`; checklist moves and whiteboard actions are announced through the same region; the lock screen has its own polite status line. | KA11Y-08, A11YG-03 |

## Summary

| Status | Count |
| --- | --- |
| Supported | 38 |
| Partially supported | 9 |
| Not verified | 2 |
| Not applicable | 6 |

The partially supported and not verified rows are the work list. The biggest items are non-text contrast (1.4.11),
focus not obscured (2.4.11), per-view page titles (2.4.2), and the remaining pointer-only whiteboard actions (2.1.1,
2.5.7).

## What has to happen before this is a conformance claim

1. The manual screen-reader pass in [ACCESSIBILITY.md](ACCESSIBILITY.md#manual-screen-reader-checklist): NVDA with
   Firefox and Chrome, VoiceOver on macOS (Safari) and iOS, TalkBack on Android.
2. Firefox and Safari keyboard and focus checks (the automated tests run in Chromium only).
3. An outside audit by people who use assistive technology every day.
4. This page updated with the results: each "Not verified" row resolved, and a dated audit reference.
