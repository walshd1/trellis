# Accessibility audit, January 2027

What this is: measurements of the app for people who use a keyboard, a switch, voice control or magnification, and for
neurodivergent users, with a plan for the fixes. It adds to [ACCESSIBILITY.md](ACCESSIBILITY.md) (what the tests cover)
and [ACCESSIBILITY-CONFORMANCE.md](ACCESSIBILITY-CONFORMANCE.md) (the WCAG 2.2 AA table).

**How it was measured.** Chromium, example data, the standard look, 26 screens (12 main views and the 14 Settings
pages), at desktop and phone size, light and dark. No person who uses these tools has tested the app yet, and no real
screen reader, switch or voice program was run. Other looks, dialogs, the whiteboard, the PDF viewer and the graph were
not measured. Firefox and Safari were not measured.

## Findings

| No. | Who it affects | What was found | Severity | State |
|---|---|---|---|---|
| AX-01 | Low vision (Windows high contrast) | Every unfinished task showed a tick, as if it were done. The tick was hidden with a transparent colour, which high contrast replaces. | High | Fixed, A11YG-04 |
| AX-02 | Keyboard, switch, voice | On a phone or tablet the closed menu was off screen but still in the Tab order: about 100 invisible stops before the page. | High | Fixed, A11YG-05 |
| AX-03 | Voice, motor, tremor | Single keys act at once: with a task selected, `e` completes it and `#` moves it to Trash. Keys can be changed one by one, but no one setting turns them all off. Speech typed as keys can therefore change tasks (WCAG 2.1.4). | High | Fixed, AX-S04 |
| AX-04 | Low vision | All text is sized in px, so the browser's own text-size setting changes nothing. The app's text size stops at 135 %. Browser zoom works. | High | Fixed, AX-S06 |
| AX-05 | Switch, keyboard | The first task is 89 Tab presses from the top, or 25 after "Skip to content". Each task takes about 5 stops. | High | Fixed for task lists, AX-S01; board and calendar not measured again |
| AX-06 | Voice | Buttons on every task have the same name ("Complete", "Important", "Start tracking"), up to 9 on a screen, so "click Complete" is ambiguous. Most are icons with no visible word. | High | Fixed, AX-S02, AX-S09 |
| AX-07 | Motor | Almost every control is smaller than 44 px. Some on phones are also under the 24 px minimum with too little space around them: the task's round button (20 px), the timer button (25 × 17), some fields (23 px high). | High | Fixed on task lists, AX-S08; 44 px is a setting |
| AX-08 | Low vision | 68 % of characters are smaller than 14 px, and 2.6 % smaller than 12 px. | Medium | Partly: nothing under 12 px (AX-U03); the text size is a setting |
| AX-09 | Low vision | Secondary grey text has a contrast of 4.9 to 5.8 in light and 5.0 to 7.0 in dark. That meets AA (4.5), not AAA (7). Nothing responds to the system's "more contrast" setting. | Medium | Fixed, AX-S07 |
| AX-10 | Low vision | Borders of fields and buttons have a contrast of about 1.3, where 3 is the aim for a control whose edge is needed to find it (WCAG 1.4.11). Native check boxes could not be measured this way. | Medium | Fixed for fields and search, AX-S07; plain buttons keep a light edge beside their words |
| AX-11 | Keyboard on a phone or zoomed in | Some focused controls sit under the bottom tab bar (WCAG 2.4.11). | Medium | Fixed for the task list, AX-S10 |
| AX-12 | Cognitive, low vision, switch | Notices disappear after 3.8 seconds, or 7 with Undo, and the time can't be changed. | Medium | Fixed, AX-S05 |
| AX-13 | Dyslexia, low vision | The "readable" font choice is Verdana. Atkinson Hyperlegible is named but not shipped, so it only works where it is installed. There is no dyslexia font and no setting for line, letter or word spacing. | Medium | Fixed, AX-U01, AX-S09 |
| AX-14 | Everyone offline, privacy | The app's fonts come from Google. Without that connection the system font is used, and with it Google sees each visitor's address. | Medium | Fixed, AX-U02, AX-S09 |
| AX-15 | Neurodivergent, vestibular | Motion follows the system setting only; there is no switch in the app. No endless animation was found on the 26 screens. | Low | Fixed, AX-S09 |
| AX-16 | Cognitive | A list opens with many tools at once. 137 of 10,896 interface texts are longer than 30 words, and 15 longer than 50. | Low | Partly: simple layout (AX-S09), nothing over 50 words (AX-U04) |

**What already works:** no page scrolls sideways at 320 px (WCAG 1.4.10) apart from the board's columns and a few
toolbars that scroll inside themselves; every focus stop that was sampled had a visible ring, also in high contrast;
dialogs keep and return focus; wider text spacing cut off text only in the calendar; Undo and Trash cover mistakes; a
focus mode hides the sidebar; dictation is built in.

## Plan

1. **Keys and voice (AX-03, AX-06).** One setting that turns single-key shortcuts off. Each task's buttons named with the
   task ("Complete: Water the plants"). Optional words beside the icons.
2. **Switch and keyboard (AX-05, AX-11).** A task list becomes one Tab stop with arrows inside it, and Skip to content
   goes to the first task. Focused controls scroll clear of the tab bar. Checked with a test that counts presses.
3. **Size (AX-04, AX-07, AX-08).** Text follows the browser's setting and the app's goes to 200 %. A "Large controls"
   setting gives 44 px everywhere; 24 px becomes the minimum without it.
4. **Sight (AX-09, AX-10, AX-13, AX-14).** A high-contrast theme, used when the system asks for more contrast. Fonts
   shipped with the app, with Atkinson Hyperlegible and a dyslexia font as choices, and spacing settings.
5. **Calm (AX-12, AX-15, AX-16).** Notices that stay until dismissed, motion off, and a simple layout with fewer tools.
6. **Keep it that way.** The measurements above become tests whose numbers may only fall.
7. **People.** Try it with Windows Voice Access, Dragon, Voice Control and Switch Control (Apple), Switch Access
   (Android) and a screen reader, and with people who use them. Nothing here is a conformance claim before that.

One page, Settings → Accessibility, holds all of these. The quick tour names it. On the first start the browser's text size
and the system's wish for more contrast are already followed, so the first dialog can be read too.

Steps 1 to 5 are built. Step 6 is done for what the tests named in the table measure. Step 7 is open.
