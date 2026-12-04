## What and why

<!-- One fix or one feature. What changes for users (or maintainers), and why. Link the issue: "Fixes #123". -->

## How it was tested

<!-- The suites you ran and their results, e.g. `node app/test/foo.smoke.js` (12/12), `cd server && node --test test/*.test.js`. -->

- [ ] A regression test that fails without this change (for bug fixes) or covers the new behaviour
- [ ] `npm run test:unit`, plus the smoke suites of the area I touched
- [ ] `node scripts/codemap.js --check`, `node scripts/i18n-embed.js --check`, `node scripts/version.js --check`, `npm run typecheck`

## Checklist

- [ ] Small and focused; refactors are separate from behaviour changes
- [ ] Clean room: no code read or copied from the projects named in CONTRIBUTING.md; adapted permissive code is marked and in THIRD_PARTY_NOTICES.md
- [ ] New interface strings go through i18n (new keys listed in `app/locales/pending.json`)
- [ ] New functions of 160 bytes or more have doc comments; new files have a full header
- [ ] Security-relevant changes keep the guarantees in `docs/SECURITY-MODEL.md` (or update it)
- [ ] User-visible changes are in `CHANGELOG.md` under "Unreleased"
- [ ] `server/vendor` refreshed if I changed an `app/lib` file the server uses
