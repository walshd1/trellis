/* Addresses stored in records go through the link allow-list (js/security/secrets-and-allowlists.js safeUrl) before they
 * become a link.
 *   LC-U01 js/objects/objects-ui.js fileLink: a Files property address that is not a viewable upload and not an allowed link
 *          ("javascript:", "vbscript:") gives href="#"; https and viewable data: uploads keep their address
 *   LC-U02 js/notes/pages-view.js: the cover photo credit link passes its author address through safeUrl
 * Run: node app/test/link-checks.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = f => fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8");
const c = { console, addEventListener() {}, W13D: { safeHref: () => true } }; c.window = c; c.globalThis = c; vm.createContext(c);
vm.runInContext(read("security/secrets-and-allowlists.js"), c);
c.esc = s => String(s).replace(/[&<>"']/g, ch => "&#" + ch.charCodeAt(0) + ";");
globalThis.esc = c.esc; c.html = require("../js/core/html-tag.js").html; // fileLink builds its attributes with the html tag

const m = /const fileLink = \(x, A\) => \{[\s\S]*?\n {2}\};/.exec(read("objects/objects-ui.js"));
assert.ok(m, "fileLink found");
const fileLink = vm.runInContext("(() => { " + m[0] + " return fileLink; })()", c);
const href = u => /href="([^"]*)"/.exec(String(fileLink({ id: "f1", url: u }, "")))[1];
assert.equal(href("javascript:alert(1)"), "#", "a script address is not linked");
assert.equal(href("vbscript:x"), "#", "nor vbscript");
assert.equal(href("https://example.com/a.pdf"), "https://example.com/a.pdf", "https is kept");
assert.equal(href("data:image/png;base64,AAAA"), "data:image/png;base64,AAAA", "a viewable upload is kept");
console.log("  ok - LC-U01 a Files property link goes through the link allow-list");

const pv = read("notes/pages-view.js");
const credit = /afp-credit[^\n]*/.exec(pv);
assert.ok(credit && /href="\$\{(?:esc\()?safeUrl\(String\(p\.cover\.credit\.authorUrl/.test(credit[0]), "the credit link is checked");
console.log("  ok - LC-U02 the cover photo credit link goes through the link allow-list\n\n2 checks passed");
