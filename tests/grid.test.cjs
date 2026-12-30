"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { run } = require("./helpers/run.cjs");
const { settle } = require("../lib/journey/look-probe.cjs");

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
  const child = require("node:child_process").spawn(process.execPath,
    ["uat_grid.cjs", app, "--run", dir + "/stop", "--jobs", "1"]);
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
  fs.writeFileSync(server, source.replace("localStorage.theme || ", ""));
  await grid("/one-look", "--places", "Counter", "--sizes", "phone");
  assert.match(read(dir + "/one-look/twins.md"), /Look \(Counter, phone\) dark, light/);

  // A page that stands still while it waits for a slow answer is seen after the answer, not before.
  fs.writeFileSync(server, source.replace('  res.setHeader("Content-Type", "text/html");',
    '  if (req.url === "/slow") return setTimeout(() => res.end("Here at last"), 1500);\n$&')
    .replace("<script>\n", "<script>fetch('/slow').then(r => r.text()).then(t => { document.querySelector('h1').textContent = t; });\n"));
  await grid("/slow", "--places", "Counter", "--sizes", "phone", "--looks", "light");
  const slow = JSON.parse(read(dir + "/slow/grid.jsonl"));
  assert.ok(slow.settledMs > 1500);

  // The same page with its words there from the start, and a stream that never ends: the same picture, soon.
  fs.writeFileSync(server, source.replace('  res.setHeader("Content-Type", "text/html");',
    '  if (req.url === "/stream") return res.writeHead(200, { "Content-Type": "text/event-stream" }).write(":\\n");\n$&')
    .replace("<h1>Counter</h1><p>", "<h1>Here at last</h1><p>").replace("<script>\n", "<script>fetch('/stream');\n"));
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
