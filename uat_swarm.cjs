"use strict";
// Let players try an app's walks. A player is any program that can look at a picture and answer with one move.
// It gets one JSON object per line and answers with one per line. It never sees the outcome or the check.
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const { spawn, execFile } = require("node:child_process");
const { parseArgs } = require("node:util");
const { setTimeout: sleep } = require("node:timers/promises");
const { walks, character } = require("./lib/body/deck.cjs");

const usage = 'Use node uat_swarm.cjs APP --run DIR --player "COMMAND" --name NAME [--reader "COMMAND"] [--walks REGEX] [--tries 3] [--jobs 2] [--minutes 30] [--patience 600] [--look NAME] [--size NAME]';
const active = new Set();
let stopped = false;

// The player and everything it started.
function dismiss(child) {
  try { process.kill(-child.pid, "SIGKILL"); } catch { /* it already left */ }
}

// Start a player or a reader. One that can't start says nothing, like one that left.
function start(command) {
  const child = spawn(command, { shell: true, detached: true, stdio: ["pipe", "pipe", "inherit"] });
  child.on("error", () => {});
  child.stdin.on("error", () => {});
  active.add(child);
  return child;
}

function body(dir, args, timeout = 0) {
  return new Promise(resolve => execFile(process.execPath, [path.join(__dirname, "uat_body.cjs"), "--run", dir, ...args], { timeout, killSignal: "SIGKILL" },
    (error, out, err) => resolve({ failed: !!error, text: (error ? err : out).trim() })));
}

// A look ends with the picture, what changed, the timing, the steps left and any list that is open.
function view({ failed, text }) {
  if (failed) return { refused: text };
  const lines = text.split("\n"), at = lines.findLastIndex(line => line.endsWith(".png"));
  return { picture: lines[at], text: lines.slice(at + 1).join(", ") };
}

const over = /^(NOT RUN|No active walk|Walk stopped)/;
const outside = ["open", "walks"]; // verbs for whoever runs the walk, not for the one walking
const has = (dir, file) => fs.existsSync(path.join(dir, file));

async function attempt(app, goal, dir, options) {
  // Only a folder that an earlier walk made is cleared away.
  if (fs.existsSync(dir) && fs.readdirSync(dir).length && !has(dir, "private")) return "its folder holds something else";
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const extra = ["look", "size"].flatMap(key => options[key] ? ["--" + key, options[key]] : []);
  const opened = await body(dir, ["open", app, "--walk", goal.id, "--minutes", options.minutes, "--tries-name", path.basename(dir), ...extra]);
  if (opened.failed) return opened.text;
  const child = start(options.player);
  const lines = readline.createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const ask = async message => {
    child.stdin.write(JSON.stringify(message) + "\n");
    let late;
    const { value } = await Promise.race([lines.next(), new Promise(resolve => { late = setTimeout(resolve, options.patience * 1000, {}); })]);
    clearTimeout(late);
    try {
      const said = JSON.parse(value);
      return said instanceof Object && !Array.isArray(said) ? said : null;
    } catch { return null; }
  };
  const { text: you, hands } = character(goal.persona);
  let turn = { goal: goal.text, you, hands, ...view(opened) }, refusals = 0, why = "the player stopped answering";
  try {
    while (!has(dir, "result.json")) {
      if (refusals > 5) return why = "the player was refused six times in a row";
      const move = await ask(turn);
      if (!move || stopped) return why;
      const { verb, args = [], marks } = move;
      turn = typeof verb !== "string" || !Array.isArray(args) || outside.includes(verb)
        ? { refused: 'Unknown verb. Answer with {"verb": "tap", "args": [195, 85]}.' }
        : view(await body(dir, [...(marks ? ["--marks"] : []), "--", verb, ...args.map(value => String(value).replace(/\s*[\r\n]+\s*/g, " "))]));
      if (has(dir, "result.json") && turn.refused) break; // time ran out while the player was thinking
      if (over.test(turn.refused)) return why = "the walk broke off after " + verb;
      refusals = turn.refused ? refusals + 1 : 0;
      fs.appendFileSync(path.join(dir, "moves.jsonl"), JSON.stringify({ ...move, refused: turn.refused }) + "\n", { mode: 0o600 });
    }
    const after = await ask({ ended: true });
    if (!after) return "the player left before looking back";
    fs.writeFileSync(path.join(dir, "after.json"), JSON.stringify(after), { mode: 0o600 });
  } finally {
    active.delete(child);
    dismiss(child);
    // A step may still be running when a run is stopped. The longest is a minute's wait, and the walk ends after it.
    const end = Date.now() + 90000;
    for (let said = ""; !has(dir, "result.json");) {
      const left = end - Date.now();
      if (left <= 0) {
        console.error(`${goal.id} ${path.basename(dir)}: the walk could not be ended. ${said}`.trimEnd());
        break;
      }
      const { failed, text } = await body(dir, ["giveup", why[0].toUpperCase() + why.slice(1) + "."], left);
      if (!failed || over.test(text)) break;
      said = text || said;
      await sleep(Math.min(500, Math.max(0, end - Date.now())));
    }
  }
}

