"use strict";
// The offer receipt (docs/offer-receipt.md) is the page an agent attaches when it asks the owner to look at a build.
// This keeps its shape: decision 29's seven verdict rows plus craft, data truth and delight, once each in the
// template and once in the example; the craft look's rubric; and nothing a public repo must not carry.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { findUnsafe } = require("../../lib/journey/report.cjs");
const { SCREENSHOT_PATH_RE } = require("../../lib/journey/finalize.cjs");

const DOC = fs.readFileSync(path.join(__dirname, "..", "..", "docs", "offer-receipt.md"), "utf8");
const ROWS = ["legality", "solvability", "usability", "accessibility", "performance", "save and reload",
  "physical device", "craft", "data truth", "delight"];
const LOOK_AT = ["a blank or partial render", "clipping and overflow", "cut-off or overlapping text",
  "missing or placeholder art", "a stretched aspect", "a missing focus ring"];
const NEVER_JUDGE = ["taste", "delight", "voice", "whether the words are good"];

function section(title) {
  const start = DOC.indexOf(`\n## ${title}\n`);
  assert.ok(start >= 0, `the receipt has a "## ${title}" section`);
  const next = DOC.indexOf("\n## ", start + 1);
  return DOC.slice(start, next < 0 ? DOC.length : next);
}

// Table rows whose first cell is exactly the row name.
function rowsNamed(text, name) {
  return text.split("\n").filter((line) => {
    const cells = line.split("|").map((c) => c.trim());
    return line.trimStart().startsWith("|") && cells[1] === name;
  });
}

for (const part of ["Template", "Example (synthetic)"]) {
  test(`the ${part.toLowerCase()} has each verdict row exactly once`, () => {
    const text = section(part);
    for (const name of ROWS) assert.equal(rowsNamed(text, name).length, 1, `"${name}" appears once in ${part}`);
  });
}

test("the physical-device row stays UNKNOWN until a person checks it, and delight stays the owner's", () => {
  for (const part of ["Template", "Example (synthetic)"]) {
    const text = section(part);
    assert.match(rowsNamed(text, "physical device")[0], /UNKNOWN until a person checks it/);
    assert.match(rowsNamed(text, "delight")[0], /the owner's/);
    assert.doesNotMatch(rowsNamed(text, "craft")[0], /\bPASS\b/, `craft lists findings and never says PASS (${part})`);
  }
});

test("the craft look's rubric says what to look at and what never to judge", () => {
  const flat = section("Template").replace(/\s+/g, " ");   // markdown wraps lines anywhere
  for (const item of LOOK_AT) assert.ok(flat.includes(item), `look at: ${item}`);
  const never = flat.match(/Never judge:(.*?)(?: - |$)/);
  assert.ok(never, "the template has a 'Never judge:' item");
  for (const item of NEVER_JUDGE) assert.ok(never[1].includes(item), `never judge: ${item}`);
});

test("the receipt carries no live address, machine path, credential or screenshot path", () => {
  assert.deepEqual(findUnsafe(DOC), []);
  assert.doesNotMatch(DOC, SCREENSHOT_PATH_RE);
});
