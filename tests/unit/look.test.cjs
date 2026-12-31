"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { compareRuns, lookAt, renderLook } = require("../../lib/journey/look-report.cjs");

function summary() {
  return {
    kind: "look", state: "clear", engine: "123.1", data_sha256: "a", promise_sha256: null,
    sizes: { phone: {
      view: { width: 390, height: 844 }, settled: true, loading: { missing: 0, errors: 0 }, reasons: {}, floor: {}, promise: { status: "NOT RUN" },
      words: { first: 5, page: 8, behind: 1 }, height: 1, inner_scrollers: { count: 0, tallest: 0 },
      sideways: false, motion: 0, ink: 0.1, pictures: { count: 0, share: 0 },
      controls: { count: 1, wordless: 0, unnamed: 0, under24: 0, under44: 0, looks: 1 },
      keys: { main: null, stops: 1, covered: 0 }, type: { sizes: 1, families: 1, smallest: 16, under16: 0 },
      lines: { middle: 40, longest: 60, spacing: 1.5, justified: 0, capitals: 0 },
    } },
  };
}

test("look compares changed numbers, counts unchanged ones and keeps text private", () => {
  const old = summary(), now = summary();
  old.sizes.phone.floor = { "button-name": 1 };
  now.sizes.phone.words.first = 1;
  now.engine = "123.2";
  const before = { sizes: { phone: { first: ["Copper", "Hidden", "Absent", "Indigo sky", "Same"] } } };
  const after = { sizes: { phone: { first: ["Same"], page: ["Same", "Copper", "Indigo sea"], behind: ["Hidden"] } } };
  const privateText = compareRuns(old, now, before, after);
  assert.deepEqual(now.sizes.phone.left, { lower: 1, "one tap away": 1, gone: 1, reworded: 1 });
  assert.match(privateText, /reworded: Indigo sky/);
  const report = renderLook(now, old);
  assert.match(report, /first view 5 → 1/);
  assert.match(report, /button-name 1 → 0/);
  assert.match(report, /[1-9]\d* numbers stayed the same/);
  assert.doesNotMatch(report, /page 8/);
  assert.doesNotMatch(report + JSON.stringify(now), /Copper|Hidden|Absent|Indigo|Same/);
});

for (const [reason, change] of [
  ["state changed", s => s.state = "empty"], ["view size changed", s => s.sizes.phone.view.width++],
  ["browser major version changed", s => s.engine = "124.0"], ["data changed", s => s.data_sha256 = "b"],
  ["promise file changed", s => s.promise_sha256 = "c"],
  ["page did not settle", s => s.sizes.phone.settled = false],
]) for (const run of ["old", "new"]) {
  test("look comparison is UNKNOWN, " + reason + " in the " + run + " run", () => {
    const old = summary(), now = summary();
    change(run === "old" ? old : now);
    compareRuns(old, now);
    const report = renderLook(now, old);
    assert.ok(report.includes("UNKNOWN, " + reason + "."));
    assert.doesNotMatch(report, /→/);
  });
}

test("Look at takes only the first three across both sizes, in source order", () => {
  const { sizes } = summary();
  assert.deepEqual(lookAt(sizes), []);
  sizes.desktop = structuredClone(sizes.phone);
  sizes.phone.motion = 2;
  sizes.phone.sideways = true;
  sizes.phone.controls.unnamed = 2;
  sizes.desktop.promise = { status: "BROKEN", step: 4, kind: "see" };
  sizes.desktop.floor = { contrast: 3 };
  assert.deepEqual(lookAt(sizes), ["desktop 3 serious or critical faults (axe)", "desktop promise broke at step 4 (see)", "phone 1 sideways scroll (WCAG 1.4.10)"]);
});
