# Building the web app: bundles

`node scripts/build-web.js <target>` (web, pwa, desktop, mobile, artifact, or all) copies `app/` into `dist/…`, strips
comments from every script (`scripts/strip-comments.js`) and then bundles them with `scripts/bundle.js`. The source tree
is unchanged: `app/index.html` still loads about 240 classic scripts one by one, and that is what you debug and what the
plain artifact page runs.

## What a build ships

| Path | What it is |
|---|---|
| `b/startup-<n>.<hash>.js` | The start-up scripts, concatenated in `index.html` order and minified. About 30 chunks replace about 240 tags. |
| `b/lz-<group>.<hash>.js` | One per Lazy group (`Lazy.group("id", { files: [...] })`): the group's own files, in order. |
| `b/f-<path>.<hash>.js` | A file loaded lazily in some other way (by more than one group, through `lzJS` or `lzSrc` outside a group, or named in a file that calls `lzSrc`). Each gets a bundle of its own. |
| `b/manifest.json` | Every bundle (`kind`: startup, group or file; `strict`; `files`; `bytes`; `group`), the `map` and `covered` (see below). |
| `js/…`, `lib/…` | The individual stripped files, still there as the fallback for anything that loads a file by its path (Workers, `importScripts`, the few loaders that make their own `<script>`). The artifact target leaves out the files listed in `covered`. |

`<hash>` is the first 8 hex digits of the SHA-256 of the bundle's bytes, so a changed bundle gets a new name and an
unchanged one keeps its cached copy. Two builds of the same commit write the same bytes (the CI `build` job checks this).

The built `index.html` loads the start-up bundles in place of the original tags, has `<link rel="preload">` hints for
them in place of the files' own hints, and carries one extra inline script just before the first app script:

```html
<script>window.TRELLIS_BUNDLES={"js/notes/office-export.js":"b/lz-office.1a2b3c4d.js", …};</script>
```

Its SHA-256 is added to the page's Content-Security-Policy (`cspHashInline` in `scripts/build-web.js`).

## The `TRELLIS_BUNDLES` map

Every lazily loaded file that is in a bundle maps to that bundle. `js/core/ui-base.js` runs each src through the map in
`lzSrc`, `lzHint` and `lzUnhint` (`lzB`): the first file of a bundle that is asked for loads the bundle, and every other
file in it shares that one load (one memo per bundle, one preload hint). With no map, as on the plain page, each file
loads itself exactly as before. A file the build cannot find by reading the code (a src built at run time) is not in the
map and loads from its own path.

## Chunking rules

Concatenating classic scripts must not change what any file sees when it runs, so:

- **Strictness.** Consecutive files of the same strictness share a chunk. A strict chunk begins with its first file's own
  `"use strict"`; a sloppy file never follows one. Files are joined with `\n;\n`, so a file without a final semicolon
  cannot run on into the next.
- **No wrapping.** No file is put inside a function: top-level `let`, `const` and `class` stay shared global lexical
  bindings, as with separate script tags.
- **Declarations an earlier file can see.** In one script, function declarations are hoisted and `let` / `const` /
  `class` are in their dead zone from the start. So a new chunk starts before a file whose top-level function, `let`,
  `const` or `class` an earlier file of the chunk probes (`typeof X`, `window.X`, `globalThis.X`, `self.X`, `"X" in …`),
  and before a file that declares a name an earlier file declared, unless both are `var`.
- **Files that know their own URL.** A file that reads `document.currentScript` or calls `Pipes.claimSecurity`
  (`js/core/ui-base.js` and the security files) keeps its own `<script>` tag at its own path and is never bundled.
- **Start-up runs.** Only consecutive local `<script src="js/…">` / `lib/…` tags with nothing but white space between them
  are merged. An inline script, a CDN or vendored library, or any other element ends the run, so everything still runs in
  the same order.
- **Lazy groups.** A group's bundle holds its files that are in no other group, not at start-up and not loaded any other
  way. Any other file in the group's list cuts the run into consecutive bundles, so the load order is unchanged and no
  file runs twice or earlier than before.

What still differs from separate tags: an exception thrown at the top level of one file stops the rest of its chunk, and
promise callbacks queued by one file run after the whole chunk instead of between files. Neither is relied on.

## Minification

Token-safe and conservative: comments go (`scripts/strip-comments.js`), then indentation and blank lines. A line break
stays unless the token before it is `;` `{` `,` `(` `[` or the one after it is `}` `)` `]` `,` `;`, where no automatic
semicolon can depend on it; a space stays only where two tokens would otherwise merge. Nothing is renamed, and strings,
templates and regular expressions are copied byte for byte (code built from `fn.toString()` still runs). The tokens come
from the TypeScript parser (the `typescript` devDependency), so a regular expression and a division are told apart by the
grammar. Each bundle must compile (`vm.Script`) or the build stops; `scripts/bundle.test.js` checks that every bundle's
token stream equals its files' token streams joined by `;`.

