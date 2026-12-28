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

const fs = require("fs");
const path = require("path");
const { run } = require("./helpers/run.cjs");

const clean = fs.readFileSync(path.join(__dirname, "fixtures/look/index.html"), "utf8");
const promise = [{ see: "Reading list" }, { open: "Checked" }, { see: "Unlisted volumes" }];
const changes = [
  ["smaller type", html => html.replace("18px", "14px"), s => s.type.under16],
  ["filler", html => html.replace("</main>", "<p>" + "Some more books. ".repeat(80) + "</p></main>"), s => s.height],
  ["disclosure", html => html.replace("<p>", "<details><summary>More</summary><p>").replace("</p>", "</p></details>"), s => s.words.behind],
  ["missing name", html => html.replace(' aria-label="Star"', ""), s => s.controls.unnamed, ["axe", "4.1.2"]],
  ["wide box", html => html.replace("</main>", '<div style="width:600px;height:12px"></div></main>'), s => Number(s.sideways), ["1.4.10"], "phone"],
  ["covered link", html => html.replace("<main>", '<main><div style="position:sticky;top:0;height:80px;margin-bottom:-80px;background:white;z-index:2"></div>'), s => s.keys.covered, ["2.4.11"]],
  ["endless motion", html => html.replace("</style>", "@keyframes drift { to { transform:translateY(2px) } } button { animation: drift 2s infinite }</style>"), s => s.motion, ["2.2.2"]],
  ["long lines", html => html.replace("</main>", '<p style="max-width:120ch;font:16px/1.5 monospace">' + "Many books. ".repeat(35) + "</p></main>"), s => s.lines.longest, ["1.4.8"], "desktop"],
  ["four button styles", html => html.replace("</main>", [2,4,6,8].map(n => '<button style="border-radius:' + n + 'px">Book</button>').join("") + "</main>"), s => s.controls.looks],
  ["lost promise", html => html.replace("Unlisted volumes", "Other books"), s => s.promise.step || 0, ["promise broke at step 3 (see)"]],
];

async function inspect(dir, html, extra = []) {
  const dist = path.join(dir, "dist"), out = path.join(dir, "out");
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, "index.html"), html);
  const file = path.join(dir, "steps.json");
  fs.writeFileSync(file, JSON.stringify(promise));
  const res = await run(process.execPath, ["uat_journey.cjs", "look", dist, "--out", out, "--promise", file, "--main", "Checked", ...extra]);
  expect(res.status, res.stderr).toBe(0);
  const report = fs.readFileSync(path.join(out, "report.md"), "utf8");
  const raw = fs.readFileSync(path.join(out, "summary.json"), "utf8");
  expect(report + raw).not.toMatch(/Star|Unlisted|Shelf|Reading list|Checked|evening/);
  const items = report.split("## Look at")[1].split("## phone")[0].trim().split("\n");
  return { out, report, items, sizes: JSON.parse(raw).sizes };
}

test("J03: one change at a time moves the expected fact and only its own Look at lines", async ({}, info) => {
  const base = await inspect(info.outputPath("base"), clean);
  expect(base.items).toEqual(["Nothing under Look at. That is not praise: taste is a person's."]);
  for (const [size, s] of Object.entries(base.sizes)) {
    expect(s.promise).toMatchObject({ status: "KEPT", opened: 1 });
    expect(s.keys).toEqual({ main: 3, stops: 3, covered: 0 });
    for (const view of ["first","whole"]) expect(fs.existsSync(path.join(base.out, "private", size + "-" + view + ".png"))).toBe(true);
  }
  for (const [name, edit, fact, sources = [], only] of changes) {
    await test.step(name, async () => {
      const now = await inspect(info.outputPath(name), edit(clean), ["--against", base.out]);
      for (const size of only ? [only] : ["phone", "desktop"]) {
        expect(fact(now.sizes[size]), name + " " + size).toBeGreaterThan(fact(base.sizes[size]));
      }
      expect(now.report).toContain(" → ");
      if (name === "disclosure") expect(fs.readFileSync(path.join(now.out, "private/words-that-left.md"), "utf8")).toContain("one tap away: Choose");
      if (!sources.length) expect(now.items).toEqual(base.items);
      else {
        for (const source of sources) expect(now.items.some(item => item.includes(source)), name + " " + now.items).toBe(true);
        for (const item of now.items) {
          expect(sources.some(source => item.includes(source)), item).toBe(true);
          if (only) expect(item).toContain(only);
        }
      }
    });
  }
});

test("J03: a blank page and an address leave no results", async ({}, info) => {
  const dir = info.outputPath("blank");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), "<body></body>");
  const out = info.outputPath("out");
  for (const folder of [dir, "https://127.0.0.1:PORT/"]) {
    const res = await run(process.execPath, ["uat_journey.cjs", "look", folder, "--out", out]);
    expect(res.status, res.stderr).toBe(2);
    expect(res.stderr.trim().split("\n").at(-1)).toMatch(folder === dir ? /^NOT MEASURED/ : /^Use a built folder.*\.$/);
    if (fs.existsSync(out)) expect(fs.readdirSync(out)).toEqual([]);
  }
});
