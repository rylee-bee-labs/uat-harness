"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { run } = require("./helpers/run.cjs");
const { watchRequests, settle } = require("../lib/journey/look-probe.cjs");

test("grid keeps each cell, joins shared faults and resumes without opening the app", async t => {
  fs.mkdirSync("runs", { recursive: true });
  const dir = fs.mkdtempSync("runs/grid-");
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const app = dir + "/app", server = app + "/uat/serve.cjs";
  fs.cpSync("fixtures/tiny-app", app, { recursive: true });
  const read = file => fs.readFileSync(file, "utf8");
  async function grid(out, ...args) {
    const r = await run(process.execPath, ["uat_grid.cjs", app, "--run", dir + out, ...args]);
    assert.equal(r.status, 0, r.stderr);
    const summary = read(dir + out + "/summary.md");
    assert.ok(r.stdout.includes(summary.trim()));
    return summary;
  }
  // A browser that will not close properly must not keep the app's scratch folder from being cleared.
  fs.writeFileSync(dir + "/stuck.cjs", `const { chromium } = require("@playwright/test"), { launch } = chromium;
    chromium.launch = async () => Object.assign(await launch.call(chromium), { close: async function() { await Object.getPrototypeOf(this).close.call(this); throw Error("Will not close"); } });`);
  const child = require("node:child_process").spawn(process.execPath,
    ["-r", path.resolve(dir, "stuck.cjs"), "uat_grid.cjs", app, "--run", dir + "/stop", "--jobs", "1"]);
  const exit = require("node:events").once(child, "exit");
  const timeout = setTimeout(() => child.kill("SIGKILL"), 15000);
  while (!fs.existsSync(dir + "/stop/grid.jsonl") && child.exitCode === null && !child.signalCode)
    await new Promise(resolve => setTimeout(resolve, 20));
  child.kill("SIGTERM");
  const [code] = await exit;
  clearTimeout(timeout);
  assert.equal(code, 1);
  assert.match(read(dir + "/stop/summary.md"), /(9|10|11) not seen/);
  assert.ok(fs.readdirSync(dir + "/stop/private").every(f => f.endsWith(".png")));
  // Nor may it pass for a clean end. The report is still written.
  const stuck = await run(process.execPath, ["-r", path.resolve(dir, "stuck.cjs"), "uat_grid.cjs", app, "--run", dir + "/stuck", "--places", "Counter", "--sizes", "phone", "--looks", "light"]);
  assert.deepEqual([stuck.status, stuck.stderr.trim()], [1, "Will not close"]);
  assert.ok(fs.readdirSync(dir + "/stuck/private").every(f => f.endsWith(".png")));
  assert.ok(stuck.stdout.includes(read(dir + "/stuck/summary.md").trim()));
  const summary = await grid("/first");
  const file = dir + "/first/grid.jsonl", log = read(file);
  const rows = log.trim().split("\n").map(JSON.parse);
  assert.equal(rows.length, 12);
  assert.equal(new Set(rows.map(r => [r.place, r.look, r.size].join())).size, 12);
  for (const r of rows) {
    assert.equal(fs.readFileSync(dir + "/first/" + r.picture).toString("ascii", 1, 4), "PNG");
    if (r.place === "Broken") assert.match(r.reason, /500/);
    else assert.equal(r.status, 200);
  }
  assert.equal(rows.filter(r => r.layout).length, 3);
  assert.equal(rows.filter(r => r.axe).length, 2);
  assert.equal(rows.flatMap(r => r.leaks || []).length, 1);
  assert.equal(summary.match(/Look leak/g)?.length, 1);
  assert.equal(summary.match(/Target under 24 px/g)?.length, 1);
  assert.match(summary, /6 could not be opened/);
  assert.deepEqual(summary.match(/Cut text.*/g).map(l => l.split("|").at(-2).trim()), ["#short"]);
  assert.doesNotMatch(summary, /Covered text/);
  assert.deepEqual(fs.readdirSync(dir + "/first/sheets").sort(), ["Broken.png", "Counter.png"]);
  const source = read(server);
  // Simulate a stop during the last append. Complete lines must stay byte for byte.
  const split = log.lastIndexOf("\n", log.length - 2) + 1;
  fs.writeFileSync(file, log.slice(0, split + 10));
  assert.equal(await grid("/first"), summary);
  assert.ok(read(file).startsWith(log.slice(0, split)));
  assert.equal(read(file).trim().split("\n").length, 12);
  fs.unlinkSync(dir + "/first/" + rows[0].picture);
  assert.equal(await grid("/first"), summary);
  const resumed = read(file);
  assert.equal(resumed.trim().split("\n").length, 12);
  fs.writeFileSync(server, "process.exit(1)");
  assert.equal(await grid("/first"), summary);
  assert.equal(read(file), resumed);

  fs.writeFileSync(server, source.replace("background:white", "background:transparent")
    .replace("height:20px", "height:48px").replace("statusCode = 500", "statusCode = 200"));
  fs.writeFileSync(app + "/uat/places.json", JSON.stringify([
    { name: "Counter", path: "/" }, { name: "Copy", path: "/copy" },
    { name: "Alias", path: "/" }, { name: "Broken", path: "/broken" },
  ]));
  const clean = await grid("/clean", "--looks", "dark", "--sizes", "phone");
  assert.doesNotMatch(clean, /Look leak|Target under 24 px/);
  const twins = read(dir + "/clean/twins.md");
  assert.match(twins, /Address .*Counter, Alias/);
  assert.match(twins, /Picture .*Counter, Copy, Alias/);
  assert.match(clean, /0 could not be opened/);
  assert.doesNotMatch(twins, /Look /);

  // An app that ignores the look it is asked for: its looks are twins.
  // It is also too wide, has small words, and drops a tall picture in late.
  fs.writeFileSync(server, source.replace("localStorage.theme || ", "")
    .replace("<main>", '$&<div id="late"></div><p id="wide" style="font-size:11px;width:2000px">Small and wide</p>')
    .replace("<script>\n", "<script>setTimeout(() => { document.querySelector('#late').style.height = '500px'; }, 300);\n"));
  const wide = await grid("/one-look", "--places", "Counter", "--sizes", "phone");
  assert.match(read(dir + "/one-look/twins.md"), /Look \(Counter, phone\) dark, light/);
  for (const problem of ["Layout shift over 0.1", "Sideways overflow", "Text under 13 px"]) assert.ok(wide.includes("| " + problem + " |"), problem);
  const seen = read(dir + "/one-look/grid.jsonl").trim().split("\n").map(JSON.parse).find(r => r.layout);
  assert.deepEqual(seen.layout.under13, ["#wide"]);
  assert.ok(seen.layout.overflowPx > 1000 && seen.layout.overflowPx < 2000, "" + seen.layout.overflowPx);
  assert.ok(seen.layout.screens >= 1 && seen.layout.screens < 2, "" + seen.layout.screens);
  assert.ok(seen.cls > .1 && seen.fcpMs > 0 && seen.lcpMs >= seen.fcpMs && seen.bytes > 1000, JSON.stringify(seen));

  // A page that stands still while it waits for a slow answer is seen after the answer, not before.
  fs.writeFileSync(server, source.replace('  res.setHeader("Content-Type", "text/html");',
    '  if (req.url === "/slow") return setTimeout(() => res.end("Here at last"), 1500);\n$&')
    .replace("<script>\n", "<script>fetch('/slow').then(r => r.text()).then(t => { document.querySelector('h1').textContent = t; });\n"));
  await grid("/slow", "--places", "Counter", "--sizes", "phone", "--looks", "light");
  const slow = JSON.parse(read(dir + "/slow/grid.jsonl"));
  assert.ok(slow.settledMs > 1500);

  // The same page with its words there from the start, and streams, a ping and a sound that never end: the same picture, soon.
  fs.writeFileSync(server, source.replace('  res.setHeader("Content-Type", "text/html");',
    '  if (req.url === "/never") return;\n  if (req.url === "/stream") return res.writeHead(200, { "Content-Type": "text/event-stream" }).write(":\\n");\n$&')
    .replace("<h1>Counter</h1><p>", "<h1>Here at last</h1><p>")
    .replace("<script>\n", "<script>fetch('/stream'); onload = () => { new EventSource('/never'); navigator.sendBeacon('/never'); new Audio('/never').load(); };\n"));
  await grid("/stream", "--places", "Counter", "--sizes", "phone", "--looks", "light");
  const stream = JSON.parse(read(dir + "/stream/grid.jsonl"));
  assert.equal(stream.hash, slow.hash);
  assert.ok(stream.settledMs && stream.settledMs < 5000);
});

