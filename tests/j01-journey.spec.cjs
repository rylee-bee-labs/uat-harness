// J01: journey mode, Phase 1. A scripted newcomer walks a demo product; the harness checks, against the seed data,
// whether it got there, and proves the look-only guarantee: nothing but reads leaves the browser, the newcomer
// refuses to press a control that writes, and a run with no built app is NOT RUN, never a pass.
"use strict";

const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { installCdpRequestPolicy } = require("../lib/netpolicy.cjs");
const { decideFixtureRequest } = require("../lib/policy.cjs");
const { startFixtureServer } = require("../lib/journey/fixture-server.cjs");
const { makeDemo } = require("./helpers/demo-journey.cjs");
const { run } = require("./helpers/run.cjs");
const readers = require("../lib/opening-night/readers.cjs");

const CLI = path.resolve(__dirname, "..", "uat_journey.cjs");

function walkFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkFiles(p)); else out.push(p);
  }
  return out;
}

async function journey(opts) {
  const demo = makeDemo(opts);
  const out = path.join(demo.root, "out");
  const res = await run(process.execPath, [CLI, demo.journey, "--dist", demo.dist, "--out", out], { timeout: 120000 });
  return { demo, out, res };
}

test("J01: the newcomer gets there, the harness verifies by oracle, nothing is written", async () => {
  const { demo, out, res } = await journey({ asker: true });
  try {
    expect(res.status, res.stderr).toBe(0);
    const summary = JSON.parse(fs.readFileSync(path.join(out, "summary.json"), "utf8"));
    expect(summary.verdict).toBe("PASS");
    expect(summary.verified_by).toBe("oracle");
    expect(summary.look_only.reached_server).toBe(0);
    expect([summary.on, summary.build.files > 0]).toEqual(["keyboard, 1280 by 800", true]);
    expect(summary.unanswered).toEqual([]);                        // the made-up server knew every call
    expect(summary.look_only.blocked).toBeGreaterThan(0);          // the page's own POST on load was stopped in the browser
    // Opening Night reads this same file. A renamed field must turn red here, not show up later as NOT VERIFIED.
    const answers = readers.journey.read(summary);
    expect(answers.map((a) => [a.id, a.verdict, a.on])).toEqual([["reach", "PASS", summary.on], ["look-only", "PASS", summary.on]]);
    expect(JSON.stringify(answers)).not.toMatch(/undefined|NaN/);
    expect(summary.build.sha256).toMatch(/^[0-9a-f]{64}$/);        // and it only counts an answer given on this exact build
    const report = fs.readFileSync(path.join(out, "report.md"), "utf8");
    expect(report).toMatch(/Got there\? PASS/);
    expect(report).toMatch(/chose not to press: "Approve now"/);   // the writing button was seen and refused
    expect(report).toMatch(/Guard self-test, before the walk: a test write/);
  } finally { demo.cleanup(); }
});

test("J01: found the thing but not who is waiting is FAIL, and the cold spot says so", async () => {
  const { demo, out, res } = await journey({ asker: false });
  try {
    expect(res.status, res.stderr).toBe(0);
    const summary = JSON.parse(fs.readFileSync(path.join(out, "summary.json"), "utf8"));
    expect(summary.verdict).toBe("FAIL");
    expect(summary.cold.map((c) => c.id)).toContain("who-not-shown");
  } finally { demo.cleanup(); }
});

test("J01: a newcomer who reached the wrong screen is FAIL (the oracle, not the newcomer, decides)", async () => {
  const { demo, out, res } = await journey({ question: "Something else entirely?" });
  try {
    expect(res.status, res.stderr).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(out, "summary.json"), "utf8")).verdict).toBe("FAIL");
  } finally { demo.cleanup(); }
});

test("J01: what the page tries during the guard's self-test stays on the record", async () => {
  // Each fetch, the self-test's two included, also sends two writes of the page's own, one under a name like the test's.
  const extra = `<script>var send = fetch; window.fetch = function () { ["/api/own", "/other/uat-guard-canary"].forEach(function (u) { send(u, { method: "POST" }).catch(function () {}); }); return send.apply(this, arguments); };</script>`;
  const { demo, out, res } = await journey({ extra });
  try {
    expect(res.status, res.stderr).toBe(0);
    const { blocked } = JSON.parse(fs.readFileSync(path.join(out, "private", "evidence.json"), "utf8")).lookOnly;
    for (const own of ["/api/own", "/other/uat-guard-canary"]) {
      expect(blocked.filter((b) => b.path.endsWith(own)), own).toHaveLength(8);   // four page loads and two self-tests of two
    }
    expect(blocked.filter((b) => b.path.includes("canary-"))).toEqual([]);        // the self-test's own
  } finally { demo.cleanup(); }
});

