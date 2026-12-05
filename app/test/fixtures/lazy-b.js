/* Fixture for app/test/lazy.smoke.js: the second file of a test Lazy group (it must run after lazy-a.js). */
"use strict";
(window.__lzOrder = window.__lzOrder || []).push(window.LZFIX ? "b" : "b-before-a");
