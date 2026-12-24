// What each existing runner wrote, said again as answers: { id, verdict, sees, discovery, expected, observed, ... }.
// A reader adds nothing: it says what the tester saw, what it was told and what came out. Pure. A shape it does not
// know is an error (the caller keeps it as NOT VERIFIED), because a renamed field must not become a silent gap.
// The products own these files.
"use strict";

function known(ok, what) { if (!ok) throw new Error(`this ${what} has a shape the reader does not know`); }

// uat_journey.cjs, summary.json. Its walk is scripted: every step is found by cue words from the journey file.
function journey(s) {
  known(s && typeof s.verdict === "string" && s.verified_by === "oracle" && s.look_only && Array.isArray(s.unanswered) && s.keys, "journey summary");
  known(["scripted", "goal-only"].includes(s.newcomer), "journey discovery");
  const told = { sees: "player", discovery: s.newcomer, on: s.on, with: `journey ${s.journey}`, source: "the screen's words, held against the planted answer" };
  const wrote = s.look_only.reached_server;
  // A screen with gaps where the made-up server had no answer can hide what was planted, so its failure proves nothing.
  const old = s.verdict === "FAIL" && s.unanswered.length;
  return [
    { ...told, id: "reach", verdict: old ? "UNKNOWN" : s.verdict, expected: "the planted question and who asked it are on the screen it reached",
      ...(old && { reason: `it did not get there, but the made-up server is older than the app: it had no answer for ${s.unanswered.length} of its calls` }),
      observed: `${s.keys.tabs} Tab and ${s.keys.enters} Enter presses, ${(s.wall_ms / 1000).toFixed(1)} s` },
    { ...told, id: "look-only", source: "the made-up server's own log", sees: "oracle", verdict: wrote === 0 ? "PASS" : wrote > 0 ? "FAIL" : "UNKNOWN", expected: "no write reaches the app",
      observed: `${wrote} writes reached it, ${s.look_only.blocked} were stopped in the browser` },
  ];
}

// haunted-card-table/uat/replay.mjs, report.json: one row for each question, in the game's own names.
function replay(r) {
  known(r && r.report === 1 && r.contract === 1 && r.rows && r.tape && r.cfg, "replay report");
  const tape = `tape ${r.tape}, seed ${r.cfg.seed}`;
  // Rules and solvability are judged inside the engine; everything else by what the page shows.
  const inside = { legality: "the rules accept every action on the tape", solvability: "the tape reaches a win", dataIsolation: "only this replay's own game is saved" };
  const outside = { usability: "taps make every action, and the page shows what the rules say" };
  return Object.entries(r.rows).map(([id, row]) => {
    known(typeof row.verdict === "string", "replay report");
    return { id, on: row.on, verdict: row.verdict, sees: row.sees || (id in inside ? "oracle" : "player"), discovery: "scripted", with: tape,
      source: id in inside ? "the game's rules" : "taps in an emulated browser",
      expected: inside[id] || outside[id], observed: row.evidence, reason: row.reason };
  });
}

// Where each runner leaves its output, inside the folder it was given.
module.exports = { journey: { file: "summary.json", read: journey }, replay: { file: "report.json", read: replay } };
