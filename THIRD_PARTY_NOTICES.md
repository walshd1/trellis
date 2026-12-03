# Third-party notices

## Code adapted under licence

**Super Productivity** — MIT License, Copyright (c) Johannes Millan.
Small pure functions in `app/js/tasks/time-tracking.js` and the "superprod" quick-add mode in `app/js/core/parse.js`
are adapted from Super Productivity (duration parsing, short-syntax time/project patterns, simple-counter
streak calculation, available-hours calculation, worklog export rounding). Each adapted block is marked
in the source with its original path.
The markdown-checklist helpers in `app/js/tasks/sp-vikunja-extras.js` (checklist progress, check / uncheck all, clear completed,
toggle the Nth item) are adapted from `src/app/features/markdown-checklist/checklist-operations.ts` and
`get-checklist-progress.ts`; the block is marked in the source.

**BIP-39 English wordlist** — the 2048-word list of BIP-0039 "Mnemonic code for generating deterministic keys"
(M. Palatinus, P. Rusnak, A. Voisine, S. Bowe; bitcoin/bips). The BIP text carries no separate licence; the same list ships
in the BIP's reference implementation, python-mnemonic (MIT License; Pavol Rusnak, SatoshiLabs — to be confirmed against its LICENSE file before release). Used verbatim (SHA-256
of the newline-joined list `2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda`) in
`app/js/security/recovery-phrase.js` for the 12-word recovery phrase; the encoding code there is Trellis's own.

## Libraries loaded at runtime

| Library | Licence | Use |
|---|---|---|
| SortableJS 1.15.2 | MIT | Touch-friendly drag and drop (Kanban, boards) |
| marked | MIT | Markdown rendering in task notes |
| DOMPurify | Apache-2.0 / MPL-2.0 | Sanitising rendered Markdown |
| DejaVu Sans 2.37 (`dejavu-fonts-ttf@2.37.3`, jsDelivr) | Bitstream Vera / DejaVu font licence (free, embedding allowed) | Subset into exported PDFs for non-Latin text (`app/js/wave10-ai.js`); fetched only when a page needs it |
| whisper.cpp for WebAssembly (`@fugood/node-whisper-wasm` 1.1.3: `whisper-node.js`, `whisper-node.wasm`; whisper.cpp by Georgi Gerganov and contributors) | MIT | Offline transcription (`app/js/ai/stt-whisper-worker.js`); vendored by `scripts/build-web.js`, loaded only when a speech model is downloaded and used. No model is shipped. |

## Clean-room reimplementations (no code copied)

Trellis reimplements user-facing *behaviour* described in the public documentation of the following
projects. No source code from them is included. Feature names are used descriptively.

- **Mindwtr** (AGPL-3.0) — GTD workflow: Focus rules, clarify flow, reviews, recurrence semantics,
  sequential projects, quick-add tokens, CSV formats, self-hosted sync model.
- **Vikunja** (AGPL-3.0) — project views, Kanban buckets (incl. filter-based buckets), relations, reminders, filters and
  filter autocomplete, quick add magic, trash, bookmarklet parameters, scoped search.
- **Plane** (AGPL-3.0) — workflow state groups, estimates, cycles, modules, automations, analytics, command palette.

## Related project

**OmniProject** (Apache-2.0) — the Trellis Sync Server implements OmniProject's documented broker HTTP
binding so OmniProject can display Trellis data.
