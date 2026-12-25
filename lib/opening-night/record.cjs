// One evidence record for a frozen list of questions (docs/research/opening-night-acceptance.md). Pure: no browser,
// no disk, no clock. It never turns a missing answer into a verdict, and it never lends one question's pass to another:
//   * a question nobody answered stays on the list as NOT RUN;
//   * evidence from another build, or from a tester that saw more than the question allows, is NOT VERIFIED;
//   * a later pass is added beside an earlier failure, and the question is then "inconsistent", never "passed".
"use strict";

const SCHEMA = "opening-night/1";
const VERDICTS = ["PASS", "FAIL", "UNKNOWN", "NOT RUN", "NOT VERIFIED"];
// The offer receipt's rows (docs/offer-receipt.md). Craft and delight are never a command's to answer.
const ROWS = ["legality", "solvability", "usability", "accessibility", "performance", "save and reload", "physical device", "data truth"];
const SEES = ["player", "oracle"];
// How the tester came to its moves: told each step, given only the goal, or a person doing it.
const DISCOVERY = ["scripted", "goal-only", "human"];

function refuse(why) { throw new Error(`the request ${why}`); }

// The request as it will be held to, or an error in plain words. Anything it does not know is an error too:
// a misspelled key must not quietly drop a question.
function checkRequest(r) {
  const only = (o, keys, where) => Object.keys(o).forEach((k) => keys.includes(k) || refuse(`has an unknown key in ${where}: ${k}`));
  only(r, ["product", "offered", "files", "fixture", "budget_s", "runs", "questions"], "its top level");
  for (const k of ["product", "offered", "fixture"]) if (typeof r[k] !== "string" || !r[k]) refuse(`needs "${k}"`);
  if (r.files && !(Array.isArray(r.files) && r.files.length)) refuse("must list the build's files, or leave them out to count all");
  if (!(r.budget_s > 0)) refuse("needs a time budget, budget_s");
  const seen = new Set();
  const fresh = (id, what) => {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id || "")) refuse(`has a ${what} without a plain id`);
    if (seen.has(`${what} ${id}`)) refuse(`names the ${what} "${id}" twice`);
    seen.add(`${what} ${id}`);
  };
  if (!Array.isArray(r.runs) || !r.runs.length) refuse("names no runs");
  for (const run of r.runs) {
    only(run, ["id", "reads", "command"], `run ${run.id}`);
    fresh(run.id, "run");
    if (!Array.isArray(run.command) || !run.command.length) refuse(`gives run "${run.id}" no command`);
    // Without these two the command could test another build, or publish before the record is checked.
    for (const need of ["{build}", "{out}"]) if (!run.command.some((a) => a.includes(need))) refuse(`has a command that never names ${need} (run "${run.id}")`);
  }
  if (!Array.isArray(r.questions) || !r.questions.length) refuse("asks no questions");
  for (const q of r.questions) {
    only(q, ["id", "ask", "row", "run", "answer", "sees", "discovery", "on"], `question ${q.id}`);
    fresh(q.id, "question");
    if (!q.ask) refuse(`has a question without words ("${q.id}")`);
    if (!ROWS.includes(q.row)) refuse(`puts "${q.id}" in no row of the receipt; the rows are ${ROWS.join(", ")}`);
    if (!q.run !== !q.answer) refuse(`must give "${q.id}" both a run and an answer, or neither (nobody can answer it yet)`);
    if (q.run && !seen.has(`run ${q.run}`)) refuse(`sends "${q.id}" to a run it does not have: ${q.run}`);
    if ("on" in q && !(typeof q.on === "string" && q.on.trim())) refuse(`needs an input and device for "${q.id}"`);
    if (q.sees && !SEES.includes(q.sees)) refuse(`lets "${q.id}" see something unknown: ${q.sees}`);
    if (q.discovery && !DISCOVERY.includes(q.discovery)) refuse(`asks "${q.id}" in an unknown way: ${q.discovery}`);
  }
  return r;
}

// Why this answer cannot count for this question, or null. `a` is what a reader says the tester did.
function cannotCount(q, a) {
  if (q.sees === "player" && a.sees !== "player") return ["NOT VERIFIED", "the tester saw more than a player does"];
  // A walk that was told where to go says nothing about finding the way, whatever it reached.
  if (q.discovery && q.discovery !== "scripted" && a.discovery !== q.discovery) return ["NOT RUN", "the tester was told each step, so nobody has tried to find it unaided"];
  return null;
}

