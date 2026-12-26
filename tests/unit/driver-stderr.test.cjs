// The driver run by hand with UAT_TOKEN set must not put the token on the screen or in a log, whatever
// the error says. No browser: UAT_NODE_MODULES points at a stand-in module that throws in the driver's
// place, and the real driver is run with it. The token here is made up.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { stageDirFor } = require("../../lib/artifacts.cjs");

const ROOT = path.resolve(__dirname, "../..");
const DRIVER = path.join(ROOT, "uat_driver.cjs");
const URL_UNDER_TEST = "https://example.test/";
const TOKEN = "uat-tok-7f3a9c";

// A browser that launches, then refuses to open a context and refuses to close. Both refusals name the token.
const STAND_IN = `
const token = process.env.UAT_TOKEN || "";
module.exports = {
  devices: {},
  chromium: { launch: async () => ({
    newContext: async () => { throw new Error("stand-in browser refused " + token); },
    close: async () => { throw new Error("stand-in browser would not close for " + token); },
  }) },
};
`;

function runDriver(extraEnv, prepare) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uat-stderr-"));
  try {
    const modules = path.join(dir, "node_modules");
    fs.mkdirSync(path.join(modules, "@playwright", "test"), { recursive: true });
    fs.writeFileSync(path.join(modules, "@playwright", "test", "index.js"), STAND_IN);
    const out = path.join(dir, "out");
    if (prepare) prepare(out);
    const env = Object.assign({}, process.env, { UAT_TOKEN: TOKEN, UAT_NODE_MODULES: modules }, extraEnv);
    return spawnSync(process.execPath, [DRIVER, URL_UNDER_TEST, out], { encoding: "utf8", env });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const reportLine = (ran) => JSON.parse(ran.stdout.trim().split("\n").pop());

test("an error that names the token is scrubbed in the fatal line and in the close failure", () => {
  const ran = runDriver();
  assert.equal(ran.status, 1);
  assert.ok(!(ran.stdout + ran.stderr).includes(TOKEN), `the token was printed:\n${ran.stdout}${ran.stderr}`);
  assert.match(ran.stderr, /uat_driver fatal: Error: stand-in browser refused \[REDACTED\]/);
  assert.match(ran.stderr, /Browser close failed: stand-in browser would not close for \[REDACTED\]/);
  // The report line, the exit code and the stack are as they were.
  assert.deepEqual([reportLine(ran).ok, reportLine(ran).reason], [false, "fatal: stand-in browser refused [REDACTED]"]);
  assert.match(ran.stderr, /\n\s+at /);
});

test("an ordinary error still shows its message and its stack", () => {
  const ran = runDriver({ UAT_TOKEN: "" });
  assert.equal(ran.status, 1);
  assert.match(ran.stderr, /uat_driver fatal: Error: stand-in browser refused\s*\n\s+at /);
  assert.match(ran.stderr, /Browser close failed: stand-in browser would not close for\s*\n/);
});

test("a configuration error that names the token is scrubbed before it is printed", () => {
  const ran = runDriver({ UAT_AUTH_ORIGINS: `not an origin ${TOKEN}` });
  assert.equal(ran.status, 1);
  assert.ok(!(ran.stdout + ran.stderr).includes(TOKEN), `the token was printed:\n${ran.stdout}${ran.stderr}`);
  assert.match(ran.stderr, /UAT_AUTH_ORIGINS entry is not a valid http\(s\) origin: not an origin \[REDACTED\]/);
});

test("a contract map that is not JSON is not quoted when a token is set, not even its first characters", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uat-stderr-map-"));
  try {
    const map = path.join(dir, "map.json");
    const run = (token, text) => {
      fs.writeFileSync(map, text);
      const ran = runDriver({ UAT_TOKEN: token, UAT_CONTRACT_MAP: map });
      assert.equal(ran.status, 1);
      return ran;
    };
    // The parser quotes a short text whole, and only the first ten characters of a long one.
    for (const token of [TOKEN, TOKEN.repeat(5)]) {
      const ran = run(token, token);
      assert.ok(!(ran.stdout + ran.stderr).includes(TOKEN.slice(0, 5)), `part of the token was printed:\n${ran.stdout}${ran.stderr}`);
      assert.match(ran.stderr, /could not be used: invalid JSON\n/);
    }
    assert.match(run("", "oops").stderr, /could not be used: invalid JSON: Unexpected token 'o', "oops" is not valid JSON/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a finalization failure that names the token is scrubbed before it is printed", () => {
  const ran = runDriver({}, (out) => {
    const stage = stageDirFor(out);
    fs.mkdirSync(stage, { recursive: true });
    fs.writeFileSync(path.join(stage, `trace-${TOKEN}.zip`), "this is not a zip");
  });
  assert.equal(ran.status, 1);
  assert.ok(!(ran.stdout + ran.stderr).includes(TOKEN), `the token was printed:\n${ran.stdout}${ran.stderr}`);
  assert.match(ran.stderr, /uat: FINALIZATION FAILED .*cannot open zip trace-\[REDACTED\]\.zip/);
});
