// The evidence record held to its qualification cases (docs/research/opening-night-acceptance.md), then the command
// itself with made-up testers. No browser: each tester here is a line of node that leaves the file a runner would.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { checkRequest, settle } = require("../../lib/opening-night/record.cjs");
const { render } = require("../../lib/opening-night/receipt.cjs");
const readers = require("../../lib/opening-night/readers.cjs");

const ROOT = path.resolve(__dirname, "../..");
const TODAY = "a".repeat(64);
const command = ["node", "x.cjs", "{build}", "{out}"];
const REQUEST = {
  product: "Demo cards", offered: "one deal", fixture: "deal-1", budget_s: 5,
  runs: [{ id: "replay", reads: "replay", command }, { id: "tablet", reads: "replay", command }],
  questions: [
    { id: "rules", ask: "Do the rules hold?", row: "legality", run: "replay", answer: "legality" },
    { id: "touch", ask: "Can taps win it?", row: "usability", run: "replay", answer: "usability", sees: "player" },
    { id: "device", ask: "Does it work on a tablet?", row: "physical device", run: "tablet", answer: "device" },
  ],
};
const ok = (id, over) => ({ id, verdict: "PASS", sees: "player", discovery: "scripted", observed: `${id} seen`, ...over });
const piece = (run, answers, over) => ({ run, attempt: 1, build: TODAY, exit: 0, seconds: 1, ended: "finished", answers, evidence: `private/${run}-1`, ...over });
const both = [ok("legality", { sees: "oracle" }), ok("usability")];
const record = (...pieces) => settle(REQUEST, { build: { label: "today", sha256: TODAY, files: 3 }, driver: "test", environment: "test" }, pieces);
const row = (r, id) => r.rows.filter((x) => x.id === id);

test("a question nobody answered stays on the list, and the coverage says partial", () => {
  const r = record(piece("replay", both));
  assert.deepEqual(r.requested, ["rules", "touch", "device"]);
  assert.equal(row(r, "device")[0].verdict, "NOT RUN");
  assert.deepEqual([r.execution.coverage, r.unresolved], ["partial", ["device"]]);
});

test("an answer given twice counts once, and the one it replaced is missing", () => {
  const r = record(piece("replay", [both[0], both[0]]));
  assert.equal(r.rejected[0].answer, "legality");
  assert.equal(row(r, "touch")[0].verdict, "NOT RUN");
});

test("evidence from another build proves nothing about this one", () => {
  const [x] = row(record(piece("replay", both, { build: "b".repeat(64) })), "touch");
  assert.deepEqual([x.verdict, x.diagnostic], ["NOT VERIFIED", "PASS"]);
});

test("a tester that saw hidden cards answers no question about a player, and its result is kept as a hint", () => {
  const r = record(piece("replay", [both[0], ok("usability", { sees: "oracle" })]));
  assert.deepEqual([row(r, "touch")[0].verdict, row(r, "touch")[0].diagnostic], ["NOT VERIFIED", "PASS"]);
  assert.equal(row(r, "rules")[0].verdict, "PASS");
});

test("a later pass hides no earlier failure", () => {
  const r = record(piece("replay", [both[0], ok("usability", { verdict: "FAIL" })]), piece("replay", both, { attempt: 2 }));
  assert.deepEqual([r.inconsistent, r.conclusive], [["touch"], ["rules"]]);
  assert.match(render(REQUEST, r), /Can taps win it\? FAIL, then PASS/);
});