// Ask a program one thing. Like a player, it leaves with everything it started when its time is up or the run is stopped.
function consult(command, message, seconds) {
  return new Promise(resolve => {
    const child = start(command), late = setTimeout(dismiss, seconds * 1000, child);
    let said = "";
    const leave = code => {
      clearTimeout(late);
      active.delete(child);
      resolve(code === 0 && said.length <= 1e6 ? said : "");
    };
    child.stdout.setEncoding("utf8").on("data", text => { if ((said += text).length > 1e6) dismiss(child); });
    child.on("error", leave);
    child.on("exit", () => dismiss(child));
    child.on("close", leave);
    child.stdin.end(JSON.stringify(message) + "\n");
  });
}

// An answer in words is compared with the app's own record by a reader: any program that gets one JSON object and
// answers with one, {"pass": true, "why": "..."}. Without a clear reply the walk stays unknown, and the next run asks again.
async function readAnswer(dir, options) {
  const file = path.join(dir, "result.json"), result = JSON.parse(fs.readFileSync(file));
  const { goal, outcome, record, answer, verdict } = result;
  if (!options.reader || !record || verdict !== "unknown" || stopped) return verdict;
  let reply;
  try { reply = JSON.parse(await consult(options.reader, { goal, outcome, record, answer }, options.patience)); } catch { /* it babbled */ }
  if (typeof reply?.pass !== "boolean" || typeof reply.why !== "string") return verdict;
  Object.assign(result, { verdict: reply.pass ? "pass" : "fail", verified_by: "reader", reason: reply.why });
  fs.writeFileSync(file + ".new", JSON.stringify(result, null, 2) + "\n", { mode: 0o600 });
  fs.renameSync(file + ".new", file);
  return result.verdict;
}

function middle(numbers) {
  numbers.sort((a, b) => a - b);
  return (numbers[(numbers.length - 1) >> 1] + numbers[numbers.length >> 1]) / 2;
}
const cell = value => String(value ?? "").replaceAll("|", "\\|").replace(/\s+/g, " ").trim();

const saidKeys = ["looked_for", "words", "wrong", "hard", "wish"];
const quiet = new Set(["nothing", "none", "no", "n/a"]);

function notes(text) {
  const words = String(text).trim().replace(/\s+/g, " ");
  return words.replace(/[\p{P}\s]+$/u, "").toLowerCase();
}

