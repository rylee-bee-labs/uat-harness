"use strict";
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const { fork } = require("node:child_process");
const { parseArgs } = require("node:util");
const { walks } = require("./lib/body/deck.cjs");

function show({ message, error }) {
  if (error) {
    console.error(error);
    process.exitCode = 1;
  } else console.log(message);
}

function main() {
  const options = { marks: { type: "boolean" } };
  for (const key of ["run", "walk", "size", "look", "state", "start", "tries-name", "minutes"]) options[key] = { type: "string" };
  const { values, positionals: [verb, ...args] } = parseArgs({ options, allowPositionals: true });
  if (verb === "walks") {
    for (const g of walks(args[0])) console.log([g.id, g.title, g.persona, g.state].join("\t"));
    return;
  }
  const run = path.resolve(values.run || process.env.UAT_RUN);
  if (verb === "open") {
    if (args.length !== 1) throw Error();
    fs.mkdirSync(run, { recursive: true, mode: 0o700 });
    if (fs.readdirSync(run).length) return show({ error: "NOT RUN. Choose an empty run folder." });
    fs.mkdirSync(path.join(run, "private"), { mode: 0o700 });
    const child = fork(require.resolve("./lib/body/session.cjs"), [], {
      cwd: run, detached: true, stdio: ["ignore", "ignore", "ignore", "ipc"],
    });
    child.once("message", reply => {
      child.removeAllListeners("exit");
      child.disconnect();
      child.unref();
      show(reply);
    });
    child.once("exit", () => show({ error: "NOT RUN. Check the fixture and browser." }));
    child.send({ app: path.resolve(args[0]), options: values });
    return;
  }
  // Use a relative socket name even in a deeply nested checkout (Unix socket paths are short).
  process.chdir(run);
  const socket = net.connect("body.sock");
  socket.on("connect", () => socket.end(JSON.stringify({ verb, args, marks: !!values.marks })));
  let data = "";
  socket.setEncoding("utf8").on("data", chunk => { data += chunk; });
  socket.on("error", () => show({ error: "No active walk in this folder." }));
  socket.on("end", () => show(data ? JSON.parse(data) : { error: "Walk stopped." }));
}

try { main(); } catch { show({ error: "NOT RUN. Check the app, deck, arguments and --run or UAT_RUN." }); }
