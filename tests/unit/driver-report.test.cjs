"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
process.env.UAT_MAX_ELEMENTS = "20";   // read once, when the driver is loaded

// The driver needs Playwright, and this suite must also run where node_modules is not present: skip there, not fail.
let playwrightPath;
try { playwrightPath = require.resolve("@playwright/test"); } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
const driver = playwrightPath ? require("../../uat_driver.cjs") : null;
const { reload, readAfter, capture, trackPass } = driver || {};
const driverTest = (name, fn) => test(name, { skip: driver ? false : "Playwright is not installed here" }, fn);

const fail = async () => { throw new Error("interrupted"); };

driverTest("reload stops the pass and gives the reason", async () => {
  const issues = [];
  const add = (...args) => issues.push(args);
  assert.equal(await reload({ goto: fail }, "sample", "forms", add), false);
  assert.deepEqual(issues, [["problem", "forms", "Reload failed: interrupted"]]);
  assert.equal(await reload({ goto: async () => ({ ok: () => false, status: () => 503 }) }, "sample", "forms", add), false);
  assert.match(issues[1][2], /503/);
});

driverTest("an unreadable result has no signature to compare", async () => {
  const issues = [];
  assert.equal(await readAfter({ evaluate: fail }, "Go", (...args) => issues.push(args)), null);
  assert.deepEqual(issues, [["note", "Go", "Could not read the page: interrupted"]]);
});

driverTest("a failed capture names the error and supplies no artifact", async () => {
  const issues = [];
  assert.equal(await capture("missing.png", fail, (...args) => issues.push(args)), null);
  assert.deepEqual(issues, [["note", "missing.png", "Capture failed: interrupted"]]);
  assert.equal(await capture("missing.png", async () => {}, (...args) => issues.push(args)), null);
  assert.match(issues[1][2], /missing/);
});

driverTest("only completed actions count when controls disappear", () => {
  const issues = [];
  const pass = trackPass("mouse", ["Go", "More"].map(text => ({ tag: "button", text })), (...args) => issues.push(args));
  pass.exercised++;
  pass.skipRest(1, "list changed");
  assert.equal(pass.exercised, 1);
  assert.equal(pass.found, 2);
  assert.equal(pass.partial, true);
  assert.deepEqual(issues, [["note", "interactive elements (mouse)", "Stopped at 1 of 2, the rest were not tried: list changed."]]);
});

driverTest("a long page gets one note about the limit, not one for each control", () => {
  const issues = [];
  trackPass("touch", Array(500).fill({ tag: "button", text: "Go" }), (...args) => issues.push(args));
  assert.equal(issues.length, 1);
  assert.match(issues[0][2], /500 visible.*UAT_MAX_ELEMENTS/);
});