test("a page that stood still does not vouch for the page that replaced it", async t => {
  t.mock.timers.enable({ apis: ["Date"] });
  let looks = 0;
  const page = {
    waitForLoadState: async () => {},
    evaluate: async () => {
      if (!looks++) return true;
      t.mock.timers.tick(9000);
      throw Error("Execution context was destroyed");
    },
  };
  assert.equal(await settle(page, () => 1), null);
});

test("an answer that comes while the page is looked at gets a second look", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  let looks = 0;
  const read = { resourceType: () => "fetch" };
  const page = Object.assign(new (require("node:events"))(), {
    evaluate: async () => {
      t.mock.timers.tick(300);
      if (!looks++) page.emit("requestfinished", read);
      t.mock.timers.tick(200);
      return true;
    },
  });
  const pending = watchRequests(page);
  page.emit("request", read);
  assert.equal(await settle(page, pending), true);
  assert.equal(looks, 2);
  assert.equal(pending(), false);
});

test("late and unfinished answers leave diagnostic pictures, never grid measurements or twins", async t => {
  fs.mkdirSync("runs", { recursive: true });
  const dir = fs.mkdtempSync("runs/late-");
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const app = dir + "/app", out = dir + "/out", server = app + "/uat/serve.cjs";
  fs.cpSync("fixtures/tiny-app", app, { recursive: true });
  const read = file => fs.readFileSync(file, "utf8");
  fs.writeFileSync(app + "/uat/places.json", JSON.stringify([{ name: "Late", path: "/late" }, { name: "Stuck", path: "/stuck" }]));
  fs.writeFileSync(server, read(server).replace('  res.setHeader("Content-Type", "text/html");',
    '  if (req.url === "/wait/stuck") return;\n  if (req.url === "/wait/late") return setTimeout(() => res.end("Ready"), 9500);\n$&')
    .replace("<script>\n", "<script>fetch('/wait' + location.pathname).then(r => r.text()).then(t => document.querySelector('h1').textContent = t);\n"));
  const runGrid = await run(process.execPath, ["uat_grid.cjs", app, "--run", out, "--looks", "light", "--sizes", "phone"]);
  assert.equal(runGrid.status, 0, runGrid.stderr);
  const rows = read(out + "/grid.jsonl").trim().split("\n").map(JSON.parse);
  assert.equal(rows.length, 2);
  for (const r of rows) {
    assert.equal(r.status, 200);
    assert.equal(r.settledMs, null);
    assert.ok(fs.existsSync(out + "/" + r.picture));
    for (const key of ["layout", "axe", "leaks", "cls"]) assert.ok(!(key in r), key);
  }
  assert.match(read(out + "/summary.md"), /Not measured.*loading/);
  assert.doesNotMatch(read(out + "/twins.md"), /Picture/);
});

