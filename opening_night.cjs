#!/usr/bin/env node
// Ask a frozen list of questions about ONE build, with testers that already exist, and keep one honest record.
//
//   node opening_night.cjs REQUEST.json --build DIR --label "what this build is" --out DIR [--attempts N]
//
// Writes DIR/record.json and DIR/receipt.md (a draft of docs/offer-receipt.md), with each command's own files under
// DIR/private/. The request names existing commands; this starts no tester of its own and judges nothing itself.
// A product keeps its own request beside its tests (example: journeys/project-home/quick-glance.request.json).
// Safety:
//   * Each command must take the build as {build} and its output folder as {out}. The build's files are hashed before
//     and after every attempt, so an answer about other files is never counted.
//   * {out} is a private folder inside the staging folder. Nothing reaches DIR until the record and the receipt have
//     been scanned and everything redacted; if that fails, the commands' own files are withheld too.
//   * A command that runs past the budget is stopped with everything it started.
// Exit 0: the record was written, whatever it says. 1: nothing was published. 2: the request cannot be used.
"use strict";

const fs = require("fs");
const path = require("path");
const { createHash } = require("crypto");
const { spawn } = require("child_process");

const { stageDirFor } = require("./lib/artifacts.cjs");
const { finalizeJourney } = require("./lib/journey/finalize.cjs");
const { checkRequest, settle } = require("./lib/opening-night/record.cjs");
const { render } = require("./lib/opening-night/receipt.cjs");
const readers = require("./lib/opening-night/readers.cjs");

class Unusable extends Error {}
class Interrupted extends Error {}

// Every file that counts, by name and content. `files` are paths inside the root; without them, the whole root.
function hashBuild(root, files = ["."]) {
  const all = new Set();
  const walk = (p) => {
    if (path.relative(root, p).startsWith("..")) throw new Unusable(`the build lists a file outside its folder: ${path.relative(root, p)}`);
    const st = fs.statSync(p, { throwIfNoEntry: false });
    if (!st) throw new Unusable(`the build has no ${path.relative(root, p) || "folder"}`);
    if (st.isDirectory()) fs.readdirSync(p).filter((n) => n !== ".git" && n !== "node_modules").forEach((n) => walk(path.join(p, n)));
    else all.add(path.relative(root, p));
  };
  files.forEach((f) => walk(path.join(root, f)));
  if (!all.size) throw new Unusable("the build has no files");
  const sum = createHash("sha256");
  for (const f of [...all].sort()) sum.update(`${f}\0${createHash("sha256").update(fs.readFileSync(path.join(root, f))).digest("hex")}\n`);
  return { sha256: sum.digest("hex"), files: all.size };
}

function start(argv, { cwd, seconds, log }) {
  return new Promise((done, reject) => {
    const t0 = Date.now();
    // The game's replay borrows this checkout's guard and its zip module; a caller's own choice wins.
    const env = { UAT_HARNESS: __dirname, UAT_NODE_MODULES: path.join(__dirname, "node_modules"), ...process.env };
    const out = fs.openSync(log, "w");
    const child = spawn(argv[0], argv.slice(1), { cwd, env, detached: true, stdio: ["ignore", out, out] });
    let cleanup;
    let interrupted = false;
    const stopAll = (signal) => {
      try { process.kill(-child.pid, signal); }
      catch (e) { if (e.code !== "ESRCH") throw e; }
    };
    // The leader can exit on TERM while its descendants keep writing.
    const stop = () => {
      if (cleanup || !child.pid) return;
      stopAll("SIGTERM");
      cleanup = new Promise((resolve) => setTimeout(resolve, 3000)).then(() => stopAll("SIGKILL"));
    };
    const interrupt = () => { interrupted = true; stop(); };
    process.on("SIGINT", interrupt);
    process.on("SIGTERM", interrupt);
    const timer = setTimeout(stop, seconds * 1000);
    const end = async (exit, ended) => {
      clearTimeout(timer);
      fs.closeSync(out);
      try {
        await cleanup;
        if (interrupted) throw new Interrupted();
        done({ exit, ended, seconds: Math.round((Date.now() - t0) / 100) / 10 });
      } catch (e) { reject(e); }
      finally {
        process.off("SIGINT", interrupt);
        process.off("SIGTERM", interrupt);
      }
    };
    child.on("error", (e) => end(null, `it could not start (${e.code || "unknown reason"})`));
    child.on("exit", (code) => end(code, cleanup ? `it was stopped after ${seconds} s` : "finished"));
  });
}