// One row for one question and one attempt of its run.
function answer(q, build, piece) {
  const base = { id: q.id, attempt: piece.attempt, run: q.run, sees: null, discovery: null };
  const none = (verdict, reason) => ({ ...base, verdict, reason });
  if (piece.ended !== "finished") return none("NOT RUN", piece.ended);
  if (piece.unreadable) return none("NOT VERIFIED", piece.unreadable);
  const given = piece.answers.filter((a) => a.id === q.answer);
  if (!given.length) return none("NOT RUN", `the run gave no answer called "${q.answer}"`);
  const a = given[0];
  if (a.verdict === "NOT RUN") return none("NOT RUN", a.reason || "the run says it did not try this"); // so no tester is named for it
  const row = { ...base, sees: a.sees, discovery: a.discovery, verdict: a.verdict };
  for (const k of ["on", "reason", "expected", "observed", "with", "source"]) if (a[k]) row[k] = a[k];
  row.evidence = piece.evidence;
  const held = (verdict, reason) => ({ ...row, verdict, reason, diagnostic: a.verdict }); // kept, but it proves nothing here
  if (!piece.build) return held("NOT VERIFIED", "the tester did not identify the build");
  if (piece.build === "changed during the attempt") return held("NOT VERIFIED", "the build files changed during the attempt");
  if (piece.build !== build) return held("NOT VERIFIED", "this evidence is from another build");
  if (!VERDICTS.includes(a.verdict)) return held("NOT VERIFIED", "the run gave a verdict nobody knows");
  const no = cannotCount(q, a);
  if (!no && q.row === "physical device") return held("UNKNOWN", "only a person with the device in hand can settle this");
  if (!no && q.on && q.on !== a.on) return held("NOT VERIFIED", `the tester did not confirm ${q.on}`);
  if (!no) return row;
  // Nobody tried this question, so the row carries nothing of the walk that answered another one.
  return no[0] === "NOT RUN" ? none(...no) : held(...no);
}

// The record. `pieces` holds one entry for each attempt of each run:
//   { run, attempt, build, exit, seconds, ended: "finished" or why not, unreadable: why its output says nothing,
//     answers: [...], evidence }
function settle(request, { build, driver, environment }, pieces) {
  checkRequest(request);
  const rejected = [];
  const kept = new Map();
  for (const p of pieces) {
    const key = `${p.run} ${p.attempt}`;
    if (!request.runs.some((r) => r.id === p.run)) rejected.push({ run: p.run, why: "nobody asked for this run" });
    else if (kept.has(key)) rejected.push({ run: p.run, attempt: p.attempt, why: "this attempt was already given" });
    else kept.set(key, p);
  }
  const noticed = [];
  for (const p of kept.values()) {
    const ids = p.answers.map((a) => a.id);
    for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) rejected.push({ run: p.run, attempt: p.attempt, answer: id, why: "answered twice; the first is kept" });
    const failed = new Set(); // an answer given twice is one failure; a FAIL after a PASS still counts
    for (const a of p.answers) {
      // A question meant for an unaided tester did not ask this one, and its row says nothing of the failure.
      const asked = request.questions.some((q) => q.run === p.run && q.answer === a.id && cannotCount(q, a)?.[0] !== "NOT RUN");
      if (a.verdict !== "FAIL" || failed.has(a.id) || asked) continue;
      failed.add(a.id);
      if (p.build !== build.sha256) rejected.push({ run: p.run, attempt: p.attempt, answer: a.id, why: "nobody asked, and it failed, but not on this build" });
      else noticed.push({ run: p.run, attempt: p.attempt, answer: a.id, verdict: a.verdict, reason: a.reason || a.observed || "" });
    }
  }
  const rows = [];
  const conclusive = [];
  const unresolved = [];
  const inconsistent = [];
  for (const q of request.questions) {
    const mine = [...kept.values()].filter((p) => p.run === q.run).map((p) => answer(q, build.sha256, p));
    if (!mine.length) mine.push({ id: q.id, attempt: 1, run: q.run || null, sees: null, discovery: null, verdict: "NOT RUN", reason: q.run ? "its run never started" : "no tester here can answer it yet" });
    rows.push(...mine);
    const said = new Set(mine.map((r) => r.verdict));
    if (said.has("PASS") && said.has("FAIL")) inconsistent.push(q.id);
    // Conclusive only when every attempt gave the same PASS or FAIL.
    (said.size === 1 && (said.has("PASS") || said.has("FAIL")) ? conclusive : unresolved).push(q.id);
  }
  return {
    schema: SCHEMA, product: request.product, offered: request.offered,
    build: { label: build.label, sha256: build.sha256, files: build.files },
    fixture: request.fixture, driver, environment, budget_s: request.budget_s,
    effects: "none: made-up data on this machine, reads only",
    requested: request.questions.map((q) => q.id),
    execution: {
      coverage: rows.every((r) => ["PASS", "FAIL", "UNKNOWN"].includes(r.verdict)) ? "complete" : "partial",
      runs: [...kept.values()].map(({ run, attempt, exit, seconds, ended, evidence }) => ({ run, attempt, exit, seconds, ended, evidence })),
    },
    rows, conclusive, unresolved, inconsistent, rejected, noticed,
  };
}

module.exports = { SCHEMA, VERDICTS, ROWS, checkRequest, settle };