test("Look waits on first load and after a press, and refuses an unfinished page", async t => {
  const { look } = require("../lib/journey/look.cjs");
  const { chromium } = require("@playwright/test");
  const response = require("node:http").ServerResponse.prototype;
  const end = response.end;
  // Delay only these two reads from Look's own guarded fixture. Keep the identity and guard checks intact.
  t.mock.method(response, "end", function(...args) {
    if (this.req.url === "/wait.txt") return;
    if (this.req.url === "/slow.txt") return setTimeout(() => end.apply(this, args), 1200);
    return end.apply(this, args);
  });
  fs.mkdirSync("runs", { recursive: true });
  const dir = fs.mkdtempSync("runs/wait-"), dist = dir + "/dist", out = dir + "/out";
  t.after(() => fs.rmSync(dir, { recursive: true }));
  fs.mkdirSync(dist);
  fs.writeFileSync(dist + "/slow.txt", "Three new words");
  fs.writeFileSync(dist + "/wait.txt", "Hidden");
  const show = name => "fetch('/" + name + ".txt').then(r => r.text()).then(t => document.querySelector('p').textContent = t)";
  fs.writeFileSync(dist + "/index.html", "<p>Opening</p><button>Begin</button><script>" + show("slow") +
    ";document.querySelector('button').onclick = () => " + show("wait") + "</script>");
  fs.writeFileSync(dir + "/walk.json", JSON.stringify([{ see: "Three new words" }, { press: "Begin" }]));
  await look([dist, "--out", out, "--promise", dir + "/walk.json"], chromium);
  const sizes = JSON.parse(fs.readFileSync(out + "/summary.json", "utf8")).sizes;
  for (const s of Object.values(sizes)) {
    assert.equal(s.words.page, 4);
    assert.equal(s.promise.status, "NOT MEASURED");
    assert.equal(s.promise.step, 2);
    assert.match(s.reasons.promise, /settle/);
  }
  // Going back can fail to settle twice over: on what Escape starts (phone), or on the page before (desktop).
  fs.writeFileSync(dist + "/index.html", "<p>Here</p><a href='/next.html'>Next</a><script>" +
    "if (innerWidth > 1000 && performance.getEntriesByType('navigation')[0].type === 'back_forward') " + show("wait") + "</script>");
  fs.writeFileSync(dist + "/next.html", "<p>There</p><script>onkeydown = e => { if (innerWidth < 1000 && e.key === 'Escape') setInterval(() => document.querySelector('p').textContent = Date.now(), 20); }</script>");
  fs.writeFileSync(dir + "/walk.json", JSON.stringify([{ open: "Next" }, { back: true }]));
  await look([dist, "--out", dir + "/back", "--promise", dir + "/walk.json"], chromium);
  for (const s of Object.values(JSON.parse(fs.readFileSync(dir + "/back/summary.json", "utf8")).sizes)) {
    assert.deepEqual([s.promise.status, s.promise.step, s.promise.kind], ["NOT MEASURED", 2, "back"]);
    assert.match(s.reasons.promise, /settle/);
  }
  fs.writeFileSync(dist + "/index.html", "<p>Opening</p><script>" + show("wait") + "</script>");
  await assert.rejects(look([dist, "--out", dir + "/stuck"], chromium), /NOT MEASURED.*settle/);
  assert.equal(fs.existsSync(dir + "/stuck/summary.json"), false);
});