test("a healthy build raises no alarm, and nobody claims delight or a real device for it", () => {
  const r = record(piece("replay", both), piece("tablet", [ok("device")]));
  assert.deepEqual([r.conclusive, r.unresolved, r.noticed, r.rejected], [["rules", "touch"], ["device"], [], []]);
  assert.deepEqual([row(r, "device")[0].verdict, row(r, "device")[0].diagnostic], ["UNKNOWN", "PASS"]);
  const page = render(REQUEST, r);
  assert.match(page, /- Failed: none/);
  assert.match(page, /\| delight \| the owner's \|/);
  assert.match(page, /\| physical device \| UNKNOWN until a person checks it \|/);
});

test("a scripted walk is no answer to whether somebody finds the way, and lends it none of its numbers", () => {
  const find = { ...REQUEST.questions[1], discovery: "goal-only" };
  const [x] = settle({ ...REQUEST, questions: [find] }, { build: { sha256: TODAY } }, [piece("replay", both)]).rows;
  assert.deepEqual([x.verdict, x.observed], ["NOT RUN", undefined]);
});

test("a scripted walk that failed is still said when only an unaided one was asked for", () => {
  const find = { ...REQUEST.questions[1], discovery: "goal-only" };
  const failed = piece("replay", [ok("usability", { verdict: "FAIL" })]);
  const r = settle({ ...REQUEST, questions: [find] }, { build: { sha256: TODAY } }, [failed]);
  assert.deepEqual([r.rows[0].verdict, r.noticed.map((n) => n.answer)], ["NOT RUN", ["usability"]]);
});

test("the receipt gives every attempt's reason and observation, not only the first", () => {
  const touch = (over) => [both[0], ok("usability", over)];
  const page = render(REQUEST, record(piece("replay", [], { ended: "it was stopped after 5 s" }),
    piece("replay", touch({ verdict: "FAIL", reason: "the page differs", observed: "31 taps" }), { attempt: 2 }),
    piece("replay", touch({ observed: "40 taps" }), { attempt: 3 })));
  assert.match(page, /NOT RUN, then FAIL, then PASS \(it was stopped after 5 s, then the page differs\)/);
  assert.match(page, /31 taps, then 40 taps/);
});

test("a question the runner left out names no tester", () => {
  const [x] = row(record(piece("replay", [both[0], { ...ok("usability"), verdict: "NOT RUN", reason: "no guard" }])), "touch");
  assert.deepEqual([x.verdict, x.reason, x.sees], ["NOT RUN", "no guard", null]);
});

test("a failure nobody asked about is still said", () => {
  assert.equal(record(piece("replay", [...both, ok("saving", { verdict: "FAIL" })])).noticed[0].answer, "saving");
});

test("a failure nobody asked about is one failure, however often the run says it", () => {
  const saving = (verdict) => ok("saving", { verdict });
  for (const given of [["FAIL", "FAIL"], ["PASS", "FAIL"]]) {
    assert.deepEqual(record(piece("replay", [...both, ...given.map(saving)])).noticed.map((n) => n.answer), ["saving"], given.join(", then "));
  }
});

test("a request that could quietly drop or bend a question is refused", () => {
  const bad = (over) => () => checkRequest({ ...structuredClone(REQUEST), ...over });
  const question = (over) => bad({ questions: [{ ...REQUEST.questions[0], ...over }] });
  assert.throws(bad({ question: [] }), /unknown key/);
  assert.throws(bad({ budget_s: 0 }), /budget/);
  assert.throws(bad({ runs: [{ ...REQUEST.runs[0], command: ["node", "{out}"] }] }), /never names \{build\}/);
  assert.throws(bad({ questions: [REQUEST.questions[0], REQUEST.questions[0]] }), /twice/);
  assert.throws(question({ run: "nowhere" }), /does not have/);
  assert.throws(question({ answer: undefined }), /both a run and an answer/);
  assert.throws(question({ row: "delight" }), /no row/);
});

const walk = (over) => ({ journey: "demo", verdict: "PASS", verified_by: "oracle", newcomer: "scripted", wall_ms: 5000,
  keys: { tabs: 9, enters: 1 }, look_only: { blocked: 2, reached_server: 0 }, unanswered: [], ...over });

test("a walk that failed on a made-up server older than the app is unknown, not a fault of the app", () => {
  const reach = (over) => readers.journey.read(walk(over)).find((a) => a.id === "reach");
  assert.equal(reach({ verdict: "FAIL" }).verdict, "FAIL");
  assert.equal(reach({ verdict: "FAIL", unanswered: ["GET /api/new"] }).verdict, "UNKNOWN");
  assert.equal(reach({ unanswered: ["GET /api/new"] }).verdict, "PASS");
});

test("an output whose fields were renamed is refused", () => {
  assert.throws(() => readers.journey.read({ ...walk(), unanswered: undefined }), /does not know/);
  assert.throws(() => readers.replay.read({ report: 2 }), /does not know/);
});

test("in the made-up Project Home only the asker's own fields say the asker's name", () => {
  const { buildFixture, PLANTED } = require("../../journeys/project-home/fixture-data.cjs");
  const name = PLANTED.asker.split("-")[0]; // the walk accepts the first part too
  const left = JSON.stringify(buildFixture()).replaceAll(PLANTED.asker, "");
  assert.ok(!left.toLowerCase().includes(name), `other made-up text says "${name}", so finding it would prove nothing`);
});

// The command itself. `tester` is what the made-up tester does, with `build` and `out` in its hands.
function night(tester, over = {}, { location = "build", args = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uat-opening-night-"));
  const build = path.join(dir, location);
  fs.mkdirSync(build, { recursive: true });
  fs.writeFileSync(path.join(build, "index.html"), "<h1>Demo</h1>");
  fs.writeFileSync(path.join(dir, "tester.cjs"), `const fs = require("fs"), [build, out] = process.argv.slice(2);
const leave = (s) => fs.writeFileSync(out + "/summary.json", JSON.stringify(s)); const walk = ${JSON.stringify(walk())};
walk.build = require(${JSON.stringify(path.join(ROOT, "lib/opening-night/build.cjs"))}).buildSeen(build); ${tester}`);
  const request = { product: "Demo", offered: "a page", fixture: "demo", budget_s: 20,
    runs: [{ id: "glance", reads: "journey", command: ["node", "{build}/../tester.cjs", "{build}", "{out}"] }],
    questions: [{ id: "reach", ask: "Is it reached?", row: "usability", run: "glance", answer: "reach", sees: "player" }], ...over };
  fs.writeFileSync(path.join(dir, "request.json"), JSON.stringify(request));
  const out = path.join(dir, "out");
  const ran = spawnSync(process.execPath, [path.join(ROOT, "opening_night.cjs"), path.join(dir, "request.json"), "--build", build, "--label", "demo build", "--out", out, ...args], { encoding: "utf8" });
  const file = path.join(out, "record.json");
  const kept = fs.statSync(file, { throwIfNoEntry: false })?.isFile() ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
  const left = fs.readdirSync(dir, { recursive: true }).filter((f) => !/^(build|request|tester)/.test(f));
  const intact = fs.existsSync(path.join(build, "index.html"));
  fs.rmSync(dir, { recursive: true, force: true });
  return { intact, status: ran.status, said: ran.stdout + ran.stderr, reach: kept && kept.rows[0], left };
}

test("one command leaves a record and a receipt", () => {
  const n = night("leave(walk)");
  assert.equal(n.status, 0, n.said);
  assert.equal(n.reach.verdict, "PASS");
  assert.ok(n.left.includes(path.join("out", "receipt.md")));
});

test("a tester that changes the build has tested nothing", () => {
  assert.equal(night('fs.writeFileSync(build+"/index.html","other");leave(walk)').reach.verdict, "NOT VERIFIED");
});

test("a tester that takes a file of the build away costs one answer, not the record", () => {
  const n = night('leave(walk);fs.rmSync(build+"/index.html")', {}, { args: ["--attempts", "2"] });
  assert.equal(n.status, 0, n.said);
  assert.deepEqual([n.reach.verdict, n.reach.reason], ["NOT VERIFIED", "the build files changed during the attempt"]);
});

test("a tester ended from outside did not finish, whatever it left", () => {
  const { reach } = night('leave(walk);process.kill(process.pid, "SIGKILL")');
  assert.deepEqual([reach.verdict, reach.reason], ["NOT RUN", "it was ended by SIGKILL"]);
});

test("half an output is not an answer, and no output is not a pass", () => {
  assert.equal(night('fs.writeFileSync(out+"/summary.json","{")').reach.verdict, "NOT VERIFIED");
  assert.equal(night("").reach.verdict, "NOT RUN");
});

test("a tester past its time is stopped, and what it left does not count", () => {
  const { reach } = night("leave(walk);setInterval(()=>{},1000)", { budget_s: 1 });
  assert.deepEqual([reach.verdict, reach.reason], ["NOT RUN", "it was stopped after 1 s"]);
});

test("when the record would tell something private, nothing at all is left behind", () => {
  const address = [192, 168, 1, 20].join(".");
  assert.ok(!fs.readFileSync(__filename, "utf8").includes(address));
  const n = night(`fs.writeFileSync(out+"/screen.txt","half a screen");leave({...walk,journey:"seen at ${address}"})`);
  assert.equal(n.status, 1);
  assert.match(n.said, /nothing was published/);
  assert.deepEqual(n.left, ["out"], "an empty folder and no more");
});

test("a request it cannot use is refused before anything starts", () => {
  const n = night("leave(walk)", { questions: [] });
  assert.equal(n.status, 2);
  assert.deepEqual(n.left, []);
});

test("missing or unfamiliar discovery never becomes goal-only", () => {
  for (const newcomer of [undefined, "hinted"]) {
    assert.throws(() => readers.journey.read(walk({ newcomer })), /does not know/);
  }
  assert.equal(readers.journey.read(walk({ newcomer: "goal-only" }))[0].discovery, "goal-only");
});

test("only the observed input and device can settle a combination", () => {
  const request = require("../../journeys/project-home/quick-glance.request.json");
  const keyboard = request.questions[0].on;
  const check = (on, requested) => settle({ ...request, questions: [{ ...request.questions[0], on: requested }] },
    { build: { sha256: TODAY } }, [piece("glance", readers.journey.read(walk({ on })))]).rows[0];
  const mismatch = check(keyboard, "touch, phone");
  assert.deepEqual([mismatch.verdict, mismatch.on], ["NOT VERIFIED", keyboard]);
  assert.equal(check(undefined, keyboard).verdict, "NOT VERIFIED");
  assert.equal(check(keyboard, keyboard).verdict, "PASS");
});

test("unbound and stale summaries cannot settle an unchanged build", () => {
  for (const build of [undefined, { sha256: TODAY }]) {
    assert.equal(night(`leave({...walk, build: ${JSON.stringify(build)}})`).reach.verdict, "NOT VERIFIED");
  }
});

test("a different build cannot add an unsolicited failure to the receipt", () => {
  const r = record(piece("replay", [ok("saving", { verdict: "FAIL" })], { build: "other" }));
  assert.deepEqual([r.noticed, r.rejected[0].answer], [[], "saving"]);
  assert.match(render(REQUEST, r), /- Failed: none/);
  assert.match(render(REQUEST, r), /Not counted: replay, saving: .* not on this build/);
});

test("promotion and staging cannot remove a nested build", () => {
  for (const name of ["private", ".staging", "record.json", "receipt.md"]) {
    const n = night("", {}, { location: path.join("out", name, "build") });
    assert.deepEqual([n.status, n.intact], [2, true], name);
  }
});

test("attempts must be a whole count", () => {
  for (const count of ["1.5", ""]) {
    const n = night("", {}, { args: ["--attempts", count] });
    assert.equal(n.status, 2);
    assert.deepEqual(n.left, []);
  }
});

for (const interrupt of [false, true]) {
  test(`${interrupt ? "interruption" : "timeout"} stops a stubborn descendant before returning`, async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "night-child-"));
    const marker = path.join(dir, "heartbeat");
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const descendant = `
      const fs = require("fs"), marker = ${JSON.stringify(marker)};
      process.on("SIGTERM", () => {});
      fs.writeFileSync(marker, String(process.pid));
      setInterval(() => fs.appendFileSync(marker, "."), 25);
      setTimeout(() => process.exit(), 10000);
      ${interrupt ? 'process.kill(Number(process.argv[1]), "SIGINT");' : ""}
    `;
    const n = night(`
      require("child_process").spawn(process.execPath, ["-e", ${JSON.stringify(descendant)}, String(process.ppid)], { stdio: "ignore" });
      setInterval(() => {}, 1000);
    `, { budget_s: interrupt ? 5 : 1 });
    const pulse = fs.readFileSync(marker, "utf8");
    assert.equal(n.status, interrupt ? 130 : 0, n.said);
    if (interrupt) assert.deepEqual(n.left, ["out"]);
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(fs.readFileSync(marker, "utf8"), pulse);
  });
}

test("changed files during an attempt keep the diagnostic and explain the hold", () => {
  const [x] = row(record(piece("replay", both, { build: "changed during the attempt" })), "touch");
  assert.deepEqual([x.verdict, x.diagnostic], ["NOT VERIFIED", "PASS"]);
  assert.match(x.reason, /build files changed during the attempt/);
});
