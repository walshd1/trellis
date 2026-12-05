// npm run lint:regex: regular expressions that backtrack super-linearly (ReDoS). This rule only; no style linting.
import regexp from "eslint-plugin-regexp";

export default [
  { linterOptions: { reportUnusedDisableDirectives: "off" } },
  {
    files: ["app/js/**/*.js", "app/lib/**/*.js", "server/src/**/*.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "script" },
    plugins: { regexp },
    rules: { "regexp/no-super-linear-backtracking": "error" },
  },
  { files: ["server/src/server.js"], languageOptions: { sourceType: "commonjs" } },
];