async function attempt(run, n, request, root, stage) {
  const evidence = path.join("private", `${run.id}-${n}`);
  const out = path.join(stage, evidence);
  fs.mkdirSync(out, { recursive: true });
  const before = hashBuild(root, request.files).sha256;
  const argv = run.command.map((a) => a.replaceAll("{build}", root).replaceAll("{out}", out));
  const ran = await start(argv, { cwd: __dirname, seconds: request.budget_s, log: path.join(out, "command.log") });
  const after = hashBuild(root, request.files).sha256;
  const piece = { run: run.id, attempt: n, ...ran, build: null, answers: [], evidence };
  const { file, read } = readers[run.reads];
  const text = fs.existsSync(path.join(out, file)) ? fs.readFileSync(path.join(out, file), "utf8") : null;
  if (ran.ended === "finished" && text === null) piece.ended = `it ended with exit ${ran.exit} and left no ${file}`;
  else if (ran.ended === "finished") try {
    const report = JSON.parse(text);
    piece.answers = read(report);
    // Only the runner can say which files it used. Stable local files alone prove nothing.
    piece.build = before === after ? report.build?.sha256 : "changed during the attempt";
  } catch (e) { piece.unreadable = e instanceof SyntaxError ? `its ${file} is not whole` : e.message; }
  return piece;
}

// Resolve existing symlink parents even when the output folder is new.
function canonical(dir) {
  if (fs.existsSync(dir)) return fs.realpathSync(dir);
  return path.join(canonical(path.dirname(dir)), path.basename(dir));
}

function contains(parent, child) {
  const rel = path.relative(parent, child);
  return rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

async function main(argv) {
  const value = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
  const file = argv.find((a, i) => !a.startsWith("--") && !["--build", "--label", "--out", "--attempts"].includes(argv[i - 1]));
  const attempts = argv.includes("--attempts") ? Number(value("--attempts")) : 1;
  if (!file || !["--build", "--label", "--out"].every(value) || !Number.isInteger(attempts) || !(attempts >= 1 && attempts <= 20)) {
    throw new Unusable('usage: node opening_night.cjs REQUEST.json --build DIR --label "what this build is" --out DIR [--attempts N, 1 to 20]');
  }
  let request;
  try {
    request = checkRequest(JSON.parse(fs.readFileSync(file, "utf8")));
    for (const r of request.runs) if (!Object.hasOwn(readers, r.reads)) throw new Error(`the request reads run "${r.id}" as "${r.reads}"; known: ${Object.keys(readers).join(", ")}`);
  } catch (e) { throw new Unusable(e.message); }
  const root = path.resolve(value("--build"));
  const build = { label: value("--label"), ...hashBuild(root, request.files) };
  const outDir = path.resolve(value("--out"));
  for (const [source, dest] of [[root, outDir], [canonical(root), canonical(outDir)]]) {
    if (contains(source, dest) || contains(dest, source)) throw new Unusable("--out and the build must be separate folders");
  }
  const stage = stageDirFor(outDir);
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  try {
    const pieces = [];
    for (const run of request.runs) for (let n = 1; n <= attempts; n += 1) pieces.push(await attempt(run, n, request, root, stage));
    const driver = `uat-harness ${require("./package.json").version}, node ${process.versions.node}`;
    const record = settle(request, { build, driver, environment: `${process.platform}, headless browser on the same machine` }, pieces);
    fs.writeFileSync(path.join(stage, "record.json"), `${JSON.stringify(record, null, 2)}\n`);
    fs.writeFileSync(path.join(stage, "receipt.md"), render(request, record));
    finalizeJourney(outDir, "", { stageDir: stage });
    console.log(`${record.conclusive.length} of ${record.requested.length} questions settled. ${record.rows.filter((r) => r.verdict === "FAIL").length + record.noticed.length} failed.`);
    console.log(`Receipt: ${path.relative(process.cwd(), path.join(outDir, "receipt.md"))}`);
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => {
    if (e instanceof Interrupted) process.exit(130);
    console.error(e instanceof Unusable ? e.message : `nothing was published: ${e.message}`);
    process.exit(e instanceof Unusable ? 2 : 1);
  });
}

module.exports = { hashBuild };
