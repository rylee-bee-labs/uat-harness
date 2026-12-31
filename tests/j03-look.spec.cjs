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

test("J03: words that stay hidden once their panel opens are not behind it", async ({ page }) => {
  await page.setContent('<details><summary>One</summary><p>Two</p><p hidden>Never</p><p style="opacity:0">Never</p><p style="opacity:0;transition:opacity .2s">Fades</p><p style="opacity:0;transition:color .2s">Never</p><p style="opacity:0;transition:color .2s,opacity 0s">Never</p>' +
    '<div style="visibility:hidden">Never<p style="visibility:visible">Shown</p></div><p style="position:absolute;width:1px;height:1px;overflow:hidden">Never</p><p style="width:1px;height:1px;overflow:clip">Never</p><span style="width:1px;height:1px;overflow:hidden">Inline</span><div aria-hidden="true"><b>Decoration</b></div></details>' +
    '<button aria-expanded="false" aria-controls="panel">Three</button><div id="panel" hidden style="overflow:hidden"><p>Four</p><p style="display:none">Never</p>' +
    '<button aria-expanded="false" aria-controls="inner">Five</button><p id="inner" hidden aria-hidden="true">Six</p></div>' +
    '<button aria-expanded="false" aria-controls="veil">Menu</button><div id="veil" style="visibility:hidden">Seven<p>Eight</p></div>' +
    '<div hidden><details><summary>Never</summary>Never</details><button aria-expanded="false" aria-controls="shut">Never</button><p id="shut" hidden>Never</p></div>' +
    '<div style="display:contents;overflow:clip">No</div><div style="display:contents;overflow:hidden">box</div><span style="overflow:hidden">Inline</span>');
  const { facts, text } = (await measure(page, { look: true })).look;
  expect(text.behind).toEqual(["Two", "Fades", "Shown", "Inline", "Four", "Five", "Six", "Seven", "Eight"]);
  expect(facts.words).toMatchObject({ page: 6, behind: 9 });
});

test("J03: hidden ancestors and the duration paired with opacity decide which words can appear", async ({ page }) => {
  await page.setContent(`
    <button aria-expanded="false" aria-controls="wrapped own hidden">Show</button>
    <div style="visibility:hidden">
      <div id="wrapped">Lost <span style="visibility:visible">Found</span></div>
    </div>
    <div id="own" style="visibility:hidden">Available</div>
    <div aria-hidden="true"><div id="hidden">Decoration</div></div>
    <details><summary>More</summary>
      <span style="visibility:hidden">Invisible</span>
      <span style="opacity:0;transition:color 0s,opacity .2s">Fades</span>
      <span style="opacity:0;transition:color .2s,opacity 0s">Static</span>
      <span style="opacity:0;transition:transform .2s">Still</span>
    </details>`);
  const { text } = (await measure(page, { look: true })).look;
  expect(text.behind).toEqual(["Found", "Available", "Fades"]);
});

