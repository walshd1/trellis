# Ids cited in code comments

Some comments in `app/js/` cite a short id beside the reason for a rule, for example `(CU-06)`. Most ids are explained
elsewhere: test case ids in their test file's header (listed in [TESTMAP.md](TESTMAP.md)), red-team and audit ids in
[P2P-MULTIUSER-PLAN.md](P2P-MULTIUSER-PLAN.md), [SECURITY-MODEL.md](SECURITY-MODEL.md) or the [CHANGELOG](../CHANGELOG.md).
This page holds the rest, one line each, so that every id a comment cites can be looked up. The comment beside the id
still says why the rule exists; keep that reason when you edit the code. `app/test/comments.test.js` (CMT-03) checks
that every such id in a comment is found here, in another file of `docs/`, in `app/CONTRACT.md`, in the CHANGELOG or in
a test.

## Client hardening (CU)

| Id | Rule |
|---|---|
| CU-01 | A record's id must be a safe id (`js/core/ids.js` `isId`); a record without one is refused or left out, and ids are escaped wherever they reach markup. |
| CU-02 | The sanitizer exempts a plug-in frame by the element the app made (`pluginHost`), never by an id that other markup could copy. |
| CU-03 | Records get their field types (`TrellisSafe.shape`) before lists, rows and the rules engine read them. |
| CU-04 | A colour or link field holds only a colour or a URL; an object or a list in its place is dropped. |
| CU-05 | Field types cover every field that lists, rows and the engine read: numbers are finite numbers, lists are arrays, text is text. |
| CU-06 | Actions that change sharing, roles or a space's data run only from controls the app drew; a two-click confirm counts only on an element the app armed on an earlier click. |

## Supply chain and rendering (SUP, SUPPLY)

| Id | Rule |
|---|---|
| SUP-02 | A model's answer never loads a remote image by itself; remote images in AI output load on a click. |
| SUP-03, SUP-06 | Pinned third-party files and fonts load with their SHA-384 hash (SRI); a file that does not match is refused. |
| SUP-R2-01 | No author CSS survives in an AI answer, and inline CSS elsewhere is checked after its escapes are undone. |
| SUP-R2-03 | A plug-in package's fingerprint covers `manifest.json` and the code file that a second download brings. |
| SUPPLY-01 | Diagram SVG is sanitised before it is shown, and a CDN script source is one exact pinned file, never a whole host. |

## Other

| Id | Rule |
|---|---|
| R3S-04 | The page editor reads the member's role at each key press, so a promotion or demotion applies at once. |
| R3-295 | The task editor keeps the opened row in view: it measures again while later render hooks and the list's scrolling move the row. |
| Security review v80 | A review of sharing, publishing, the web clipper and spaces encryption. Each comment that cites it states the rule it added. |