test("J01: a phone line that ends a quarter of a pixel below the screen is not called on it", async () => {
  const extra = `<meta name="viewport" content="width=device-width"><style>@media (max-width: 400px) { main a { position: absolute; top: 800.25px; height: 44px; } }</style>`;
  const { demo, out, res } = await journey({ extra });
  try {
    expect(res.status, res.stderr).toBe(0);
    expect(fs.readFileSync(path.join(out, "report.md"), "utf8")).toContain("It starts 800.25 px down and is 44 px tall; the screen is 844 px tall.");
  } finally { demo.cleanup(); }
});

test("J01: no built app is NOT RUN (exit 2), with the way forward, and nothing is written", async () => {
  const { demo, out, res } = await journey({ build: false });
  try {
    expect(res.status).toBe(2);
    expect(res.stderr).toMatch(/NOT RUN \(no built app\)/);
    expect(res.stderr).toMatch(/-> next:/);
    expect(fs.existsSync(path.join(out, "report.md"))).toBe(false);
  } finally { demo.cleanup(); }
});

test("J01: output has no image outside private/, no staging left behind, and no real port or machine path", async () => {
  const { demo, out, res } = await journey({ asker: true });
  try {
    expect(res.status, res.stderr).toBe(0);
    const files = walkFiles(out).map((f) => path.relative(out, f));
    expect(files.filter((f) => f.endsWith(".png") && !f.startsWith("private" + path.sep))).toEqual([]);
    expect(files.some((f) => f.split(path.sep).includes(".staging"))).toBe(false);
    expect(files).toEqual(expect.arrayContaining(["report.md", "summary.json", path.join("private", "evidence.json")]));
    const shareable = fs.readFileSync(path.join(out, "report.md"), "utf8") + fs.readFileSync(path.join(out, "summary.json"), "utf8");
    expect(shareable).not.toMatch(/127\.0\.0\.1:\d{2,5}/);
    expect(shareable).not.toContain(demo.root);
  } finally { demo.cleanup(); }
});

test("J01: the fixture guard stops a write, an off-origin read and an off-origin popup; nothing reaches the server", async ({ browser }) => {
  const demo = makeDemo();
  const server = await startFixtureServer({ distDir: demo.dist, routes: {}, fixtureId: "demo-home" });
  const blocked = [];
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const policy = await installCdpRequestPolicy(ctx, {
    onBlock: (b) => blocked.push(b),
    decide: ({ url, method }) => decideFixtureRequest({ url, method, fixtureOrigin: server.origin }),
  });
  try {
    const page = await ctx.newPage();
    await policy.attachPage(page);
    await page.goto(`${server.origin}/`, { waitUntil: "domcontentloaded" });
    const out = await page.evaluate(async () => {
      const r = {};
      try { await fetch("/api/anything", { method: "DELETE" }); r.del = "sent"; } catch (_) { r.del = "blocked"; }
      try { await fetch("http://127.0.0.1:9/x"); r.off = "sent"; } catch (_) { r.off = "blocked"; }
      return r;
    });
    expect(out).toEqual({ del: "blocked", off: "blocked" });
    expect(blocked.map((b) => b.reason)).toEqual(expect.arrayContaining([expect.stringMatching(/look-only: DELETE/), expect.stringMatching(/off-origin/)]));
    expect(server.mutations()).toEqual([]);
    // an off-origin navigation is refused too (a link or popup can never leave the fixture)
    const popup = await ctx.newPage();
    await policy.attachPage(popup);
    await popup.goto("http://127.0.0.1:9/away").catch(() => {});
    expect(blocked.some((b) => b.kind === "http" && /off-origin/.test(b.reason) && /\/away$/.test(b.path))).toBe(true);
  } finally {
    await ctx.close();
    await server.stop();
    demo.cleanup();
  }
});

test("J01: measure actual reduced motion and distinguish unavailable animation inspection", async ({ page }) => {
  const { measure } = require("../lib/journey/probes.cjs");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setContent("<button>Sample</button>");
  const still = await measure(page);
  expect(still.reducedMotion).toBe(true);
  expect(still.runningInfiniteAnimations).toEqual([]);
  await page.evaluate(() => {
    document.querySelector("button").animate([{ opacity: 1 }, { opacity: 0.8 }], { duration: 1000, iterations: Infinity });
  });
  expect((await measure(page)).runningInfiniteAnimations).toHaveLength(1);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => { document.getAnimations = undefined; });
  const missing = await measure(page);
  expect(missing.reducedMotion).toBe(false);
  expect(missing.runningInfiniteAnimations).toBeNull();
});

test("J01: a control just under 44 px is not shown as 44, and a plain section inside a named one keeps its name", async ({ page }) => {
  const { measure, focusDescriptor } = require("../lib/journey/probes.cjs");
  await page.setContent(`<section aria-label="Waiting on you"><section><header>
    <button style="box-sizing:border-box;width:80px;height:43.6px">Open</button></header></section></section>`);
  expect((await measure(page)).smallTargets).toEqual([{ name: "Open", w: 80, h: 43 }]);
  await page.keyboard.press("Tab");
  expect((await focusDescriptor(page)).region).toBe("Waiting on you");
});
