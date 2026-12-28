"use strict";

const { test, expect } = require("@playwright/test");
const { measure, runAxe } = require("../lib/journey/probes.cjs");

test("J03: only words on the first line clear the fold", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 100 });
  await page.setContent('<p style="margin:0;position:absolute;top:80px;width:10ch;font:16px/20px monospace">First two Below the fold</p>');
  const m = await measure(page);
  expect(m.firstScreenWordCount).toBe(2);
  expect(m.firstScreenText).toContain("Below");
});

test("J03: clipping, disclosure bodies, names and hidden words", async ({ page }) => {
  await page.setContent('<div style="height:20px;overflow:auto;font:16px/20px sans-serif">One<br>Two</div>' +
    '<span style="opacity:0">Invisible</span><span aria-hidden="true">Hidden</span>' +
    '<details><summary>Three</summary><p id="more">Four five</p></details>' +
    '<button aria-expanded="false" aria-controls="more" aria-labelledby="label">*</button><label id="label">Six</label>');
  await runAxe(page);
  const { facts } = (await measure(page, { look: true })).look;
  expect(facts.words).toEqual({ first: 3, page: 4, behind: 2 });
  expect(facts.inner_scrollers.count).toBe(1);
  expect(facts.controls).toMatchObject({ count: 2, wordless: 1, unnamed: 0 });
});