test("J03: tabs that share one panel hide it only while all of them are closed", async ({ page }) => {
  await page.setContent('<button aria-expanded="true" aria-controls="panel">Cast</button>' +
    '<button aria-expanded="false" aria-controls="panel">Look</button><p id="panel">Shared words</p>');
  const words = async () => (await measure(page, { look: true })).look.facts.words;
  expect(await words()).toMatchObject({ page: 4, behind: 0 });
  await page.locator("button").first().evaluate(tab => tab.setAttribute("aria-expanded", "false"));
  expect(await words()).toMatchObject({ page: 2, behind: 2 });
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

test("J03: the promise uses local data, follows a link, goes back and refuses an action", async ({}, info) => {
  const steps = info.outputPath("walk.json");
  const data = info.outputPath("data.json");
  const dist = info.outputPath("build");
  const out = info.outputPath("result");
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(data, JSON.stringify({ "/api/list": { title: "Fiction" } }));
  fs.writeFileSync(path.join(dist, "index.html"), "<h1>Second page</h1>");
  fs.writeFileSync(path.join(dist, "list.html"), '<meta name="viewport" content="width=device-width"><span id="label">Browse</span><a href="/" aria-labelledby="label">*</a>' +
    '<button>Remove</button><h1 style="margin-top:1200px"></h1>' +
    '<script>fetch("/api/list").then(r=>r.json()).then(data=>document.querySelector("h1").textContent=data.title)</script>');
  fs.writeFileSync(steps, JSON.stringify([{ see: "Fiction" }, { open: "Browse" }, { see: "Second page" },
    { back: true }, { see: "Fiction" }, { open: "Remove" }, { see: "Never reached" }]));
  const args = ["uat_journey.cjs", "look", dist, "--path", "list.html", "--data", data, "--state", "clear", "--out", out, "--promise", steps];
  const runLook = await run(process.execPath, args);
  expect(runLook.status, runLook.stderr).toBe(0);
  const original = fs.readFileSync(path.join(out, "summary.json"), "utf8");
  const summary = JSON.parse(original);
  expect(summary.state).toBe("clear");
  for (const s of Object.values(summary.sizes)) {
    expect(s.promise).toMatchObject({ status: "NOT MEASURED", step: 6, kind: "open", opened: 1, scrolled: 2 });
  }
  expect((await run(process.execPath, [...args, "--against", out])).status).toBe(2);
  expect(fs.readFileSync(path.join(out, "summary.json"), "utf8")).toBe(original);
});

test("J03: a control that covers its card is as big as the card", async ({ page }) => {
  await page.setContent('<style>button{all:unset;font:12px/14px sans-serif} .card{position:relative;padding:20px} .card button::after{content:"";position:absolute;inset:0}</style>' +
    '<div class="card"><button>Open</button></div><button>Tiny</button>');
  const { facts, text } = (await measure(page, { look: true })).look;
  expect(facts.controls).toMatchObject({ count: 2, under24: 1 });
  expect(text.under24).toEqual(["Tiny"]);
});

test("J03: a press step uses a plain button on the local copy and counts the write it tried, not the picture it could not load", async ({}, info) => {
  const dist = info.outputPath("build"), steps = info.outputPath("walk.json"), out = info.outputPath("result");
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, "index.html"), '<meta name="viewport" content="width=device-width"><button>Tidy up</button><p>Books</p>' +
    '<script>document.querySelector("button").onclick=()=>{fetch("/api/tidy",{method:"POST"}).catch(()=>{});new Image().src="http://elsewhere.invalid/star.png";document.querySelector("p").textContent="Shelves"}</script>');
  fs.writeFileSync(steps, JSON.stringify([{ see: "Books" }, { press: "Tidy up" }, { see: "Shelves" }]));
  const res = await run(process.execPath, ["uat_journey.cjs", "look", dist, "--out", out, "--promise", steps]);
  expect(res.status, res.stderr).toBe(0);
  for (const s of Object.values(JSON.parse(fs.readFileSync(path.join(out, "summary.json"), "utf8")).sizes)) {
    expect(s.promise).toEqual({ status: "KEPT", opened: 1, scrolled: 0, stopped: 1 });
    expect(s.moved).toBe(false);
  }
});

test("J03: a run neither stops at nor touches what another run in the same folder has staged", async ({}, info) => {
  const dist = info.outputPath("build"), out = info.outputPath("result"), theirs = path.join(out, ".staging", "private", "phone.png");
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, "index.html"), '<meta name="viewport" content="width=device-width"><p>Books</p>');
  fs.mkdirSync(path.dirname(theirs), { recursive: true });
  fs.writeFileSync(theirs, "theirs");
  const both = await Promise.all([1, 2].map(() => run(process.execPath, ["uat_journey.cjs", "look", dist, "--out", out])));
  for (const res of both) expect(res.status, res.stderr).toBe(0);
  expect(fs.readFileSync(theirs, "utf8")).toBe("theirs");
  expect(fs.readdirSync(out).filter(name => name.startsWith("."))).toEqual([".staging"]);
});

