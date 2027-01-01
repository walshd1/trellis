// npm run lint:regex: regular expressions that backtrack super-linearly (ReDoS),
// or that read the rest of the text again from every start that fails. These rules only; no style linting. Every pattern is also timed:
// app/test/regex-speed.test.js.
import regexp from "eslint-plugin-regexp";

export default [
  { linterOptions: { reportUnusedDisableDirectives: "off" } },
  {
    files: ["app/js/**/*.js", "app/lib/**/*.js", "app/src/**/*.js", "server/src/**/*.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "script" },
    plugins: { regexp },
    rules: { "regexp/no-super-linear-backtracking": "error", "regexp/no-super-linear-move": ["error", { report: "certain", ignoreSticky: true, ignorePartial: true }] },
  },
  // app/lib is generated: our files there are checked in app/src, the others are upstream code given short, checked values.
  { files: ["app/lib/**/*.js"], rules: { "regexp/no-super-linear-move": "off" } },
  // The Yjs bundle is deliberately byte-for-byte upstream code (lib-bundle.test.js). ESLint 10 rejects old
  // eslint-env comments, even with flat config. Blank only standalone browser-env directives in the lint input,
  // keeping offsets and all regex rules (and the committed bundle) unchanged.
  {
    files: ["app/lib/yjs.js"],
    processor: {
      preprocess: text => [text.replace(/^\/\* eslint-env browser \*\/$/gm, line => " ".repeat(line.length))],
      postprocess: messages => messages.flat(),
    },
  },
  { files: ["server/src/server.js"], languageOptions: { sourceType: "commonjs" } },
  { files: ["app/src/**/*.js"], languageOptions: { sourceType: "module" } }, // the lib/ sources (scripts/esm-lib.js)
];