function summary(goals, run) {
  const out = ["# What the players could do", "",
    "| Walk | Player | Passed | Steps | Taps that did nothing | Went back | How the others ended |", "| --- | --- | --- | --- | --- | --- | --- |"];
  const said = [], heard = [];
  for (const goal of goals) {
    const tries = Object.create(null), walk = new Map();
    let order = 0;
    for (const name of fs.readdirSync(path.join(run, goal.id)).sort()) {
      const dir = path.join(run, goal.id, name);
      if (!has(dir, "after.json")) continue;
      const result = JSON.parse(fs.readFileSync(path.join(dir, "result.json")));
      (tries[name.replace(/-\d+$/, "")] ??= []).push(result);
      said.push(`- **${goal.id}, ${name}** (${result.verdict}): ${cell(result.answer)}`);
      let after;
      try { after = JSON.parse(fs.readFileSync(path.join(dir, "after.json"), "utf8")); } catch { after = null; }
      if (!after || typeof after !== "object" || Array.isArray(after)) continue;
      const once = new Set();
      for (const key of saidKeys) {
        const value = after[key];
        const list = typeof value === "string" ? [value] : Array.isArray(value) ? value : [];
        for (const text of list) {
          if (typeof text !== "string") continue;
          const clean = cell(text), norm = notes(text);
          if (!norm || quiet.has(norm)) continue;
          const id = key + "\0" + norm;
          if (once.has(id)) continue;
          once.add(id);
          if (!walk.has(id)) walk.set(id, { key, text: clean, count: 0, order: order++ });
          walk.get(id).count++;
        }
      }
    }
    for (const [player, results] of Object.entries(tries)) {
      const passed = results.filter(r => r.verdict === "pass").length;
      const why = [...new Set(results.filter(r => r.verdict !== "pass").map(r => cell(r.reason)))].join(". ");
      out.push(`| ${goal.id} ${cell(goal.title)} | ${player} | ${passed} of ${results.length} | ${middle(results.map(r => r.steps))} | ` +
        `${results.reduce((n, r) => n + r.unchangedTaps, 0)} | ${results.reduce((n, r) => n + r.backtracks, 0)} | ${why} |`);
    }
    if (walk.size) {
      if (heard.length) heard.push("");
      const lines = [...walk.values()].sort((a, b) => b.count - a.count || a.order - b.order)
        .map(item => `- ${item.key}: ${item.text} (${item.count} ${item.count === 1 ? "try" : "tries"})`);
      heard.push(`**${goal.id} ${cell(goal.title)}**`, "", ...lines);
    }
  }
  const text = [...out, "", "## What they answered", "", ...said];
  if (heard.length) text.push("", "## What they said", "", ...heard);
  return [...text, ""].join("\n");
}

async function main() {
  const text = { type: "string" };
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { run: text, player: text, name: text, reader: text, look: text, size: text,
    walks: { ...text, default: "." }, tries: { ...text, default: "3" }, jobs: { ...text, default: "2" }, minutes: { ...text, default: "30" }, patience: { ...text, default: "600" } } });
  if (positionals.length !== 1 || !values.run || !values.player || !/^[\w-]+$/.test(values.name || "") ||
    ["tries", "jobs", "minutes", "patience"].some(key => !/^[1-9]\d{0,4}$/.test(values[key]))) throw Error(usage);
  const app = path.resolve(positionals[0]), run = path.resolve(values.run);
  const all = walks(app), wanted = RegExp(values.walks);
  const goals = all.filter(g => wanted.test(g.id) || wanted.test(g.title));
  // Every walk once, then every walk again, so a short run still covers them all.
  const queue = [];
  for (let n = 1; n <= Number(values.tries); n++) for (const goal of goals) {
    const dir = path.join(run, goal.id, `${values.name}-${n}`);
    queue.push({ goal, dir });
  }
  let failed = 0;
  await Promise.all(Array.from({ length: Number(values.jobs) }, async () => {
    for (let next; !stopped && (next = queue.shift());) {
      const walked = has(next.dir, "after.json"), wrong = !walked && await attempt(app, next.goal, next.dir, values);
      if (wrong) failed++;
      const verdict = wrong || await readAnswer(next.dir, values);
      if (walked) continue;
      console.log(`${next.goal.id} ${path.basename(next.dir)}: ${verdict}`);
    }
  }));
  const report = summary(all.filter(g => fs.existsSync(path.join(run, g.id))), run);
  fs.writeFileSync(path.join(run, "swarm.md"), report, { mode: 0o600 });
  console.log(path.join(run, "swarm.md"));
  if (failed) process.exitCode = 1;
}

for (const event of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(event, () => {
  stopped = true;
  for (const child of active) dismiss(child);
});
main().catch(error => { console.error(error.message); process.exitCode = 1; });