test("J03: a page that could not finish loading says so first", async ({}, info) => {
  const dist = info.outputPath("build"), out = info.outputPath("result");
  fs.mkdirSync(dist, { recursive: true });
  const look = async (html) => {
    fs.writeFileSync(path.join(dist, "index.html"), '<meta name="viewport" content="width=device-width"><h1>Shelf</h1>' + html);
    const res = await run(process.execPath, ["uat_journey.cjs", "look", dist, "--out", out]);
    expect(res.status, res.stderr).toBe(0);
    const [report, raw, evidence] = ["report.md", "summary.json", "private/evidence.json"].map(name => fs.readFileSync(path.join(out, name), "utf8"));
    fs.rmSync(out, { recursive: true });
    expect(report + raw).not.toMatch(/ladder|paint/);
    return { report, phone: JSON.parse(raw).sizes.phone, text: JSON.parse(evidence).sizes.phone };
  };
  fs.writeFileSync(path.join(dist, "fill.mjs"), 'document.querySelector("h1").textContent = "Three small books"');
  const whole = await look('<script type="module" src="./fill.mjs"></script>');
  expect(whole.phone).toMatchObject({ loading: { missing: 0, errors: 0 }, words: { page: 3 } });
  const half = await look('<img alt="" src="/ladder.png"><script>fetch("/api/ladder"); fetch("/api/ladder"); fetch("/ladder"); throw new Error("Failed to load resource: no paint")</script>');
  expect(half.phone.loading).toEqual({ missing: 3, errors: 1 });
  expect(half.report).toMatch(/## Look at\n\n- phone 3 requests this copy could not answer/);
  expect(half.text.missing.sort()).toEqual(["/api/ladder", "/ladder", "/ladder.png"]);
  expect(half.text.errors).toEqual([expect.stringContaining("no paint")]);
  // One of each, from another address this time. They come before the button with no name.
  const single = await look('<button></button><img alt="" src="http://elsewhere.invalid/ladder.png"><script>throw new Error("no paint")</script>');
  expect(single.text.missing).toEqual([expect.stringContaining("elsewhere.invalid")]);
  expect(single.phone).toMatchObject({ loading: { missing: 1, errors: 1 }, controls: { unnamed: 1 }, floor: { "button-name": 1 } });
  expect(single.report).toContain("## Look at\n\n- phone 1 request this copy could not answer (the page may be unfinished)\n" +
    "- desktop 1 request this copy could not answer (the page may be unfinished)\n- phone 1 error while the page loaded (the page may be unfinished)\n\n");
});

test("J03: a page that moves by itself is measured where it stops, or not at all", async ({}, info) => {
  const dist = info.outputPath("build"), out = info.outputPath("result");
  fs.mkdirSync(dist, { recursive: true });
  const look = (...extra) => run(process.execPath, ["uat_journey.cjs", "look", dist, "--out", out, ...extra]);
  fs.writeFileSync(path.join(dist, "list.html"), "<h1>Three small words</h1>");
  fs.writeFileSync(path.join(dist, "index.html"), '<p>One</p><script>setTimeout(() => location.replace("/list.html"), 200)</script>');
  const once = await look();
  expect(once.status, once.stderr).toBe(0);
  expect(JSON.parse(fs.readFileSync(path.join(out, "summary.json"), "utf8")).sizes.phone).toMatchObject({ moved: true, words: { page: 3 } });
  expect(fs.readFileSync(path.join(out, "report.md"), "utf8")).toContain("The page moved to another address by itself.");
  fs.writeFileSync(path.join(dist, "index.html"), '<p>One</p><script>setTimeout(() => location.replace("/?" + Date.now()), 200)</script>');
  const forever = await look("--path", "index.html");
  expect(forever.status, forever.stderr).toBe(2);
  expect(forever.stderr).toContain("NOT MEASURED. The page was still moving to another address after 8 seconds.");
});

test("J03: clipped text and overlapping pictures use their visible boxes", async ({ page }) => {
  await page.setViewportSize({ width: 200, height: 200 });
  await page.setContent('<style>body {margin:0} canvas {position:absolute;top:0;left:0;width:100px;height:100px}</style>' +
    '<div style="overflow:hidden;height:20px;line-height:20px">Shown<br>Clipped</div><canvas></canvas><canvas></canvas>');
  const { facts } = (await measure(page, { look: true })).look;
  expect(facts.words).toEqual({ first: 1, page: 1, behind: 0 });
  expect(facts.pictures).toEqual({ count: 2, share: 0.25 });
  expect(facts.lines.longest).toBe("unknown");
  expect(facts.reasons.lines).toBeTruthy();
});