## Service worker (PWA)

The precache list names the start-up bundles; the first-use list names the other bundles and leaves out the files in
`covered`. Bundles are warmed in the background like the lazily loaded js/ and lib/ files (`SW_REV` 6). They are static
app files (the `b/` folder is on the worker's allow-list), never dynamic answers. On an update, a bundle whose content is
unchanged keeps its name and hash, so it moves over from the old cache into the runtime cache like any unchanged lazily
loaded file; a changed bundle has a new name and is fetched on first use. A file a bundle covers is in neither list (a
stray request for it by path is still cached as a static file). `app/test/sw-cache.smoke.js` checks all of this.

## The `artifact` target

`node scripts/build-web.js artifact` writes `dist/artifact`: `index.html` kept as the artifact fragment (the same shape as
`app/index.html`: CDN tags with their integrity hashes, no doctype, no platform glue), the bundles, `locales/*.json`,
`assets/`, and only the individual files something still loads by path. It is meant to be published as a hosted static
page and has about 220 files where `app/` has about 900.

## Debugging and measuring

- `node scripts/build-web.js web --no-bundle` builds without bundling (the individual stripped files, as before).
- `node scripts/bundle.js DIR` bundles an existing build folder in place.
- `scripts/bundle.test.js` BND-06 keeps the bundled start-up within `scripts/bundle-baseline.json` (requests, raw and gzip
  bytes of what the built web `index.html` loads at start-up) and prints the unbundled numbers beside it. At the time of
  writing: 242 start-up scripts, 3,576,788 B raw, 1,185,936 B gzip unbundled; 35 scripts, 3,111,135 B raw, 1,009,881 B
  gzip bundled (see "Start-up weight" below). `app/test/startup-baseline.json` still limits the source start-up code by token bytes, and counts start-up requests
  and precached files the way this bundler cuts them (scripts/startup-metrics.js `requests()`, `precacheCount()`; BND-06
  and scripts/build-web.test.js check them against real builds), so a start-up file can be split without moving them.
- The smoke suites can run against a build: `TRELLIS_APP_DIR=dist/web node scripts/run-tests.js --smoke --bundled`
  serves the folder over HTTP on 127.0.0.1 and runs them there (docs/testing.md "The bundled build").

## Start-up weight

What the first screen (Focus or Inbox) really runs was measured with Playwright's Chromium JS coverage
(`page.coverage.startJSCoverage`, block coverage): the page served over HTTP with the service worker and other hosts
blocked, coverage taken once `S.ready` is set and `#viewBody` is drawn. In source mode the first screen loaded 242 scripts,
4,840,911 B (comments included), of which 41.8 % ran; about 2.7 MB sat in functions never called. Most of that is
registration-heavy code (routes, ACT handlers, Settings sections, hooks) that has to stay or keep a stub; the largest
files with the least use were:

| File (source, with comments) | Bytes | Ran at first screen | Outcome |
| --- | ---: | ---: | --- |
| js/i18n/i18n.js | 444,519 | data, read whole | split (step 2): 484 strings stay, the rest is js/i18n/i18n-en.js |
| js/core/parse.js | 176,489 | 30 % | kept at start-up: QuickAdd and Filter are synchronous (see below); since CORE-04 step 4 three start-up files |
| js/projects/project-pages.js | 135,029 | 27 % | split (step 1): 55,827 B stay, the rest is the Lazy group "pjpages" |
| js/sync/sync.js | 116,906 | 42 % | kept: the sync engine and keyring run at start-up |
| js/notes/editor-core.js | 100,924 | 35 % | kept: the block renderer is used by rows and notes previews |
| js/tasks/drawer.js | 73,487 | 15 % | split (step 1): 14,124 B stay, the rest is the Lazy group "drawer" |
| js/tasks/time-tracking.js | 80,818 | 30 % | kept (timers, row chips, Settings) |
| js/views/view-options.js | 63,813 | 23 % | kept (view menus and layers other files wrap) |

**Step 1, Lazy groups.** The start-up file keeps everything that registers something (routes, BODY entries, AFTER hooks,
Layers points, CSS, globals other files read) and every ACT name as a forwarder that loads the group and then calls the
real handler; views drawn before the group is in show "Loading…" and draw again when it arrives (as the other wave R
groups). Both groups are `eager: "idle"`, so after the first screen they arrive without a click.

**Step 2, the English catalogue.** The first screens read few of the 8,128 English strings: instrumenting `I18n.t` on
Focus, Inbox, Today, Upcoming, Next, Waiting, Someday, My Day, Projects and Calendar (empty profile and a profile with
dated, recurring, delegated, project and checklist tasks, up to 4 s after the first screen) found 451 + 32 distinct keys.
About 7,100 call sites go through a helper with the English inline (IT, I7, LX, …), against roughly 750 literal-key
sites without one, so the inline English alone could not stand in for the catalogue. Instead:
- js/i18n/i18n-en.js holds the whole catalogue (the strings are edited there and in locales/en.json); js/i18n/i18n.js keeps
  the first screens' 484 strings (those keys plus all `nav.*`, `route.*`, `toast.*`, `lock.*` and `lang.*`) in an
  "en-core" block that `node scripts/i18n-embed.js` writes from i18n-en.js (`--check` fails when the two differ).
- index.html preloads i18n-en.js beside the start-up scripts, so it downloads in parallel and is no longer one of the
  scripts the page parses in order; i18n.js runs it with a script tag (`I18n.whenFull`; the bundle map is honoured, a
  built page loads it as its own file) when core.js initBackend asks, which waits for it (at most 4 s, as for a
  language's own catalogue) before the first screen. `I18n.fill` puts every key into EN in its original order. Until then
  (the lock screen, a load error, a slow or failed load) the en-core subset answers, and a key looked up meanwhile that
  the catalogue has makes js/i18n/languages.js draw again once it comes (`I18n.onFull`). A page that never reaches its
  first screen loads it 3 s after DOMContentLoaded. In Node, i18n.js requires it at once, so tests and scripts see every key.
- A variant that drew an English first screen before running the catalogue (for the eight list routes measured) was
  tried and dropped: a look or feature other than the defaults reads strings outside the subset (the Vikunja look in
  sp-vik.smoke.js did), so the screen would show their inline English or key for a frame and be drawn again just after
  start, which also broke a test that typed right away. Waiting keeps every first screen as before.
  Inserting the script as soon as i18n.js runs (instead of when initBackend asks) was dropped too: it ran the catalogue
  in the middle of the start-up scripts, gave no measurable gain and shifted when idle work happens, which several
  timing-sensitive suites noticed (e-lazy ELZ-03 every time).
- The PWA precaches i18n-en.js (the preload link makes it part of the shell), so offline starts have every string.
- `app/test/startup-lazy.smoke.js` SLZ-06 makes i18n-en.js unavailable and checks each list route's first screen is drawn
  from the subset with no key missed and no raw key shown; SLZ-07 and 08 check it runs before the first screen, once, in
  English and in German.

**parse.js** stays at start-up (since CORE-04 step 4 as three start-up files in load order: js/core/parse-dates.js, the date
grammar and shared helpers; js/core/parse-quickadd.js, QuickAdd; js/core/parse.js, Filter): `QuickAdd.parse` / `parseDate` and `Filter.compile` are synchronous APIs called by quick add,
templates, repeats, imports, saved filters and sync right after start, and its grammars (Taskwarrior vocabulary, time
phrases, recurrence) are shared by both; a lazily loaded grammar would parse input given before it arrived differently.
The other interface languages' words already load on demand (js/core/parse-langs.js).

Before and after (2026-12-11; first render = time from navigation to the first drawn view, medians of 10 runs, 5 + 5
interleaved, on a machine shared with other jobs where single runs vary by ±30 %):

| | Before | Step 1 | Step 2 |
| --- | ---: | ---: | ---: |
| Source: start-up scripts / code weight (startup-metrics) | 239 / 4,009,413 B | 239 / 3,879,859 B | 239 / 3,466,381 B (-13.5 %) |
| Bundled web build: requests | 36 | 35 | 35 |
| Bundled web build: raw | 3,595,242 B | 3,479,073 B | 3,111,135 B (-13.5 %) |
| Bundled web build: gzip | 1,161,634 B | 1,129,906 B | 1,009,881 B (-13.1 %) |
| Source: first render, median of 10 | 874 ms | | 999 ms |
| Bundled: first render, median of 10 | 564 ms | | 610 ms |

The time to first render did not change measurably on this machine: other sets of 10 runs (the two dropped variants above) gave
1,338 → 1,319 ms and 1,118 → 1,226 ms (source), 785 → 796 ms and 679 → 619 ms (bundled), and the same build varied by
400 ms between rounds; the bytes the start-up path parses fell by 13 %,
short of the 30 % aimed at. What is left is code that runs or registers at start-up: the sync stack (`lib/sync-merge`,
`crdt-fields`, `js/sync/*`), the parsers, the models, the render loop and the stubs of the lazy groups.
