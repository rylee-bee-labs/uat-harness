"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { setTimeout: sleep } = require("node:timers/promises");
const { run } = require("./helpers/run.cjs");

// Adds one, tries a verb that does not exist, then answers. Gives up when asked to go below zero.
const player = `
const fs = require("node:fs");
let goal, turns = 0;
require("node:readline").createInterface({ input: process.stdin }).on("line", line => {
  fs.appendFileSync(process.argv[2], line + "\\n");
  const turn = JSON.parse(line);
  goal ??= turn.goal;
  if (turn.picture) fs.accessSync(turn.picture);
  const moves = goal.includes("negative") ? [{ verb: "giveup", args: ["No way | down\\nfrom here"] }]
    : [{ verb: "see", marks: true }, { verb: "tap", args: [1] }, { verb: "fly" }, { verb: "tap", args: "1" }, { verb: "open" }, { verb: "--run" }, { verb: "done", args: ["It says 2."] }];
  console.log(JSON.stringify(turn.ended ? { hard: "nothing" } : moves[turns++]));
});`;

test("players try every walk without hearing of the check, and a finished try is kept", async t => {
  fs.mkdirSync("runs", { recursive: true });
  const dir = path.resolve(fs.mkdtempSync("runs/swarm-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const read = file => fs.readFileSync(path.join(dir, file), "utf8");
  const json = file => JSON.parse(read(file));
  fs.writeFileSync(dir + "/player.cjs", player);
  const swarm = (command, ...args) => run(process.execPath, ["uat_swarm.cjs", "fixtures/tiny-app", "--run", dir + "/all", "--player", command, "--name", "small", ...args]);
  const helper = `node ${dir}/player.cjs ${dir}/heard`;

  const first = await swarm(helper, "--tries", "2", "--minutes", "7");
  assert.equal(first.status, 0, first.stderr);
  for (const n of [1, 2]) {
    assert.equal(json(`all/G1/small-${n}/result.json`).minutes, 7);
    assert.equal(json(`all/G1/small-${n}/result.json`).verdict, "pass");
    assert.equal(json(`all/G2/small-${n}/result.json`).end, "giveup");
    assert.deepEqual(json(`all/G1/small-${n}/after.json`), { hard: "nothing" });
  }
  assert.equal(read("all/G1/small-1/moves.jsonl").match(/"refused":"Unknown verb/g).length, 4);
  assert.doesNotMatch(read("heard"), /oracle|stored count|You'll know/i);
  const report = read("all/swarm.md");
  assert.match(report, /\| G1 Add one \| small \| 2 of 2 \|/);
  assert.match(report, /\| G2 Go below zero \| small \| 0 of 2 \|/);
  assert.match(report, /No way \\\| down from here/);

  // Only the try without an ending is played again. A player that leaves is not a finding about the app.
  fs.unlinkSync(dir + "/all/G1/small-2/after.json");
  fs.mkdirSync(dir + "/all/G2/small-3", { recursive: true });
  fs.writeFileSync(dir + "/all/G2/small-3/notes.txt", "mine");
  const before = read("heard").length;
  assert.equal((await swarm(helper, "--tries", "2")).status, 0);
  assert.equal(read("heard").slice(before).match(/"goal"/g).length, 1);
  assert.match((await swarm(helper, "--tries", "3", "--walks", "^G2$")).stdout, /holds something else/);
  assert.equal(read("all/G2/small-3/notes.txt"), "mine");
  const gone = await swarm("true", "--tries", "3", "--walks", "^G1$");
  assert.equal(gone.status, 1);
  assert.match(gone.stdout, /stopped answering/);
  assert.match(read("all/swarm.md"), /\| G1 Add one \| small \| 2 of 2 \|/);
});

test("an answer in words goes to a reader with the app's record, and waits when there is none", async t => {
  fs.mkdirSync("runs", { recursive: true });
  const dir = path.resolve(fs.mkdtempSync("runs/swarm-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  fs.cpSync("fixtures/tiny-app", dir + "/app", { recursive: true });
  fs.writeFileSync(dir + "/app/uat/oracles/count", `#!/bin/sh\necho 'read: {"count": 2}'\n`);
  fs.writeFileSync(dir + "/player.cjs", player);
  fs.writeFileSync(dir + "/reader.cjs", `
const { goal, outcome, record, answer } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
console.log(JSON.stringify({ pass: !!goal && !!outcome && answer.includes(JSON.parse(record).count), why: "It says " + record }));`);
  const swarm = (...args) => run(process.execPath, ["uat_swarm.cjs", dir + "/app", "--run", dir + "/all", "--player", `node ${dir}/player.cjs ${dir}/heard`, "--name", "small", "--walks", "^G1$", "--tries", "1", ...args]);
  const result = () => JSON.parse(fs.readFileSync(dir + "/all/G1/small-1/result.json", "utf8"));

  let heard;
  const stubborn = "trap '' TERM; while :; do sleep 323; done";
  fs.writeFileSync(dir + "/long", " ".repeat(1e6) + '{"pass": true, "why": "At length"}');
  for (const reader of [[], ["--reader", "false"], ["--reader", "echo maybe"], ["--reader", `echo '{"pass": "yes"}'`], ["--reader", `cat ${dir}/long`], ["--patience", "1", "--reader", stubborn]]) {
    const { status, stderr } = await swarm(...reader);
    assert.equal(status, 0, stderr);
    heard ??= fs.readFileSync(dir + "/heard", "utf8");
    assert.equal(fs.readFileSync(dir + "/heard", "utf8"), heard);
    assert.equal(result().verdict, "unknown");
    assert.equal(result().reason, "Waiting for a reader");
  }
  assert.doesNotMatch((await run("ps", ["-eo", "args"])).stdout, /^sleep 323$/m);
  assert.doesNotMatch(heard, /"count"|record/);
  const waiting = fs.readFileSync(dir + "/all/G1/small-1/result.json");
  const refused = await swarm("--reader", `echo '{"pass": false, "why": "It says 3"}'`);
  assert.equal(refused.status, 0, refused.stderr);
  assert.deepEqual([result().verdict, result().verified_by, result().reason], ["fail", "reader", "It says 3"]);
  fs.writeFileSync(dir + "/all/G1/small-1/result.json", waiting);
  fs.chmodSync(dir + "/all/G1/small-1/result.json", 0o400);
  const passed = await swarm("--reader", `node ${dir}/reader.cjs`);
  assert.equal(passed.status, 0, passed.stderr);
  assert.deepEqual([result().verdict, result().verified_by, result().reason], ["pass", "reader", 'It says {"count": 2}']);
  assert.match(fs.readFileSync(dir + "/all/swarm.md", "utf8"), /\| G1 Add one \| small \| 1 of 1 \|/);
  // It is settled now, and the walk was played once.
  await swarm("--reader", `echo '{"pass": false, "why": "Changed my mind"}'`);
  assert.equal(result().verdict, "pass");
  assert.equal(fs.readFileSync(dir + "/heard", "utf8"), heard);
});

test("a player that hangs, will not leave, babbles or skips the look back ends its try, and nothing else", async t => {
  fs.mkdirSync("runs", { recursive: true });
  const dir = path.resolve(fs.mkdtempSync("runs/swarm-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const swarm = (command, ...args) => run(process.execPath, ["uat_swarm.cjs", "fixtures/tiny-app", "--run", dir, "--player", command, "--walks", "^G1$", "--tries", "1", ...args]);
  const [hangs, stays, babbles, leaves] = await Promise.all([
    swarm("sleep 321 & sleep 321", "--name", "hangs", "--patience", "1"),
    swarm("trap '' TERM; sleep 322", "--name", "stays", "--patience", "1"),
    swarm(`tee ${dir}/heard | while read -r _; do echo '{"verb": "fly"}'; done`, "--name", "babbles"),
    swarm(`read -r _; echo '{"verb": "done", "args": ["It says 2."]}'`, "--name", "leaves"),
  ]);
  for (const [name, end, why] of [["hangs", hangs, /stopped answering/], ["stays", stays, /stopped answering/], ["babbles", babbles, /refused six times in a row/], ["leaves", leaves, /before looking back/]]) {
    assert.equal(end.status, 1);
    assert.match(end.stdout, why);
    assert.equal(fs.existsSync(`${dir}/G1/${name}-1/after.json`), false);
    assert.equal(fs.existsSync(`${dir}/G1/${name}-1/result.json`), true);
    if (name !== "leaves") assert.match(fs.readFileSync(`${dir}/G1/${name}-1/result.json`, "utf8"), why);
  }
  assert.equal(fs.readFileSync(dir + "/heard", "utf8").trim().split("\n").length, 6);
  assert.doesNotMatch((await run("ps", ["-eo", "args"])).stdout, /^sleep 32[12]$/m);
  for (const wrong of [["--jobs", "0"], ["--tries", "1.5"], ["--patience", "soon"]]) assert.match((await swarm("true", "--name", "x", ...wrong)).stderr, /^Use node uat_swarm/);
});

test("a run stopped from the keyboard ends the walk it was in, even in the middle of a step", async t => {
  fs.mkdirSync("runs", { recursive: true });
  const dir = path.resolve(fs.mkdtempSync("runs/swarm-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const child = spawn(process.execPath, ["uat_swarm.cjs", "fixtures/tiny-app", "--run", dir, "--walks", "^G1$", "--tries", "1", "--minutes", "1", "--name", "small",
    "--player", `read -r _; echo '{"verb": "wait", "args": ["4"]}'; touch ${dir}/asked; sleep 324`], { detached: true, stdio: "ignore" });
  const exit = once(child, "exit");
  const late = setTimeout(() => process.kill(-child.pid, "SIGKILL"), 60000);
  t.after(() => clearTimeout(late));
  while (!fs.existsSync(dir + "/asked") && child.exitCode === null && !child.signalCode) await sleep(50);
  await sleep(1000);
  process.kill(-child.pid, "SIGINT");
  assert.deepEqual(await exit, [1, null]);
  assert.equal(JSON.parse(fs.readFileSync(dir + "/G1/small-1/result.json", "utf8")).end, "giveup");
  assert.equal(fs.existsSync(dir + "/G1/small-1/body.sock"), false);
  assert.doesNotMatch((await run("ps", ["-eo", "args"])).stdout, /^sleep 324$/m);
});

test("a walk that will not end is asked for a minute and a half, then named", async t => {
  fs.mkdirSync("runs", { recursive: true });
  const dir = path.resolve(fs.mkdtempSync("runs/swarm-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  // The walk is busy the first time and says nothing at all the second. The clock runs sixty times as fast.
  fs.writeFileSync(dir + "/fast.cjs", `
const child = require("node:child_process"), { execFile } = child, { now } = Date, begin = now();
let asked = 0;
Date.now = () => begin + (now() - begin) * 60;
child.execFile = (file, args, ...rest) => {
  if (!args.includes("giveup")) return execFile(file, args, ...rest);
  const done = rest.pop(), { timeout = 0, ...options } = rest[0] || {};
  require("node:fs").appendFileSync(${JSON.stringify(dir + "/asks")}, JSON.stringify([Date.now(), timeout]) + "\\n");
  return asked++ ? execFile("sleep", ["325"], { ...options, timeout: timeout / 60 }, done) : execFile("sh", ["-c", "echo Busy >&2; exit 1"], done);
};`);
  const swarm = await run(process.execPath, ["-r", dir + "/fast.cjs", "uat_swarm.cjs", "fixtures/tiny-app", "--run", dir + "/all", "--walks", "^G1$", "--tries", "1", "--minutes", "1", "--name", "small", "--player", "true"], { timeout: 30000 });
  await run(process.execPath, ["uat_body.cjs", "--run", dir + "/all/G1/small-1", "giveup", "The test is over."]);
  assert.equal(swarm.status, 1);
  assert.match(swarm.stderr, /^G1 small-1: the walk could not be ended\. Busy$/m);
  // Each asking gets what is left of the same ninety seconds.
  const [[first, whole], [second, left], ...more] = fs.readFileSync(dir + "/asks", "utf8").trim().split("\n").map(line => JSON.parse(line));
  assert.deepEqual(more, []);
  for (const [name, off] of [["whole", whole - 90000], ["left", second + left - first - 90000]]) assert.ok(Math.abs(off) < 3000, `${name} is ${off} ms off`);
  assert.doesNotMatch((await run("ps", ["-eo", "args"])).stdout, /^sleep 325$/m);
});

test("a silent giveup timeout leaves no space after the full stop", async t => {
  fs.mkdirSync("runs", { recursive: true });
  const dir = path.resolve(fs.mkdtempSync("runs/swarm-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  // Simulate an open walk whose first giveup takes the entire remaining budget.
  fs.writeFileSync(dir + "/silent.cjs", `
let now = 10000;
Date.now = () => now;
require("node:child_process").execFile = (file, args, options, done) => {
  if (args.includes("open")) return done(null, "start.png", "");
  if (!args.includes("giveup") || options.timeout !== 90000) throw Error("Unexpected request");
  now += options.timeout;
  done(new Error("Timeout"), "", "");
};`);
  const swarm = await run(process.execPath, ["-r", dir + "/silent.cjs", "uat_swarm.cjs", "fixtures/tiny-app", "--run", dir + "/all", "--walks", "^G1$", "--tries", "1", "--name", "small", "--player", "true"], { timeout: 5000 });
  assert.equal(swarm.status, 1);
  assert.equal(swarm.stderr, "G1 small-1: the walk could not be ended.\n");
});

test("the report gathers what players said per walk, in plain words and by count", async t => {
  fs.mkdirSync("runs", { recursive: true });
  const dir = path.resolve(fs.mkdtempSync("runs/swarm-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const read = file => fs.readFileSync(path.join(dir, file), "utf8");
  const answers = [
    { hard: "The Save button." },
    { hard: "the save  button…", wish: ["Undo"] },
    { hard: "None…" },
    { hard: 42, wish: { undo: true }, words: ["Sign in?", 5, "  ", "none"], looked_for: ["Sign in?", "sign in"] },
  ];
  fs.writeFileSync(dir + "/player.cjs", `
const fs = require("node:fs");
const answers = ${JSON.stringify(answers)};
const file = process.argv[2];
let n = fs.existsSync(file) ? Number(fs.readFileSync(file, "utf8")) : 0;
fs.writeFileSync(file, String(n + 1));
const answer = answers[n];
let turns = 0;
require("node:readline").createInterface({ input: process.stdin }).on("line", line => {
  const turn = JSON.parse(line);
  const moves = [{ verb: "see", marks: true }, { verb: "tap", args: [1] }, { verb: "fly" }, { verb: "tap", args: "1" }, { verb: "open" }, { verb: "--run" }, { verb: "done", args: ["It says 2."] }];
  console.log(JSON.stringify(turn.ended ? answer : moves[turns++]));
});`);
  const swarm = () => run(process.execPath, ["uat_swarm.cjs", "fixtures/tiny-app", "--run", dir + "/all", "--player", `node ${dir}/player.cjs ${dir}/count`, "--name", "small", "--walks", "^G1$", "--tries", "4", "--jobs", "1"]);
  const first = await swarm();
  assert.equal(first.status, 0, first.stderr);
  const report = read("all/swarm.md");
  assert.match(report, /## What they said\n\n\*\*G1 Add one\*\*\n\n- hard: The Save button\. \(2 tries\)\n- wish: Undo \(1 try\)\n- looked_for: Sign in\? \(1 try\)\n- words: Sign in\? \(1 try\)\n/);
  assert.doesNotMatch(report.split("## What they said")[1], /nothing|none|42|true|\(1 tries\)/i);

  // Half the tries took fewer steps than the middle and half took more.
  for (const [i, steps] of [20, 3, 6, 4].entries()) {
    const file = `${dir}/all/G1/small-${i + 1}/result.json`;
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), steps }));
  }

  // An after.json that is not an object is left out rather than breaking the page.
  fs.writeFileSync(dir + "/all/G1/small-4/after.json", '["Sign in?"]');
  const second = await swarm();
  assert.equal(second.status, 0, second.stderr);
  assert.match(read("all/swarm.md"), /- hard: The Save button\. \(2 tries\)/);
  assert.match(read("all/swarm.md"), /\| small \| 4 of 4 \| 5 \|/);
  assert.doesNotMatch(read("all/swarm.md"), /words: Sign in/);

  // Neither does one that was cut off halfway.
  fs.writeFileSync(dir + "/all/G1/small-4/after.json", '{"words": ["Sign');
  const third = await swarm();
  assert.equal(third.status, 0, third.stderr);
  assert.match(read("all/swarm.md"), /- hard: The Save button\. \(2 tries\)/);
});
