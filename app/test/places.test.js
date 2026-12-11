/* Places on tags, the pure part (gap G14; js/projects/places.js Places): parsing what a person pastes, strict validation of
 * stored places, distance and the Nearby selection, and the preview's escaping.
 *   PLC-01 parse: "lat, lng" (comma, semicolon, space), geo: URIs, maps links with coordinates; garbage, out-of-range,
 *          exponents, hex and over-long input give null; nothing is fetched (a URL is only read as text)
 *   PLC-02 radius and valid: whole metres 25–50,000; a stored place must have numeric lat / lng in range and a valid r,
 *          strings, arrays, NaN, Infinity and extra nesting are refused; values are rounded to 6 decimals
 *   PLC-03 distance (haversine) and nearby: nearest first, near = within the radius, invalid places skipped
 *   PLC-04 preview: an SVG of numbers only (no text of the data), the position clamped to the edge when far
 * Run: node app/test/places.test.js */
"use strict";
const assert = require("node:assert");
const P = require("../js/projects/places.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };

ok("PLC-01 parse accepts pasted coordinates, geo: URIs and maps links, and refuses the rest", () => {
  assert.deepStrictEqual(P.parse("48.8584, 2.2945"), { lat: 48.8584, lng: 2.2945 });
  assert.deepStrictEqual(P.parse(" -33.8568;151.2153 "), { lat: -33.8568, lng: 151.2153 });
  assert.deepStrictEqual(P.parse("40.7128 -74.0060"), { lat: 40.7128, lng: -74.006 });
  assert.deepStrictEqual(P.parse("geo:37.786971,-122.399677;u=35"), { lat: 37.786971, lng: -122.399677 });
  assert.deepStrictEqual(P.parse("GEO:1.5,2.5,120?z=10"), { lat: 1.5, lng: 2.5 });
  assert.deepStrictEqual(P.parse("https://www.google.com/maps/place/Eiffel/@48.8583701,2.2944813,17z/data=x"), { lat: 48.85837, lng: 2.294481 });
  assert.deepStrictEqual(P.parse("https://maps.google.com/?q=51.5007,-0.1246"), { lat: 51.5007, lng: -0.1246 });
  assert.deepStrictEqual(P.parse("https://maps.apple.com/?ll=35.6586,139.7454&z=15"), { lat: 35.6586, lng: 139.7454 });
  assert.deepStrictEqual(P.parse("https://www.openstreetmap.org/?mlat=52.5163&mlon=13.3777#map=17/52.5163/13.3777"), { lat: 52.5163, lng: 13.3777 });
  assert.deepStrictEqual(P.parse("https://www.openstreetmap.org/#map=15/41.8902/12.4922"), { lat: 41.8902, lng: 12.4922 });
  assert.deepStrictEqual(P.parse("https://www.google.com/maps/place/X/data=!3d-22.951916!4d-43.210487"), { lat: -22.951916, lng: -43.210487 });
  for (const bad of ["", "   ", "Paris", "91, 0", "0, 181", "-90.0001, 0", "1e1, 2", "0x10, 2", "1,2,3", "48.8584", "NaN, 1", "Infinity, 2", "1.2.3, 4",
    "javascript:alert(1)", "geo:abc,def", "https://example.com/maps?q=Paris", "https://x/?q=91,0", "<b>1</b>, 2", "1, 2" + " ".repeat(3000), null, undefined, {}])
    assert.strictEqual(P.parse(bad), null, "refused: " + JSON.stringify(bad));
  assert.deepStrictEqual(P.parse("90, -180"), { lat: 90, lng: -180 });
  assert.deepStrictEqual(P.parse("0.0000001, -0.0000001"), { lat: 0, lng: 0 }, "rounded, no -0");
});

ok("PLC-02 radius and valid are strict", () => {
  assert.strictEqual(P.radius(250), 250); assert.strictEqual(P.radius("1000"), 1000);
  for (const bad of [24, 50001, 100.5, "100m", "1e3", "-100", "", null, NaN, Infinity, [], {}]) assert.strictEqual(P.radius(bad), null, "radius refused: " + String(bad));
  assert.deepStrictEqual(P.valid({ lat: 48.85841234567, lng: 2.2945, r: 500 }), { lat: 48.858412, lng: 2.2945, r: 500 });
  for (const bad of [null, "48,2", [48, 2, 100], { lat: "48", lng: 2, r: 100 }, { lat: 48, lng: 2 }, { lat: 48, lng: 2, r: 5 }, { lat: 95, lng: 2, r: 100 },
    { lat: 48, lng: -200, r: 100 }, { lat: NaN, lng: 2, r: 100 }, { lat: Infinity, lng: 2, r: 100 }, { lat: { valueOf: () => 1 }, lng: 2, r: 100 }, { lat: 48, lng: 2, r: "100" }])
    assert.strictEqual(P.valid(bad), null, "valid refused: " + JSON.stringify(bad));
});

ok("PLC-03 distance and nearby", () => {
  const paris = { lat: 48.8566, lng: 2.3522 }, london = { lat: 51.5074, lng: -0.1278 };
  const d = P.distance(paris, london); assert.ok(d > 340000 && d < 350000, "Paris–London ≈ 344 km: " + d);
  assert.strictEqual(P.distance(paris, paris), 0);
  const meta = { home: { place: { lat: 48.8566, lng: 2.3522, r: 200 } }, shop: { place: { lat: 48.8576, lng: 2.3522, r: 100 } }, far: { place: { lat: 51.5074, lng: -0.1278, r: 1000 } },
    broken: { place: { lat: "x", lng: 1, r: 100 } }, none: { desc: "no place" } };
  const at = { lat: 48.8567, lng: 2.3522 };
  const out = P.nearby(meta, at);
  assert.deepStrictEqual(out.map(x => x.tag), ["home", "shop", "far"]);
  assert.deepStrictEqual(out.map(x => x.near), [true, false, false], "shop is ~100 m away with a 100 m radius: just outside");
  assert.deepStrictEqual(P.nearby(meta, null), []); assert.deepStrictEqual(P.nearby(meta, { lat: 200, lng: 0 }), []); assert.deepStrictEqual(P.nearby(null, at), []);
});

ok("PLC-04 preview draws numbers only and clamps a far position", () => {
  const svg = P.preview({ lat: 10, lng: 10, r: 100 }, { lat: 10.0005, lng: 10 });
  assert.ok(/^<svg [^>]*aria-hidden="true">/.test(svg) && svg.endsWith("</svg>"));
  assert.ok(/class="plc-here"/.test(svg), "inside: a filled dot");
  const far = P.preview({ lat: 10, lng: 10, r: 100 }, { lat: 11, lng: 10 });
  const m = /cx="([\d.]+)" cy="([\d.]+)" r="5" class="plc-here off"/.exec(far); assert.ok(m, "far: a hollow dot at the edge");
  assert.ok(Math.abs(Number(m[1]) - 80) < 0.2 && Math.abs(Number(m[2]) - 8) < 0.2, "north edge: " + m[1] + "," + m[2]);
  assert.ok(!/plc-ring/.test(P.preview({ lat: "<script>", lng: 1, r: 100 })), "an invalid place draws no circle");
  assert.ok(!/</.test(P.preview(null).replace(/<\/?(svg|rect|path|circle|text)\b[^>]*>/g, "").replace("N", "")), "only the drawing's own tags");
});

console.log(`places.test.js: ${n} checks passed`);
