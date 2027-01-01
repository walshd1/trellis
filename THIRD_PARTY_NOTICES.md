# Third-party notices

## Code adapted under licence

**Super Productivity** — MIT License, Copyright (c) Johannes Millan.
Small pure functions in `app/js/tasks/time-tracking.js` and the "superprod" quick-add mode in `app/js/core/parse.js`
are adapted from Super Productivity (duration parsing, short-syntax time/project patterns, simple-counter
streak calculation, available-hours calculation, worklog export rounding). Each adapted block is marked
in the source with its original path.
The markdown-checklist helpers in `app/js/tasks/markdown-checklists.js` (checklist progress, check / uncheck all, clear completed,
toggle the Nth item) are adapted from `src/app/features/markdown-checklist/checklist-operations.ts` and
`get-checklist-progress.ts`; the block is marked in the source.

**BIP-39 English wordlist** — the 2048-word list of BIP-0039 "Mnemonic code for generating deterministic keys"
(M. Palatinus, P. Rusnak, A. Voisine, S. Bowe; bitcoin/bips). The BIP text carries no separate licence; the same list ships
in the BIP's reference implementation, python-mnemonic (MIT License, Copyright (c) 2013-2016 Pavol Rusnak; https://github.com/trezor/python-mnemonic/blob/master/LICENSE). Used verbatim (SHA-256
of the newline-joined list `2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda`) in
`app/js/security/recovery-phrase.js` for the 12-word recovery phrase; the encoding code there is Trellis's own.

## Libraries loaded at runtime

Versions and SHA-384 pins live in `scripts/build-web.js` (`VENDOR`) and `app/js/notes/editor-core.js`; `node scripts/sbom.js`
lists every one of them (and every npm package and Rust crate of the desktop and mobile shells) in `dist/sbom.cdx.json`, which
each release carries. `scripts/build-web.test.js` fails when a vendored library is missing from this table.

| Library | Licence | Use |
|---|---|---|
| SortableJS 1.15.2 (`sortablejs`) | MIT | Touch-friendly drag and drop (Kanban, boards); vendored |
| marked 12.0.2 (`marked`) | MIT | Markdown rendering in task notes; vendored |
| DOMPurify 3.5.1 (`dompurify`) | Apache-2.0 / MPL-2.0 | Sanitising rendered Markdown; vendored |
| Mermaid 10.9.8 (`mermaid`) | MIT | Diagrams in notes (`app/js/notes/mermaid-render.js`); vendored when the build can fetch it, else loaded from the CDN on first use with the same SRI pin |
| KaTeX 0.16.9 (`katex`) | MIT | Maths in notes (`app/js/notes/editor-core.js`); loaded from the CDN on first use with an SRI pin, not vendored (the built-in MathML fallback is used offline) |
| DejaVu Sans 2.37 (`dejavu-fonts-ttf@2.37.3`, jsDelivr) | Bitstream Vera / DejaVu font licence (free, embedding allowed) | Subset into exported PDFs for non-Latin text (`app/js/io/pdf-unicode-writer.js`); fetched only when a page needs it |
| whisper.cpp for WebAssembly (`@fugood/node-whisper-wasm` 1.1.3: `whisper-node.js`, `whisper-node.wasm`; whisper.cpp by Georgi Gerganov and contributors) | MIT | Offline transcription (`app/js/ai/stt-whisper-worker.js`); vendored by `scripts/build-web.js`, loaded only when a speech model is downloaded and used. No model is shipped. |
| hpke-js: `@hpke/core` 1.10.1 and `@hpke/common` 1.13.0 (© Ajitomi Daisuke) | MIT | HPKE (RFC 9180) for wrapping a shared key to a device's public key (`app/js/spaces/identity.js`); their CommonJS files joined unchanged into `app/lib/hpke.js` by `scripts/lib-bundle.js`, loaded on first use |
| Yjs: `yjs` 13.6.33 and `lib0` 0.2.121 (© Kevin Jahns and the Yjs contributors) | MIT | The merge of text typed by several people in one block at once (`app/src/lib/live-text.js`); their CommonJS files joined unchanged into `app/lib/yjs.js` by `scripts/lib-bundle.js`, loaded with the live editor; the server vendors the same file (`server/vendor/yjs.js`) to check live updates |
| jose 6.3.1 (`jose`; © Filip Skokan) | MIT | Compact JWS on the sync server: identity-provider tokens, client assertions and VAPID (`server/src/jws.js`); an npm package of `server/` (`server/package-lock.json`), installed into the container image |
| hash-wasm 4.12.0 (`hash-wasm`, its `dist/argon2.umd.min.js` build; © Dani Biró) | MIT | Argon2id for sync passphrases (`app/lib/kdf.js`, run in `app/js/sync/kdf-worker.js`); vendored by `scripts/build-web.js` and, for the `trellis` client, by `server/scripts/vendor.js`; loaded only when a sync key is derived |
| Common-password list: the 10,000 most frequent entries of zxcvbn's password frequency list (`@zxcvbn-ts/language-common` 3.0.4 `passwords.json`; © 2012-2016 Dan Wheeler and Dropbox, Inc.) | MIT | Refusing common passphrases (`app/lib/common-passwords.js`, loaded with the passphrase strength meter only) |
| Fonts in `app/fonts/` (unmodified files of the `@fontsource` npm packages named in `app/fonts/fonts.css`): Inter 6.0.3, Bricolage Grotesque 6.0.3, JetBrains Mono 6.0.3, Atkinson Hyperlegible Next 6.0.1, OpenDyslexic 6.0.1, Open Sans 6.0.2, Quicksand 6.0.2, Crimson Pro 6.0.3 | SIL Open Font License 1.1 (`app/fonts/OFL.txt`) | Interface type and the readable font choices, shipped with the app |

The desktop shell (Tauri, `desktop/src-tauri/Cargo.lock`) and the mobile shell (Capacitor, `mobile/package-lock.json`) link
open-source libraries under MIT, Apache-2.0, BSD, ISC, Zlib, Unicode-3.0, MPL-2.0 and similar permissive licences; the SBOM
lists each with its exact version. Their licence texts ship inside the respective packages and crates.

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
