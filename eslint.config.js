/* ESLint configuration for the tooling: ESLint's recommended rules on scripts/*.js and server/scripts/*.js (CommonJS,
 * Node 24). The app and the server sources are not linted here; their only lint is the regular-expression check
 * (eslint.regex.config.mjs, npm run lint:regex). Loaded by `npm run lint:tools` (eslint and @eslint/js are pinned
 * devDependencies; update them together). Tests: scripts/lint-tools.test.js. */
"use strict";
const js = require("@eslint/js");
const node = Object.fromEntries(["require", "module", "exports", "process", "console", "Buffer", "__dirname", "__filename", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate", "queueMicrotask", "structuredClone", "URL", "URLSearchParams", "TextEncoder", "TextDecoder", "AbortController", "AbortSignal", "fetch", "Response", "Request", "Headers", "performance", "crypto", "atob", "btoa", "globalThis"].map(n => [n, "readonly"]));

module.exports = [
  { ignores: ["**/*", "!scripts/", "!scripts/*.js", "!server/", "!server/scripts/", "!server/scripts/*.js"] },
  {
    files: ["scripts/*.js", "server/scripts/*.js"],
    ...js.configs.recommended,
    languageOptions: { ecmaVersion: "latest", sourceType: "commonjs", globals: node },
    rules: {
      ...js.configs.recommended.rules,
      // Keep the ESLint 10 checks active while the tooling still runs on ESLint 9.
      "no-useless-assignment": "error",
      "preserve-caught-error": "error",
      // house style: catch (e) {} for a best-effort step, and const { x, ...rest } = o to leave x out
      "no-unused-vars": ["error", { caughtErrors: "none", ignoreRestSiblings: true }],
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
  // page code: these files pass functions to page.evaluate, which run in the app with its globals (S, go, Lazy, document)
  { files: ["scripts/visual-views.js", "scripts/build-web.test.js"], rules: { "no-undef": "off" } },
];
