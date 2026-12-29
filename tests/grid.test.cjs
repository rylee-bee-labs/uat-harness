"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { run } = require("./helpers/run.cjs");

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
  assert.deepEqual(fs.readdirSync(dir + "/first/sheets").sort(), ["Broken.png", "Counter.png"]);
  const source = read(server);
  fs.writeFileSync(server, "process.exit(1)");
  assert.equal(await grid("/first"), summary);
  assert.equal(read(file), log);

  fs.writeFileSync(server, source.replace("background:white", "background:transparent")
    .replace("height:20px", "height:48px").replace("statusCode = 500", "statusCode = 200"));
  const clean = await grid("/clean", "--looks", "dark", "--sizes", "phone");
  assert.doesNotMatch(clean, /Look leak|Target under 24 px/);
  assert.match(clean, /0 could not be opened/);
});
